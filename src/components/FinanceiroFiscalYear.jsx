import React, { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { collection, onSnapshot, setDoc, deleteDoc, doc, serverTimestamp, query, orderBy } from 'firebase/firestore';
import { Plus, Check, X, ChevronDown, ChevronRight, Trash2 } from 'lucide-react';

const COL = 'financeiro_fiscal_years';
const MONTH_PT = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const pad = n => String(n).padStart(2, '0');

function buildMonths(startYear) {
  return Array.from({ length: 12 }, (_, i) => {
    const seq = i + 1;
    const calMonth = (seq - 1 + 3) % 12; // seq1=Abr(3)…seq12=Mar(2)
    const calYear  = startYear + (seq <= 9 ? 0 : 1); // Jan(seq10)..Mar(seq12) = next year
    return { seq, ym: `${calYear}-${pad(calMonth + 1)}`, label: `${MONTH_PT[calMonth]}/${String(calYear).slice(2)}`, enabled: true, codigo: pad(seq) };
  });
}

export default function FinanceiroFiscalYear() {
  const [fiscalYears, setFiscalYears] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState({});
  const [editing, setEditing] = useState({}); // docId → { months }
  const [saving, setSaving] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [newYear, setNewYear] = useState(String(new Date().getFullYear()));
  const [newError, setNewError] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    return onSnapshot(query(collection(db, COL), orderBy('startYear', 'desc')),
      s => { setFiscalYears(s.docs.map(d => ({ id: d.id, ...d.data() }))); setLoading(false); },
      () => setLoading(false));
  }, []);

  const toggle = id => setExpanded(p => ({ ...p, [id]: !p[id] }));

  const startEdit = fy => setEditing(p => ({ ...p, [fy.id]: JSON.parse(JSON.stringify(fy.months || [])) }));
  const cancelEdit = id => setEditing(p => { const n = { ...p }; delete n[id]; return n; });

  const setMonth = (fyId, seq, field, val) => {
    setEditing(p => ({
      ...p,
      [fyId]: p[fyId].map(m => m.seq === seq ? { ...m, [field]: field === 'enabled' ? val : val } : m)
    }));
  };

  const saveEdit = async fy => {
    setSaving(fy.id);
    try {
      const by = auth?.currentUser?.displayName || auth?.currentUser?.email || 'Usuário';
      await setDoc(doc(db, COL, fy.id), { ...fy, months: editing[fy.id], updatedAt: serverTimestamp(), updatedBy: by }, { merge: true });
      cancelEdit(fy.id);
    } catch (e) { alert('Erro ao salvar.'); console.error(e); }
    finally { setSaving(null); }
  };

  const createFY = async () => {
    const y = parseInt(newYear, 10);
    if (!y || y < 2000 || y > 2100) { setNewError('Ano inválido.'); return; }
    const docId = `FY${y}`;
    if (fiscalYears.find(f => f.id === docId)) { setNewError(`${docId} já existe.`); return; }
    setCreating(true); setNewError('');
    try {
      const by = auth?.currentUser?.displayName || auth?.currentUser?.email || 'Usuário';
      await setDoc(doc(db, COL, docId), { fiscalYearId: docId, startYear: y, months: buildMonths(y), createdAt: serverTimestamp(), createdBy: by, updatedAt: serverTimestamp(), updatedBy: by });
      setShowNew(false); setNewYear(String(new Date().getFullYear()));
      setExpanded(p => ({ ...p, [docId]: true }));
      setEditing(p => ({ ...p, [docId]: buildMonths(y) }));
    } catch (e) { setNewError('Erro ao criar.'); console.error(e); }
    finally { setCreating(false); }
  };

  const deleteFY = async id => {
    if (!window.confirm(`Excluir ${id}?`)) return;
    try { await deleteDoc(doc(db, COL, id)); } catch { alert('Erro ao excluir.'); }
  };

  const th = { padding: '6px 10px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--gray-9)', background: 'var(--gray-2)', borderBottom: '2px solid var(--gray-4)', textAlign: 'left', whiteSpace: 'nowrap' };
  const td = { padding: '7px 10px', fontSize: 12, borderBottom: '1px solid var(--gray-3)', verticalAlign: 'middle' };

  return (
    <div style={{ background: 'var(--gray-1)', borderRadius: 10, border: '1px solid var(--gray-4)', overflow: 'hidden' }}>
      {/* header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid var(--gray-4)', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-12)' }}>📅 Fiscal Year — Calendário de Meses</div>
          <div style={{ fontSize: 11, color: 'var(--gray-9)', marginTop: 2 }}>Ano fiscal: Abril (Ano Y) → Março (Ano Y+1) · {fiscalYears.length} ano{fiscalYears.length !== 1 ? 's' : ''} cadastrado{fiscalYears.length !== 1 ? 's' : ''}</div>
        </div>
        <button onClick={() => setShowNew(v => !v)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 14px', borderRadius: 7, fontSize: 12, fontWeight: 700, border: 'none', background: 'var(--teal-9)', color: 'white', cursor: 'pointer' }}>
          <Plus size={14} /> Novo Ano Fiscal
        </button>
      </div>

      {/* new year form */}
      {showNew && (
        <div style={{ padding: '12px 16px', background: 'var(--teal-2)', borderBottom: '1px solid var(--teal-4)', display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--gray-10)', display: 'block', marginBottom: 4 }}>Ano de início (Março deste ano)</label>
            <input type="number" min={2000} max={2100} value={newYear} onChange={e => setNewYear(e.target.value)}
              style={{ padding: '7px 12px', fontSize: 13, borderRadius: 6, border: `1px solid ${newError ? 'var(--red-7)' : 'var(--teal-6)'}`, background: 'var(--gray-1)', color: 'var(--gray-12)', outline: 'none', width: 110 }} />
            {newYear && !newError && <div style={{ fontSize: 10, color: 'var(--teal-11)', marginTop: 3 }}>FY{newYear}: Abr/{String(newYear).slice(2)} → Mar/{String(parseInt(newYear)+1).slice(2)}</div>}
            {newError && <div style={{ fontSize: 11, color: 'var(--red-11)', marginTop: 3 }}>{newError}</div>}
          </div>
          <button onClick={createFY} disabled={creating} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 16px', borderRadius: 7, fontSize: 12, fontWeight: 700, border: 'none', background: 'var(--green-9)', color: 'white', cursor: 'pointer', opacity: creating ? 0.7 : 1 }}>
            <Check size={13} /> {creating ? 'Criando…' : 'Criar'}
          </button>
          <button onClick={() => { setShowNew(false); setNewError(''); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 12px', borderRadius: 7, fontSize: 12, fontWeight: 700, border: '1px solid var(--gray-6)', background: 'var(--gray-3)', color: 'var(--gray-11)', cursor: 'pointer' }}>
            <X size={13} /> Cancelar
          </button>
        </div>
      )}

      {/* list */}
      {loading ? (
        <div style={{ padding: 32, textAlign: 'center', color: 'var(--gray-8)' }}>Carregando…</div>
      ) : fiscalYears.length === 0 ? (
        <div style={{ padding: 32, textAlign: 'center', color: 'var(--gray-8)' }}>Nenhum ano fiscal cadastrado.</div>
      ) : (
        fiscalYears.map(fy => {
          const isOpen = !!expanded[fy.id];
          const editMonths = editing[fy.id];
          const isSaving = saving === fy.id;
          return (
            <div key={fy.id} style={{ borderBottom: '1px solid var(--gray-4)' }}>
              {/* row header */}
              <div style={{ display: 'flex', alignItems: 'center', padding: '10px 16px', gap: 12, cursor: 'pointer', background: isOpen ? 'var(--teal-2)' : undefined, transition: 'background 0.15s' }}
                onClick={() => toggle(fy.id)}>
                {isOpen ? <ChevronDown size={15} style={{ color: 'var(--teal-11)', flexShrink: 0 }} /> : <ChevronRight size={15} style={{ color: 'var(--gray-9)', flexShrink: 0 }} />}
                <span style={{ fontSize: 14, fontWeight: 800, color: isOpen ? 'var(--teal-11)' : 'var(--gray-12)' }}>{fy.id}</span>
                <span style={{ fontSize: 11, color: 'var(--gray-8)' }}>Abr/{String(fy.startYear).slice(2)} → Mar/{String(fy.startYear + 1).slice(2)}</span>
                <span style={{ fontSize: 11, color: 'var(--gray-8)', marginLeft: 'auto' }}>{(fy.months || []).filter(m => m.enabled).length} / 12 meses ativos</span>
                <button onClick={e => { e.stopPropagation(); deleteFY(fy.id); }} title="Excluir ano fiscal" style={{ padding: '3px 7px', borderRadius: 5, border: '1px solid var(--red-6)', background: 'var(--red-2)', color: 'var(--red-10)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}>
                  <Trash2 size={12} />
                </button>
              </div>

              {/* expanded months editor */}
              {isOpen && (
                <div style={{ padding: '0 16px 16px' }}>
                  {!editMonths ? (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 10 }}>
                      <button onClick={() => startEdit(fy)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 14px', borderRadius: 7, fontSize: 12, fontWeight: 700, border: '1px solid var(--teal-7)', background: 'var(--teal-3)', color: 'var(--teal-11)', cursor: 'pointer' }}>
                        ✏️ Editar Meses
                      </button>
                    </div>
                  ) : (
                    <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 8 }}>
                      <button onClick={() => saveEdit(fy)} disabled={isSaving} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 14px', borderRadius: 7, fontSize: 12, fontWeight: 700, border: 'none', background: 'var(--green-9)', color: 'white', cursor: 'pointer', opacity: isSaving ? 0.7 : 1 }}>
                        <Check size={13} /> {isSaving ? 'Salvando…' : 'Salvar Meses'}
                      </button>
                      <button onClick={() => cancelEdit(fy.id)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', borderRadius: 7, fontSize: 12, fontWeight: 700, border: '1px solid var(--gray-6)', background: 'var(--gray-3)', color: 'var(--gray-11)', cursor: 'pointer' }}>
                        <X size={13} /> Cancelar
                      </button>
                    </div>
                  )}
                  <div style={{ overflowX: 'auto', borderRadius: 8, border: '1px solid var(--gray-4)' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 480 }}>
                      <thead><tr>
                        <th style={{ ...th, width: 50 }}>#</th>
                        <th style={th}>MÊS / ANO</th>
                        <th style={{ ...th, width: 90 }}>ATIVO</th>
                        <th style={th}>CÓDIGO</th>
                      </tr></thead>
                      <tbody>
                        {(editMonths || fy.months || []).map((m, i) => (
                          <tr key={m.seq} style={{ background: i % 2 === 0 ? undefined : 'var(--gray-1)' }}>
                            <td style={{ ...td, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'center' }}>P{pad(m.seq)}</td>
                            <td style={{ ...td, fontWeight: 600, color: m.enabled !== false ? 'var(--teal-11)' : 'var(--gray-7)' }}>
                              {m.label}
                              {m.ym && <span style={{ fontSize: 10, color: 'var(--gray-7)', marginLeft: 6 }}>({m.ym})</span>}
                            </td>
                            <td style={{ ...td, textAlign: 'center' }}>
                              {editMonths ? (
                                <button type="button" onClick={() => setMonth(fy.id, m.seq, 'enabled', !m.enabled)}
                                  style={{ padding: '3px 12px', borderRadius: 999, fontSize: 11, fontWeight: 700, border: 'none', cursor: 'pointer', background: m.enabled ? 'var(--green-9)' : 'var(--gray-4)', color: m.enabled ? 'white' : 'var(--gray-9)', transition: 'all 0.15s' }}>
                                  {m.enabled ? 'Ativo' : 'Inativo'}
                                </button>
                              ) : (
                                <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: m.enabled !== false ? 'var(--green-3)' : 'var(--gray-3)', color: m.enabled !== false ? 'var(--green-11)' : 'var(--gray-9)', border: `1px solid ${m.enabled !== false ? 'var(--green-7)' : 'var(--gray-5)'}` }}>
                                  {m.enabled !== false ? 'Ativo' : 'Inativo'}
                                </span>
                              )}
                            </td>
                            <td style={td}>
                              {editMonths ? (
                                <input type="text" value={m.codigo} onChange={e => setMonth(fy.id, m.seq, 'codigo', e.target.value)}
                                  style={{ padding: '4px 8px', fontSize: 12, fontWeight: 700, borderRadius: 5, border: '1px solid var(--teal-6)', background: 'var(--gray-1)', color: 'var(--gray-12)', outline: 'none', width: 90, fontFamily: 'monospace' }} />
                              ) : (
                                <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12, color: 'var(--teal-11)', background: 'var(--teal-3)', border: '1px solid var(--teal-6)', padding: '2px 8px', borderRadius: 5 }}>{m.codigo || '—'}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
