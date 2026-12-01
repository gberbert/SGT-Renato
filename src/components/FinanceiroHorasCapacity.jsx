import React, { useState, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { subscribeToCapacityConfigs, computeCapacity } from '../services/teamCapacityService';

const r1 = n => Math.round((Number(n) || 0) * 10) / 10;

const CAPACITY_COLS = [
  { id: 'capacityBruto',         label: 'Bruto',       color: '#6b7280' },
  { id: 'capacityBrutoAlocacao', label: 'Alocado',     color: '#38bdf8' },
  { id: 'dailyH',                label: 'Daily',       color: '#f59e0b' },
  { id: 'apoioH',                label: 'Apoio',       color: '#fb923c' },
  { id: 'sustentacaoH',          label: 'Sustentação', color: '#a78bfa' },
  { id: 'catalogoH',             label: 'Catálogo',    color: '#c084fc' },
  { id: 'planejamentoH',         label: 'Planejado',   color: '#4ade80' },
];

export default function FinanceiroHorasCapacity({ rows = [], months = [], startMonth = '' }) {
  const [configs, setConfigs] = useState([]);
  const [search, setSearch] = useState('');
  const [squadFilter, setSquadFilter] = useState('');
  const [selCols, setSelCols] = useState(() => new Set(['planejamentoH']));
  const [showAll, setShowAll] = useState(false);

  useEffect(() => subscribeToCapacityConfigs(setConfigs), []);

  const cfgByMonth = useMemo(() => {
    const m = new Map();
    configs.forEach(c => { if (c.periodStart) m.set(c.periodStart.slice(0, 7), c); });
    return m;
  }, [configs]);

  const capData = useMemo(() => {
    const out = new Map();
    rows.forEach(r => {
      const md = {};
      months.forEach(mo => {
        const mk = mo.ps.slice(0, 7);
        const cfg = cfgByMonth.get(mk);
        if (!cfg) { md[mk] = null; return; }
        const ovr = cfg.memberOverrides?.[r.id];
        md[mk] = computeCapacity(cfg.workingDays, ovr ? { ...cfg.baseParams, ...ovr } : cfg.baseParams);
      });
      out.set(r.id, md);
    });
    return out;
  }, [rows, months, cfgByMonth]);

  const squads = useMemo(() => [...new Set(rows.map(r => r.squad || r.user?.squad || '').filter(Boolean))].sort(), [rows]);

  const filtered = useMemo(() => rows.filter(r => {
    if (search.trim() && !(r.user?.name || r.name || '').toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (squadFilter && (r.squad || r.user?.squad || '') !== squadFilter) return false;
    return true;
  }), [rows, search, squadFilter]);

  const visCols = useMemo(() => showAll ? CAPACITY_COLS : CAPACITY_COLS.filter(c => selCols.has(c.id)), [selCols, showAll]);

  const colTots = useMemo(() => {
    const t = {};
    months.forEach(mo => {
      const mk = mo.ps.slice(0, 7);
      t[mk] = {};
      CAPACITY_COLS.forEach(c => { t[mk][c.id] = 0; });
      filtered.forEach(r => {
        const cap = capData.get(r.id)?.[mk];
        if (!cap) return;
        CAPACITY_COLS.forEach(c => { t[mk][c.id] = r1(t[mk][c.id] + (cap[c.id] || 0)); });
      });
    });
    return t;
  }, [filtered, months, capData]);

  const rowTots = useMemo(() => {
    const m = new Map();
    filtered.forEach(r => {
      const t = {};
      CAPACITY_COLS.forEach(c => {
        t[c.id] = months.reduce((a, mo) => r1(a + (capData.get(r.id)?.[mo.ps.slice(0,7)]?.[c.id] || 0)), 0);
      });
      m.set(r.id, t);
    });
    return m;
  }, [filtered, months, capData]);

  const grand = useMemo(() => {
    const t = {};
    CAPACITY_COLS.forEach(c => { t[c.id] = filtered.reduce((a, r) => r1(a + (rowTots.get(r.id)?.[c.id] || 0)), 0); });
    return t;
  }, [filtered, rowTots]);

  const handleExport = () => {
    const ec = showAll ? CAPACITY_COLS : CAPACITY_COLS.filter(c => selCols.has(c.id));
    const data = filtered.map(r => {
      const row = { 'MEMBRO': r.user?.name || r.name || r.id, 'SQUAD': r.squad || r.user?.squad || '', 'FUNÇÃO': r.user?.role || r.role || '' };
      months.forEach(mo => {
        const mk = mo.ps.slice(0, 7);
        const cap = capData.get(r.id)?.[mk];
        ec.forEach(c => { row[`${mo.label || mk} · ${c.label}`] = cap ? (cap[c.id] || 0) : ''; });
      });
      ec.forEach(c => { row[`TOTAL · ${c.label}`] = rowTots.get(r.id)?.[c.id] || 0; });
      return row;
    });
    if (!data.length) return;
    const ws = XLSX.utils.json_to_sheet(data);
    ws['!cols'] = Object.keys(data[0]).map(k => ({ wch: Math.max(k.length, 10) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Capacity');
    XLSX.writeFile(wb, `capacity_${startMonth || 'export'}.xlsx`);
  };

  const B  = { padding: '7px 10px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--gray-9)', borderBottom: '2px solid var(--gray-4)', whiteSpace: 'nowrap', background: 'var(--gray-2)', position: 'sticky', top: 0, zIndex: 2, textAlign: 'left' };
  const BR = { ...B, textAlign: 'right' };
  const D  = { padding: '7px 10px', fontSize: 12, borderBottom: '1px solid var(--gray-3)', whiteSpace: 'nowrap', verticalAlign: 'middle' };
  const DR = { ...D, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };

  const missing = months.filter(mo => !cfgByMonth.has(mo.ps.slice(0, 7)));
  const totalPlanejado = months.reduce((a, mo) => r1(a + (colTots[mo.ps.slice(0,7)]?.planejamentoH || 0)), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {missing.length > 0 && (
        <div style={{ padding: '8px 14px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.4)', borderRadius: 8, fontSize: 12, color: '#fbbf24' }}>
          ⚠️ Sem capacity configurado para: {missing.map(mo => mo.label || mo.ps.slice(0,7)).join(', ')}. Configure em <strong>Team → Capacity</strong>.
        </div>
      )}

      {/* Controls */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', background: 'var(--gray-2)', borderRadius: 8, padding: '10px 14px', border: '1px solid var(--gray-5)' }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="🔍 Buscar membro…"
          style={{ flex: 1, minWidth: 180, padding: '5px 10px', borderRadius: 6, border: '1px solid var(--gray-6)', background: 'var(--gray-1)', color: 'var(--gray-12)', fontSize: 12, outline: 'none' }} />
        {squads.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-9)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Squad</span>
            <select value={squadFilter} onChange={e => setSquadFilter(e.target.value)}
              style={{ padding: '4px 8px', borderRadius: 6, border: `1px solid ${squadFilter ? 'var(--indigo-6)' : 'var(--gray-6)'}`, background: squadFilter ? 'var(--indigo-2)' : 'var(--gray-1)', color: squadFilter ? 'var(--indigo-11)' : 'var(--gray-12)', fontSize: 11, cursor: 'pointer', outline: 'none', maxWidth: 160 }}>
              <option value="">— Todos —</option>
              {squads.map(sq => <option key={sq} value={sq}>{sq}</option>)}
            </select>
            {squadFilter && <button type="button" onClick={() => setSquadFilter('')} style={{ fontSize: 10, color: 'var(--red-10)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700 }}>✕</button>}
          </div>
        )}
        <div style={{ width: 1, height: 20, background: 'var(--gray-5)', flexShrink: 0 }} />
        {/* Metric pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-9)', textTransform: 'uppercase', letterSpacing: '0.06em', flexShrink: 0 }}>Métricas</span>
          <button type="button" onClick={() => setShowAll(v => !v)}
            style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: `1px solid ${showAll ? 'rgba(99,102,241,0.7)' : 'var(--gray-6)'}`, background: showAll ? 'rgba(99,102,241,0.15)' : 'transparent', color: showAll ? '#818cf8' : 'var(--gray-11)' }}>
            {showAll ? '⊟ Reduzir' : '⊞ Todas'}
          </button>
          {!showAll && CAPACITY_COLS.map(col => {
            const on = selCols.has(col.id);
            return (
              <button key={col.id} type="button"
                onClick={() => setSelCols(p => { const n = new Set(p); on ? n.delete(col.id) : n.add(col.id); return n; })}
                style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: `1px solid ${on ? col.color + '99' : 'var(--gray-6)'}`, background: on ? col.color + '22' : 'transparent', color: on ? col.color : 'var(--gray-10)', whiteSpace: 'nowrap', transition: 'all 0.12s' }}>
                {col.label}
              </button>
            );
          })}
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: 'var(--gray-9)' }}>{filtered.length} membro{filtered.length !== 1 ? 's' : ''}</span>
          <button type="button" onClick={handleExport}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 6, border: '1px solid var(--green-7)', background: 'var(--green-3)', color: 'var(--green-11)', fontSize: 11, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            ⬇ Excel
          </button>
        </div>
      </div>

      {/* Summary */}
      {filtered.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '8px 14px', background: 'var(--gray-3)', borderRadius: 8, border: '1px solid var(--gray-4)', fontSize: 12, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, color: 'var(--gray-12)' }}>{filtered.length} <span style={{ fontWeight: 400, color: 'var(--gray-9)' }}>membros</span></span>
          {grand.planejamentoH > 0 && (
            <><span style={{ width: 1, height: 16, background: 'var(--gray-5)', flexShrink: 0 }} />
            <span style={{ fontWeight: 700, color: '#4ade80' }}>{grand.planejamentoH}h <span style={{ fontWeight: 400, color: 'var(--gray-9)', fontSize: 11 }}>Horas Planejadas (total)</span></span></>
          )}
          {totalPlanejado > 0 && (
            <><span style={{ width: 1, height: 16, background: 'var(--gray-5)', flexShrink: 0 }} />
            <span style={{ fontWeight: 700, color: '#38bdf8' }}>{totalPlanejado}h <span style={{ fontWeight: 400, color: 'var(--gray-9)', fontSize: 11 }}>soma mensal no período</span></span></>
          )}
        </div>
      )}

      {/* Table */}
      <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--gray-4)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700 }}>
          <thead>
            <tr>
              <th style={{ ...B, minWidth: 180 }}>MEMBRO</th>
              <th style={{ ...B, minWidth: 90 }}>SQUAD</th>
              <th style={{ ...B, minWidth: 80 }}>FUNÇÃO</th>
              {months.map(mo => (
                <th key={mo.ps} colSpan={visCols.length} style={{ ...BR, background: 'rgba(99,102,241,0.08)', borderLeft: '1px solid rgba(99,102,241,0.2)', textAlign: 'center' }}>
                  {mo.label || mo.ps.slice(0,7)}
                  {!cfgByMonth.has(mo.ps.slice(0,7)) && <span style={{ color: '#f59e0b', marginLeft: 4 }}>⚠</span>}
                </th>
              ))}
              {visCols.map(col => (
                <th key={`tot-${col.id}`} style={{ ...BR, color: col.color, borderLeft: '1px solid rgba(99,102,241,0.2)' }}>TOTAL {col.label}</th>
              ))}
            </tr>
            {visCols.length > 1 && (
              <tr>
                <th style={{ ...B, fontSize: 9 }} colSpan={3} />
                {months.map(mo => visCols.map(col => (
                  <th key={`${mo.ps}-${col.id}`} style={{ ...BR, fontSize: 9, color: col.color, background: 'rgba(99,102,241,0.04)', borderLeft: col === visCols[0] ? '1px solid rgba(99,102,241,0.2)' : undefined }}>
                    {col.label}
                  </th>
                )))}
                {visCols.map(col => <th key={`tot2-${col.id}`} style={{ ...BR, fontSize: 9, color: col.color, borderLeft: col === visCols[0] ? '1px solid rgba(99,102,241,0.2)' : undefined }} />)}
              </tr>
            )}
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={3 + months.length * visCols.length + visCols.length} style={{ ...D, padding: 32, textAlign: 'center', color: 'var(--gray-8)' }}>Nenhum membro encontrado.</td></tr>
            )}
            {filtered.map((r, idx) => {
              const name = r.user?.name || r.name || r.id;
              const squad = r.squad || r.user?.squad || '—';
              const role = r.user?.role || r.role || '—';
              const rt = rowTots.get(r.id) || {};
              return (
                <tr key={r.id} style={{ background: idx % 2 === 0 ? undefined : 'var(--gray-1)' }}>
                  <td style={{ ...D, fontWeight: 600, color: 'var(--gray-12)' }}>{name}</td>
                  <td style={D}>
                    {squad !== '—' ? (
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.35)', color: '#6ee7b7' }}>{squad}</span>
                    ) : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                  </td>
                  <td style={{ ...D, fontSize: 11, color: 'var(--gray-10)' }}>{role}</td>
                  {months.map(mo => {
                    const mk = mo.ps.slice(0, 7);
                    const cap = capData.get(r.id)?.[mk];
                    const hasCfg = cfgByMonth.has(mk);
                    return visCols.map(col => (
                      <td key={`${mo.ps}-${col.id}`} style={{ ...DR, borderLeft: col === visCols[0] ? '1px solid rgba(99,102,241,0.15)' : undefined, background: !hasCfg ? 'rgba(245,158,11,0.04)' : undefined }}>
                        {cap ? (
                          cap[col.id] > 0 ? (
                            <span style={{ fontWeight: col.id === 'planejamentoH' ? 800 : 600, color: col.id === 'planejamentoH' ? col.color : 'var(--gray-11)' }}>
                              {cap[col.id]}h
                            </span>
                          ) : <span style={{ color: 'var(--gray-6)' }}>—</span>
                        ) : <span style={{ color: 'var(--gray-6)', fontSize: 10 }}>—</span>}
                      </td>
                    ));
                  })}
                  {visCols.map(col => (
                    <td key={`rot-${r.id}-${col.id}`} style={{ ...DR, borderLeft: col === visCols[0] ? '1px solid rgba(99,102,241,0.2)' : undefined, background: 'rgba(99,102,241,0.04)', fontWeight: col.id === 'planejamentoH' ? 800 : 600, color: col.id === 'planejamentoH' ? col.color : 'var(--gray-11)' }}>
                      {rt[col.id] > 0 ? `${rt[col.id]}h` : '—'}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {/* Totals footer */}
          {filtered.length > 0 && (
            <tfoot>
              <tr style={{ background: 'var(--gray-3)', borderTop: '2px solid var(--gray-4)' }}>
                <td style={{ ...B, fontSize: 11, color: 'var(--gray-12)' }} colSpan={3}>TOTAL ({filtered.length} membros)</td>
                {months.map(mo => {
                  const mk = mo.ps.slice(0, 7);
                  return visCols.map(col => (
                    <td key={`${mo.ps}-${col.id}-tot`} style={{ ...BR, borderLeft: col === visCols[0] ? '1px solid rgba(99,102,241,0.2)' : undefined, fontWeight: 800, color: col.id === 'planejamentoH' ? col.color : 'var(--gray-11)' }}>
                      {colTots[mk]?.[col.id] > 0 ? `${colTots[mk][col.id]}h` : '—'}
                    </td>
                  ));
                })}
                {visCols.map(col => (
                  <td key={`grand-${col.id}`} style={{ ...BR, borderLeft: col === visCols[0] ? '1px solid rgba(99,102,241,0.2)' : undefined, fontWeight: 900, color: col.id === 'planejamentoH' ? col.color : 'var(--gray-12)', fontSize: 13, background: 'rgba(99,102,241,0.08)' }}>
                    {grand[col.id] > 0 ? `${grand[col.id]}h` : '—'}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
