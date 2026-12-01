/**
 * FinanceiroHorasCapacity.jsx
 *
 * Aba "Capacity" na seção HORA do Financeiro.
 * Layout IDÊNTICO à aba Estimativa — mesmas colunas, mesma tabela —
 * mas exibe horas planejadas (planejamentoH) do TeamCapacity no lugar
 * das horas calculadas por jornada.
 */
import React, { useState, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { subscribeToCapacityConfigs, computeCapacity } from '../services/teamCapacityService';

const r1 = n => Math.round((Number(n) || 0) * 10) / 10;
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

function fmtCurrency(v) {
  if (!v && v !== 0) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}
function getUserLabel(u) { return u?.displayName || u?.shortName || u?.name || u?.email || u?.id || 'Sem nome'; }

export default function FinanceiroHorasCapacity({ rows = [], months = [], viewMode = 'horas', startMonth = '', setSelectedUser }) {
  const [configs, setConfigs] = useState([]);
  const [search, setSearch] = useState('');

  useEffect(() => subscribeToCapacityConfigs(setConfigs), []);

  // Map YYYY-MM → config
  const cfgByMonth = useMemo(() => {
    const m = new Map();
    configs.forEach(c => { if (c.periodStart) m.set(c.periodStart.slice(0, 7), c); });
    return m;
  }, [configs]);

  // For each row+month, compute planejamentoH
  const capHours = useMemo(() => {
    // Map: memberId → { YYYY-MM: { planejamentoH, csrRate } }
    const out = new Map();
    rows.forEach(r => {
      const md = {};
      months.forEach(mo => {
        const mk = mo.ps.slice(0, 7);
        const cfg = cfgByMonth.get(mk);
        if (!cfg) { md[mk] = null; return; }
        const ovr = cfg.memberOverrides?.[r.id];
        const params = ovr ? { ...cfg.baseParams, ...ovr } : cfg.baseParams;
        const cap = computeCapacity(cfg.workingDays, params);
        md[mk] = r1(cap.planejamentoH || 0);
      });
      out.set(r.id, md);
    });
    return out;
  }, [rows, months, cfgByMonth]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    if (!search.trim()) return rows;
    const q = search.trim().toLowerCase();
    return rows.filter(r => getUserLabel(r.user).toLowerCase().includes(q) || (r.user?.sapId || '').toLowerCase().includes(q));
  }, [rows, search]);

  // Per-month totals
  const colTotals = useMemo(() => {
    return months.map(mo => {
      const mk = mo.ps.slice(0, 7);
      const totH = r1(filteredRows.reduce((a, r) => a + (capHours.get(r.id)?.[mk] ?? 0), 0));
      const totV = r2(filteredRows.reduce((a, r) => {
        const h = capHours.get(r.id)?.[mk] ?? 0;
        return a + r2(h * r.csrRate);
      }, 0));
      return { h: totH, v: totV };
    });
  }, [filteredRows, months, capHours]);

  const grandTotal = useMemo(() => ({
    h: r1(colTotals.reduce((a, c) => a + c.h, 0)),
    v: r2(colTotals.reduce((a, c) => a + c.v, 0)),
  }), [colTotals]);

  // Export
  const handleExport = () => {
    const data = filteredRows.map(r => {
      const row = {
        'MEMBRO': getUserLabel(r.user),
        'SAP': r.user?.sapId || '—',
        'CÓD. PROJETO': r.user?.projectCode || '—',
        'SQUAD': r.userSquads?.map(s => s.label).join('; ') || '—',
        'CONTRATO': r.user?.contract || '—',
        'CSR (R$/h)': r.csrRate,
      };
      months.forEach(mo => {
        const mk = mo.ps.slice(0, 7);
        const h = capHours.get(r.id)?.[mk] ?? 0;
        row[`${mo.label} (h)`] = h;
        row[`${mo.label} (R$)`] = r2(h * r.csrRate);
      });
      const totH = r1(months.reduce((a, mo) => a + (capHours.get(r.id)?.[mo.ps.slice(0,7)] ?? 0), 0));
      row['TOTAL (h)'] = totH;
      row['TOTAL (R$)'] = r2(totH * r.csrRate);
      return row;
    });
    if (!data.length) return;
    const ws = XLSX.utils.json_to_sheet(data);
    ws['!cols'] = Object.keys(data[0]).map(k => ({ wch: Math.max(k.length, 10) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Capacity');
    XLSX.writeFile(wb, `capacity_${startMonth || 'export'}.xlsx`);
  };

  // Table styles — identical to Estimativa
  const B  = { padding: '6px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--gray-9)', borderBottom: '2px solid var(--gray-4)', whiteSpace: 'nowrap', background: 'var(--gray-2)', position: 'sticky', top: 0, zIndex: 2 };
  const THL = { ...B, textAlign: 'left' };
  const THR = { ...B, textAlign: 'right' };
  const D  = { padding: '6px 8px', fontSize: 12, borderBottom: '1px solid var(--gray-3)', whiteSpace: 'nowrap', verticalAlign: 'middle' };
  const TDL = { ...D, textAlign: 'left' };
  const TDR = { ...D, textAlign: 'right' };
  const F  = { padding: '6px 8px', fontSize: 12, fontWeight: 700, background: 'var(--gray-3)', whiteSpace: 'nowrap', verticalAlign: 'middle', borderTop: '2px solid var(--gray-5)', color: 'var(--gray-11)' };
  const TFL = { ...F, textAlign: 'left' };
  const TFR = { ...F, textAlign: 'right' };

  const missing = months.filter(mo => !cfgByMonth.has(mo.ps.slice(0, 7)));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Missing months warning */}
      {missing.length > 0 && (
        <div style={{ padding: '8px 14px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.4)', borderRadius: 8, fontSize: 12, color: '#fbbf24' }}>
          ⚠️ Sem configuração de capacity para: <strong>{missing.map(mo => mo.label || mo.ps.slice(0,7)).join(', ')}</strong>. Configure em <strong>Team → Capacity</strong>.
        </div>
      )}

      {/* Controls — same style as Estimativa */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <input
          value={search} onChange={e => setSearch(e.target.value)}
          placeholder="🔍 Buscar por nome ou SAP..."
          style={{ flex: 1, minWidth: 260, padding: '5px 10px', borderRadius: 6, border: '1px solid var(--gray-6)', background: 'var(--gray-1)', color: 'var(--gray-12)', fontSize: 12, outline: 'none' }}
        />
        <button type="button" onClick={handleExport}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 7, fontSize: 12, fontWeight: 700, border: '1px solid var(--green-7)', background: 'var(--green-3)', color: 'var(--green-11)', cursor: 'pointer', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
          ⬇ Exportar Excel
        </button>
        <span style={{ fontSize: 12, color: 'var(--gray-9)', whiteSpace: 'nowrap' }}>{filteredRows.length} membro{filteredRows.length !== 1 ? 's' : ''}</span>
      </div>

      {/* Table — identical structure to Estimativa */}
      <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--gray-4)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 860 }}>
          <thead>
            <tr>
              <th style={THL}>MEMBRO</th>
              <th style={THL}>SAP</th>
              <th style={{ ...B, textAlign: 'center' }}>STATUS</th>
              <th style={THL}>CÓD. PROJETO</th>
              <th style={THL}>SQUAD</th>
              <th style={THL}>CONTRATO</th>
              <th style={THR}>CSR</th>
              {months.map((mo, i) => (
                <th key={mo.ps} style={{ ...THR, lineHeight: 1.3 }}>
                  <div>{mo.label.toUpperCase()}</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: viewMode === 'horas' ? 'var(--green-11)' : 'var(--teal-11)', marginTop: 2 }}>
                    {viewMode === 'horas'
                      ? (colTotals[i].h > 0 ? `${colTotals[i].h}h` : '—')
                      : fmtCurrency(colTotals[i].v)}
                  </div>
                </th>
              ))}
              <th style={{ ...THR, color: 'var(--indigo-11)' }}>AÇÕES</th>
              <th style={{ ...THR, color: 'var(--indigo-11)', lineHeight: 1.3 }}>
                <div>TOTAL</div>
                <div style={{ fontSize: 11, fontWeight: 600, color: viewMode === 'horas' ? 'var(--indigo-11)' : 'var(--teal-11)', marginTop: 2 }}>
                  {viewMode === 'horas' ? `${grandTotal.h}h` : fmtCurrency(grandTotal.v)}
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 && (
              <tr><td colSpan={8 + months.length + 1} style={{ ...TDL, padding: 32, textAlign: 'center', color: 'var(--gray-8)' }}>Nenhum membro encontrado.</td></tr>
            )}
            {filteredRows.map((r, idx) => {
              const name = getUserLabel(r.user);
              const memberCapH = capHours.get(r.id) || {};
              const rowTotH = r1(months.reduce((a, mo) => a + (memberCapH[mo.ps.slice(0,7)] ?? 0), 0));
              const rowTotV = r2(months.reduce((a, mo) => {
                const h = memberCapH[mo.ps.slice(0,7)] ?? 0;
                return a + r2(h * r.csrRate);
              }, 0));
              return (
                <tr key={r.id} style={{ background: idx % 2 === 0 ? undefined : 'var(--gray-1)' }}>
                  <td style={{ ...TDL, maxWidth: 160 }}>
                    <span style={{ fontWeight: 600, color: 'var(--gray-12)', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 160 }} title={name}>{name}</span>
                  </td>
                  <td style={TDL}>
                    {r.user?.sapId
                      ? <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--violet-11)', background: 'var(--violet-3)', border: '1px solid var(--violet-7)', borderRadius: 6, padding: '2px 7px', fontFamily: 'monospace' }}>{r.user.sapId}</span>
                      : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                  </td>
                  <td style={{ ...D, textAlign: 'center' }}>
                    {r.user?.status
                      ? <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: r.user.status.toLowerCase() === 'inativo' ? 'var(--gray-3)' : 'var(--green-3)', border: `1px solid ${r.user.status.toLowerCase() === 'inativo' ? 'var(--gray-6)' : 'var(--green-7)'}`, color: r.user.status.toLowerCase() === 'inativo' ? 'var(--gray-9)' : 'var(--green-11)', whiteSpace: 'nowrap' }}>{r.user.status}</span>
                      : <span style={{ color: 'var(--gray-7)', fontSize: 10 }}>—</span>}
                  </td>
                  <td style={TDL}>
                    {r.user?.projectCode
                      ? <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--amber-11)', background: 'var(--amber-3)', border: '1px solid var(--amber-7)', borderRadius: 6, padding: '2px 7px' }}>{r.user.projectCode}</span>
                      : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                  </td>
                  <td style={TDL}>
                    <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                      {r.userSquads?.length > 0
                        ? r.userSquads.map(sq => <span key={sq.id} style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 999, background: 'var(--cyan-3)', border: '1px solid var(--cyan-7)', color: 'var(--cyan-11)', whiteSpace: 'nowrap' }}>{sq.label.toUpperCase()}</span>)
                        : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                    </div>
                  </td>
                  <td style={TDL}>
                    {r.user?.contract
                      ? <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--gray-3)', border: '1px solid var(--gray-6)', color: 'var(--gray-11)' }}>{r.user.contract}</span>
                      : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                  </td>
                  <td style={TDR}>
                    {r.csrRate > 0
                      ? <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--violet-11)', fontVariantNumeric: 'tabular-nums' }}>{fmtCurrency(r.csrRate)}</span>
                      : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                  </td>
                  {months.map(mo => {
                    const mk = mo.ps.slice(0, 7);
                    const h = memberCapH[mk] ?? null;
                    const v = h != null ? r2(h * r.csrRate) : null;
                    const hasCfg = cfgByMonth.has(mk);
                    const display = viewMode === 'horas'
                      ? (h != null && h > 0 ? `${h}h` : '—')
                      : (v != null && v > 0 ? fmtCurrency(v) : '—');
                    const color = viewMode === 'horas'
                      ? (h != null && h > 0 ? 'var(--green-11)' : 'var(--gray-7)')
                      : (v != null && v > 0 ? 'var(--teal-11)' : 'var(--gray-7)');
                    return (
                      <td key={mk} style={{ ...TDR, background: !hasCfg ? 'rgba(245,158,11,0.04)' : undefined }}>
                        {!hasCfg
                          ? <span style={{ color: '#f59e0b', fontSize: 10 }}>⚠</span>
                          : <span style={{ fontVariantNumeric: 'tabular-nums', color, fontWeight: (h != null && h > 0) ? 600 : 400 }}>{display}</span>}
                      </td>
                    );
                  })}
                  <td style={TDR}>
                    <button type="button" title="Ver detalhes do membro"
                      onClick={() => setSelectedUser && setSelectedUser(r.user)}
                      style={{ padding: '2px 8px', borderRadius: 6, border: '1px solid var(--gray-6)', background: 'var(--gray-2)', color: 'var(--gray-10)', fontSize: 11, cursor: 'pointer', fontWeight: 600 }}>
                      👤
                    </button>
                  </td>
                  <td style={{ ...TDR, background: 'var(--indigo-2)' }}>
                    <span style={{ fontWeight: 700, color: 'var(--indigo-11)', fontVariantNumeric: 'tabular-nums' }}>
                      {viewMode === 'horas' ? (rowTotH > 0 ? `${rowTotH}h` : '—') : (rowTotV > 0 ? fmtCurrency(rowTotV) : '—')}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          {filteredRows.length > 0 && (
            <tfoot>
              <tr>
                <td style={TFL} colSpan={7}>TOTAL ({filteredRows.length} membros)</td>
                {months.map((mo, i) => (
                  <td key={mo.ps} style={TFR}>
                    <span style={{ color: viewMode === 'horas' ? 'var(--green-11)' : 'var(--teal-11)', fontVariantNumeric: 'tabular-nums' }}>
                      {viewMode === 'horas'
                        ? (colTotals[i].h > 0 ? `${colTotals[i].h}h` : '—')
                        : fmtCurrency(colTotals[i].v)}
                    </span>
                  </td>
                ))}
                <td style={TFR} />
                <td style={{ ...TFR, background: 'var(--indigo-2)', color: 'var(--indigo-11)' }}>
                  {viewMode === 'horas' ? `${grandTotal.h}h` : fmtCurrency(grandTotal.v)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
