/**
 * ActualLineImport — imports ZPS_F_ACTUAL_LINE_ITEMS spreadsheet into FinanceiroExpenses.
 *
 * Rules:
 * 1. IdProjec column must match the selected EXT (strips dashes: EXT-301785-00177 → EXT30178500177)
 * 2. G/L Acct is the first grouper; sums Financial value currency per fiscal month (GL Month)
 * 3. GL Month column contains the fiscal month code (e.g. "08") that matches the
 *    `codigo` field in financeiro_fiscal_years → resolves to calendar ym (YYYY-MM)
 * 4. G/L Acct → nomeAmigavel and taxonomia come from financeiro_gl_accounts
 * 5. taxonomia maps to expense category: Internal/Purchases/Travel
 * 6. subcategoria (taxonomia) is resolved per child row by matching Comment prefix
 *    against the `comentario` field of the most specific GL account record.
 */
import React, { useState, useRef } from 'react';
import { db, auth } from '../firebase';
import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import { DEFAULT_CATEGORIES, saveExpenses, loadExpenses, mergeWithDefaults } from '../services/financeiroExpensesService';
import { Upload, X, Check, AlertCircle } from 'lucide-react';
import * as XLSX from 'xlsx';

const CAT_DISPLAY = {
  'Internal Charges Cost':     { color: 'var(--indigo-11)', bg: 'var(--indigo-3)', border: 'var(--indigo-6)' },
  'Purchases and Others Cost': { color: 'var(--orange-11)', bg: 'var(--orange-3)', border: 'var(--orange-6)' },
  'Travel Expenses Cost':      { color: 'var(--teal-11)',   bg: 'var(--teal-3)',   border: 'var(--teal-6)'   },
};

function normalizeExtCode(code) {
  return code.replace(/-/g, '').toUpperCase();
}

function resolveCategoryFromTaxonomia(taxonomia) {
  if (!taxonomia) return 'Purchases and Others Cost';
  const t = taxonomia.toLowerCase();
  if (t.includes('internal') || t.includes('interno') || t.includes('imput')) return 'Internal Charges Cost';
  if (t.includes('travel') || t.includes('viagem') || t.includes('despesa')) return 'Travel Expenses Cost';
  return 'Purchases and Others Cost';
}

/**
 * Resolve the subcategoria (taxonomia) for a child comment row by matching
 * the comment string against the `comentario` prefix patterns stored in GL
 * account records for the same categoriaActualLine.
 * Sorts by comentario length desc so the most specific (longest) match wins.
 * Falls back to the shared taxonomy if all records agree on the same value.
 */
function resolveSubcategoria(comment, glRecords) {
  if (!glRecords || !glRecords.length) return '';
  const commentLower = (comment || '').toLowerCase().trim();
  const sorted = [...glRecords].sort((a, b) => (b.comentario || '').length - (a.comentario || '').length);
  for (const rec of sorted) {
    const cmt = (rec.comentario || '').toLowerCase().trim();
    if (cmt && commentLower.startsWith(cmt)) {
      return rec.taxonomia || '';
    }
  }
  const unique = [...new Set(glRecords.map(r => r.taxonomia).filter(Boolean))];
  return unique.length === 1 ? unique[0] : '';
}

function fmtCurrency(v) {
  if (!v && v !== 0) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}

export default function ActualLineImport({ projectCode, months, onImported }) {
  const inputRef = useRef(null);
  const [parsing, setParsing] = useState(false);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setError('');
    setParsing(true);
    try {
      await processFile(file);
    } catch (err) {
      setError('Erro ao processar a planilha: ' + (err?.message || String(err)));
      console.error(err);
    } finally {
      setParsing(false);
    }
  };

  const processFile = async (file) => {
    // 1. Load fiscal years
    const fySnap = await getDocs(query(collection(db, 'financeiro_fiscal_years'), orderBy('startYear', 'desc')));
    const fiscalYears = fySnap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (!fiscalYears.length) throw new Error('Nenhum Fiscal Year cadastrado em Configurações → Financeiro.');

    const visibleYMs = new Set(months.map(m => m.ps.slice(0, 7)));
    let bestFY = null;
    for (const fy of fiscalYears) {
      const fyYMs = new Set((fy.months || []).map(m => m.ym));
      const overlap = [...visibleYMs].filter(ym => fyYMs.has(ym)).length;
      if (!bestFY || overlap > 0) { bestFY = fy; if (overlap > 0) break; }
    }
    const usedFY = bestFY || fiscalYears[0];
    const codigoToYM = {};
    for (const m of (usedFY.months || [])) {
      codigoToYM[String(m.seq).padStart(2, '0')] = m.ym;
      codigoToYM[String(m.seq)] = m.ym;
      if (m.codigo) { codigoToYM[m.codigo] = m.ym; }
    }

    // 2. Load GL accounts — build single-record map AND multi-record map
    const glSnap = await getDocs(collection(db, 'financeiro_gl_accounts'));
    const glMap = {};      // categoriaActualLine → first record (group-level fields)
    const glMapMulti = {}; // categoriaActualLine → all records (subcategoria matching)
    for (const d of glSnap.docs) {
      const data = d.data();
      if (data.categoriaActualLine) {
        const key = data.categoriaActualLine.trim();
        if (!glMap[key]) glMap[key] = data;
        if (!glMapMulti[key]) glMapMulti[key] = [];
        glMapMulti[key].push(data);
      }
    }

    // 3. Parse XLSX
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: 'array' });
    const sheetName = wb.SheetNames[0];
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });
    if (!rows.length) throw new Error('Planilha vazia ou formato não reconhecido.');

    const sample = rows[0];
    const keys = Object.keys(sample);
    const findCol = (...candidates) => keys.find(k => candidates.some(c => k.toLowerCase().replace(/\s+/g, '').includes(c.toLowerCase().replace(/\s+/g, ''))));
    const colIdProjec = findCol('IdProjec', 'IdProj', 'Project');
    const colGLAcct   = findCol('G/L Acct', 'GLAcct', 'GlAcct', 'G/LAcct');
    const colFinVal   = findCol('Financial value currency', 'Financialvalue', 'FinancialValue');
    const colGLMonth  = findCol('GL Month', 'GLMonth', 'GlMonth');
    const colTask     = findCol('Task');
    const colComment  = findCol('Comment');

    if (!colIdProjec || !colGLAcct || !colFinVal || !colGLMonth) {
      throw new Error(`Colunas necessárias não encontradas. Esperado: IdProjec, G/L Acct, Financial value currency, GL Month.\nEncontrado: ${keys.slice(0, 8).join(', ')}…`);
    }

    // 4. Filter by project code AND Task = "Other Expenses Cost"
    const normalizedEXT = normalizeExtCode(projectCode);
    const filtered = rows.filter(r => {
      const idProj = String(r[colIdProjec] || '').replace(/-/g, '').toUpperCase().trim();
      if (idProj !== normalizedEXT) return false;
      if (colTask) {
        const task = String(r[colTask] || '').trim();
        if (task !== 'Other Expenses Cost') return false;
      }
      return true;
    });
    if (!filtered.length) {
      throw new Error(`Nenhuma linha encontrada para o projeto ${projectCode} (normalizado: ${normalizedEXT}).\nVerifique se o IdProjec na planilha corresponde.`);
    }

    // 5. Aggregate by G/L Acct + Comment + GL Month
    const agg = {};
    const warnings = [];
    let skippedMonths = 0;
    for (const row of filtered) {
      const glAcct  = String(row[colGLAcct] || '').trim();
      const finVal  = parseFloat(String(row[colFinVal] || '0').replace(',', '.')) || 0;
      const glMonth = String(row[colGLMonth] || '').trim().padStart(2, '0');
      const comment = colComment ? String(row[colComment] || '').trim() : '';
      if (!glAcct) continue;
      const ym = codigoToYM[glMonth] || codigoToYM[String(parseInt(glMonth, 10))];
      if (!ym) { skippedMonths++; continue; }
      if (!visibleYMs.has(ym)) { skippedMonths++; continue; }
      if (!agg[glAcct]) agg[glAcct] = {};
      if (!agg[glAcct][comment]) agg[glAcct][comment] = {};
      agg[glAcct][comment][ym] = Math.round(((agg[glAcct][comment][ym] || 0) + finVal) * 100) / 100;
    }
    if (skippedMonths > 0) {
      warnings.push(`${skippedMonths} linha(s) ignorada(s) — período GL Month fora do intervalo visível.`);
    }

    // 6. Build preview rows — one entry per (G/L Acct, Comment)
    const previewRows = [];
    for (const [glAcct, commentMap] of Object.entries(agg)) {
      const glRec        = glMap[glAcct];
      const glRecs       = glMapMulti[glAcct] || (glRec ? [glRec] : []);
      const nomeAmigavel = glRec?.nomeAmigavel || glAcct;
      const taxonomia    = glRec?.taxonomia || '';
      const category     = resolveCategoryFromTaxonomia(taxonomia);
      const tipoCusto    = glRec?.tipoCusto || '';
      for (const [comment, ymVals] of Object.entries(commentMap)) {
        const subcategoria = resolveSubcategoria(comment, glRecs);
        previewRows.push({ glAcct, nomeAmigavel, taxonomia, subcategoria, category, tipoCusto, comment, values: ymVals, hasMapping: !!glRec });
      }
    }
    if (!previewRows.length) throw new Error('Nenhum dado agregado. Verifique se os meses GL correspondem ao Fiscal Year configurado.');

    setPreview({ rows: previewRows, fiscalYear: usedFY.id, warnings, totalRows: filtered.length });
  };

  const handleConfirm = () => {
    if (!preview) return;
    const propagatedRows = preview.rows.map(row => {
      const newValues = { ...row.values };
      let lastVal = 0;
      for (const mo of months) {
        const ym = mo.ps.slice(0, 7);
        const cur = newValues[ym];
        if (cur != null && cur !== 0) {
          lastVal = cur;
        } else if (lastVal !== 0) {
          newValues[ym] = lastVal;
        }
      }
      return { ...row, values: newValues };
    });
    const activeMonths = months.filter(mo => propagatedRows.some(r => r.values[mo.ps.slice(0, 7)]));
    if (onImported) onImported(propagatedRows, activeMonths.length > 0 ? activeMonths : months);
    setPreview(null);
  };

  const previewActiveMonths = preview ? months.filter(mo => preview.rows.some(r => r.values[mo.ps.slice(0, 7)])) : months;
  const totalImported = preview?.rows?.reduce((s, r) => s + Object.values(r.values).reduce((a, v) => a + v, 0), 0) ?? 0;

  return (
    <>
      <input ref={inputRef} type="file" accept=".xlsx,.xls" onChange={handleFileChange} style={{ display: 'none' }} />
      <button
        type="button"
        onClick={() => { setError(''); inputRef.current?.click(); }}
        disabled={parsing}
        title="Importar planilha ZPS_F_ACTUAL_LINE_ITEMS para este projeto"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 12px', borderRadius: 7, fontSize: 11, fontWeight: 700, border: '1px solid var(--cyan-7)', background: parsing ? 'var(--gray-3)' : 'var(--cyan-3)', color: parsing ? 'var(--gray-9)' : 'var(--cyan-11)', cursor: parsing ? 'not-allowed' : 'pointer', transition: 'all 0.15s', whiteSpace: 'nowrap' }}>
        <Upload size={12} />
        {parsing ? 'Lendo…' : '📥 Importar Actual Line'}
      </button>

      {error && (
        <div style={{ marginTop: 6, padding: '8px 12px', borderRadius: 7, background: 'var(--red-3)', border: '1px solid var(--red-6)', color: 'var(--red-11)', fontSize: 11, display: 'flex', alignItems: 'flex-start', gap: 6, maxWidth: 500, whiteSpace: 'pre-wrap' }}>
          <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>{error}</div>
          <button onClick={() => setError('')} style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red-11)', flexShrink: 0 }}><X size={13} /></button>
        </div>
      )}

      {preview && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'var(--color-panel-solid)', border: '1px solid var(--gray-6)', borderRadius: 14, width: '100%', maxWidth: '95vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {/* Modal header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--gray-5)', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--gray-12)' }}>📥 Preview — Importação Actual Line</div>
                <div style={{ fontSize: 11, color: 'var(--gray-9)', marginTop: 2 }}>
                  {projectCode} · Fiscal Year: <strong>{preview.fiscalYear}</strong> · {preview.totalRows} linhas lidas · {preview.rows.length} G/L Accts detectados · Total: <strong style={{ color: 'var(--cyan-11)' }}>{fmtCurrency(totalImported)}</strong>
                </div>
              </div>
              <button onClick={() => { setPreview(null); setError(''); }} style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--gray-5)', background: 'var(--gray-3)', color: 'var(--gray-10)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}><X size={14} /></button>
            </div>

            {/* Warnings */}
            {preview.warnings?.length > 0 && (
              <div style={{ padding: '8px 20px', background: 'var(--amber-2)', borderBottom: '1px solid var(--amber-4)' }}>
                {preview.warnings.map((w, i) => (
                  <div key={i} style={{ fontSize: 11, color: 'var(--amber-11)', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <AlertCircle size={12} /> {w}
                  </div>
                ))}
              </div>
            )}

            {/* Unmapped GL accounts warning */}
            {preview.rows.some(r => !r.hasMapping) && (
              <div style={{ padding: '8px 20px', background: 'var(--orange-2)', borderBottom: '1px solid var(--orange-4)', fontSize: 11, color: 'var(--orange-11)' }}>
                <AlertCircle size={12} style={{ display: 'inline', marginRight: 4 }} />
                {preview.rows.filter(r => !r.hasMapping).length} G/L Acct(s) sem cadastro em Configurações → Financeiro → G/L Acct. Serão importados com nome do código original e categoria "Purchases and Others Cost".
              </div>
            )}

            {/* Table */}
            <div style={{ overflowY: 'auto', flex: 1 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
                  <tr>
                    <th style={{ padding: '7px 10px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', background: 'var(--gray-2)', borderBottom: '2px solid var(--gray-4)', textAlign: 'left', whiteSpace: 'nowrap' }}>G/L ACCT</th>
                    <th style={{ padding: '7px 10px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', background: 'var(--gray-2)', borderBottom: '2px solid var(--gray-4)', textAlign: 'left', whiteSpace: 'nowrap' }}>CATEGORIA DESTINO</th>
                    <th style={{ padding: '7px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', background: 'var(--gray-2)', borderBottom: '2px solid var(--gray-4)', textAlign: 'center', whiteSpace: 'nowrap' }}>TIPO CUSTO</th>
                    {previewActiveMonths.map(mo => (
                      <th key={mo.ps} style={{ padding: '7px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', background: 'var(--gray-2)', borderBottom: '2px solid var(--gray-4)', textAlign: 'right', whiteSpace: 'nowrap' }}>{mo.label.toUpperCase()}</th>
                    ))}
                    <th style={{ padding: '7px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', background: 'var(--gray-2)', borderBottom: '2px solid var(--gray-4)', textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--indigo-11)' }}>TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const jsxRows = [];
                    let lastNome = null;
                    for (let i = 0; i < preview.rows.length; i++) {
                      const row = preview.rows[i];
                      if (row.nomeAmigavel !== lastNome) {
                        lastNome = row.nomeAmigavel;
                        const groupRows = preview.rows.filter(r => r.nomeAmigavel === row.nomeAmigavel);
                        const groupTotal = groupRows.reduce((s, r) => s + Object.values(r.values).reduce((a, v) => a + v, 0), 0);
                        const catStyle = CAT_DISPLAY[row.category] || CAT_DISPLAY['Purchases and Others Cost'];
                        jsxRows.push(
                          <tr key={'grp-' + row.nomeAmigavel} style={{ background: 'rgba(6,182,212,0.08)', borderTop: '2px solid rgba(6,182,212,0.3)' }}>
                            <td colSpan={2} style={{ padding: '5px 10px', fontSize: 11, fontWeight: 800, color: 'var(--cyan-11)' }}>
                              <span style={{ fontFamily: 'monospace', fontSize: 10, color: 'var(--indigo-11)', background: 'var(--indigo-3)', border: '1px solid var(--indigo-6)', padding: '1px 6px', borderRadius: 4, marginRight: 8 }}>{row.glAcct}</span>
                              {row.nomeAmigavel}
                              {!row.hasMapping && <span style={{ marginLeft: 4, fontSize: 9, color: 'var(--amber-11)' }}>⚠</span>}
                            </td>
                            <td style={{ padding: '5px 8px', textAlign: 'center' }}>
                              {row.tipoCusto ? <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 999, background: row.tipoCusto === 'Fixo' ? 'var(--blue-3)' : 'var(--amber-3)', color: row.tipoCusto === 'Fixo' ? 'var(--blue-11)' : 'var(--amber-11)', border: '1px solid ' + (row.tipoCusto === 'Fixo' ? 'var(--blue-6)' : 'var(--amber-6)') }}>{row.tipoCusto}</span> : null}
                            </td>
                            {previewActiveMonths.map(mo => {
                              const ym = mo.ps.slice(0, 7);
                              const grpVal = groupRows.reduce((s, r) => s + (r.values[ym] || 0), 0);
                              return <td key={mo.ps} style={{ padding: '5px 8px', textAlign: 'right', fontSize: 11, fontWeight: 700, color: grpVal ? (grpVal > 0 ? 'var(--cyan-11)' : 'var(--red-11)') : 'var(--gray-6)', fontVariantNumeric: 'tabular-nums' }}>{grpVal ? fmtCurrency(grpVal) : '—'}</td>;
                            })}
                            <td style={{ padding: '5px 8px', textAlign: 'right', fontSize: 11, fontWeight: 800, color: groupTotal > 0 ? 'var(--indigo-11)' : groupTotal < 0 ? 'var(--red-11)' : 'var(--gray-6)', fontVariantNumeric: 'tabular-nums' }}>{groupTotal ? fmtCurrency(groupTotal) : '—'}</td>
                          </tr>
                        );
                      }
                      // Child row: comment + subcategoria badge
                      const rowTotal = Object.values(row.values).reduce((s, v) => s + v, 0);
                      jsxRows.push(
                        <tr key={row.glAcct + '-' + i} style={{ background: i % 2 === 0 ? undefined : 'var(--gray-1)' }}>
                          {/* G/L ACCT column: indented comment text */}
                          <td style={{ padding: '4px 10px 4px 24px', borderBottom: '1px solid var(--gray-3)', fontSize: 11, color: 'var(--gray-11)' }}>
                            <span style={{ color: 'var(--gray-7)', marginRight: 4 }}>↳</span>
                            {row.comment || <span style={{ fontStyle: 'italic', color: 'var(--gray-6)' }}>—</span>}
                          </td>
                          {/* CATEGORIA DESTINO column: subcategoria taxonomy badge */}
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid var(--gray-3)', whiteSpace: 'nowrap' }}>
                            {row.subcategoria
                              ? <span style={{ fontSize: 10, fontWeight: 600, padding: '1px 7px', borderRadius: 5, background: 'var(--violet-3)', color: 'var(--violet-11)', border: '1px solid var(--violet-6)' }}>{row.subcategoria}</span>
                              : null}
                          </td>
                          {/* TIPO CUSTO column: empty for child rows */}
                          <td style={{ borderBottom: '1px solid var(--gray-3)' }} />
                          {previewActiveMonths.map(mo => {
                            const ym = mo.ps.slice(0, 7);
                            const val = row.values[ym];
                            return <td key={mo.ps} style={{ padding: '4px 8px', borderBottom: '1px solid var(--gray-3)', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontSize: 11, color: val ? (val > 0 ? 'var(--green-11)' : 'var(--red-11)') : 'var(--gray-6)', fontWeight: val ? 600 : 400 }}>{val ? fmtCurrency(val) : '—'}</td>;
                          })}
                          <td style={{ padding: '4px 8px', borderBottom: '1px solid var(--gray-3)', textAlign: 'right', fontSize: 11, fontVariantNumeric: 'tabular-nums', color: rowTotal > 0 ? 'var(--indigo-11)' : rowTotal < 0 ? 'var(--red-11)' : 'var(--gray-6)', fontWeight: 600 }}>{rowTotal ? fmtCurrency(rowTotal) : '—'}</td>
                        </tr>
                      );
                    }
                    return jsxRows;
                  })()}
                </tbody>
              </table>
            </div>

            <div style={{ padding: '12px 20px', borderTop: '1px solid var(--gray-5)', display: 'flex', gap: 10, justifyContent: 'flex-end', alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: 'var(--gray-8)', marginRight: 'auto' }}>
                ⚠ Esta ação sobrescreve os campos de expenses do projeto <strong>{projectCode}</strong> com os dados importados.
              </span>
              <button onClick={() => { setPreview(null); setError(''); }} style={{ padding: '7px 16px', borderRadius: 7, border: '1px solid var(--gray-6)', background: 'var(--gray-3)', color: 'var(--gray-11)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Cancelar</button>
              <button onClick={handleConfirm} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 20px', borderRadius: 7, border: 'none', background: 'var(--cyan-9)', color: 'white', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                <Check size={14} /> Projetar na Tela
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
