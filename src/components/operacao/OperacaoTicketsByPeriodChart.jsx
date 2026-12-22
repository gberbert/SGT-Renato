import React, { useMemo, useState } from 'react';
import { Box, Flex, Text } from '@radix-ui/themes';
import { BarChart2, X } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip as RTooltip, ResponsiveContainer, LabelList,
} from 'recharts';

const ESCOPOS_META = [
  { key: 'PROBLEMAS',    label: 'PROBLEMAS',    color: '#ff4d4f' },
  { key: 'DEMANDA FAST', label: 'DEMANDA FAST', color: '#ff9f43' },
  { key: 'DEMANDA',      label: 'DEMANDA',      color: '#3b82f6' },
  { key: 'INCIDENTE',    label: 'INCIDENTE',    color: '#2ecc71' },
  { key: 'SOLICITACAO',  label: 'SOLICITACAO',  color: '#00c2ff' },
];

const COLOR_TOTAL     = '#22d3ee';
const COLOR_CONCLUIDO = '#4ade80';
const COLOR_CANCELADO = '#f97316';

const GR = [
  { value: 'day',      label: 'Dia' },
  { value: 'week',     label: 'Semana' },
  { value: 'month',    label: 'Mês' },
  { value: 'quarter',  label: 'Trimestre' },
  { value: 'semester', label: 'Semestre' },
  { value: 'year',     label: 'Ano' },
];

function pd(v) {
  if (!v) return null;
  if (typeof v === 'object' && typeof v.toDate === 'function') return v.toDate();
  if (typeof v === 'object' && v._seconds != null) return new Date(v._seconds * 1000);
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

function isoW(d) {
  const j4 = new Date(d.getFullYear(), 0, 4);
  const s = new Date(j4);
  s.setDate(j4.getDate() - ((j4.getDay() + 6) % 7));
  return Math.max(1, Math.min(Math.floor((d - s) / 86400000 / 7) + 1, 53));
}

function bk(date, g) {
  const y = date.getFullYear(), m = date.getMonth(), day = date.getDate();
  if (g === 'day')      return y + '-' + String(m + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  if (g === 'week')     return y + '-W' + String(isoW(date)).padStart(2, '0');
  if (g === 'month')    return y + '-' + String(m + 1).padStart(2, '0');
  if (g === 'quarter')  return y + '-Q' + (Math.floor(m / 3) + 1);
  if (g === 'semester') return y + '-S' + (m < 6 ? 1 : 2);
  return String(y);
}

const MO = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

function fl(k, g) {
  if (!k) return k;
  if (g === 'day')   { const p = k.split('-'); return p.length === 3 ? p[2]+'/'+p[1]+'/'+p[0] : k; }
  if (g === 'week')  return k.replace('-W', ' W');
  if (g === 'month') { const p = k.split('-'); return p.length === 2 ? MO[+p[1]-1]+'/'+p[0] : k; }
  return k;
}

function normSt(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function isConcluido(t) { const s = normSt(t.status); return s.includes('concluido') || s.includes('fechad') || s === 'done' || s === 'closed' || s.includes('resolvid'); }
function isCancelado(t) { return normSt(t.status).includes('cancelad'); }

function mkData(tix, g) {
  const b = {};
  for (const t of tix) {
    const d = pd(t.createdAt);
    if (!d) continue;
    const k = bk(d, g);
    if (!b[k]) b[k] = { total: 0, concluidos: 0, cancelados: 0 };
    b[k].total++;
    if (isConcluido(t)) b[k].concluidos++;
    if (isCancelado(t)) b[k].cancelados++;
  }
  return Object.entries(b)
    .sort(([a], [c]) => a.localeCompare(c))
    .map(([k, v]) => ({ key: k, label: fl(k, g), ...v }));
}

const fN = v => Number(v || 0).toLocaleString('pt-BR');

function Tip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: 'rgba(10,10,15,.95)', border: '1px solid rgba(255,255,255,.12)', borderRadius: 8, padding: '8px 14px', fontSize: 13 }}>
      <div style={{ color: 'var(--gray-10)', marginBottom: 6, fontWeight: 600 }}>{label}</div>
      {payload.map(p => (
        <div key={p.dataKey} style={{ color: p.fill, fontWeight: 700, display: 'flex', justifyContent: 'space-between', gap: 16, marginBottom: 2 }}>
          <span>{p.name}</span><span>{fN(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

function SBtn({ label, active, color, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        textAlign: 'left', padding: '6px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 12,
        border: active ? '1px solid ' + color : '1px solid transparent',
        background: active ? color + '22' : 'transparent',
        color: active ? color : 'var(--gray-10)',
        fontWeight: active ? 700 : 400,
        transition: 'all .12s',
      }}
    >
      {label}
    </button>
  );
}

// Map radarEscopos keys → ESCOPOS_META colors (for immediate display before tickets load)
const RADAR_ESCOPO_META = {
  'PROBLEMAS':    { key: 'PROBLEMAS',    label: 'PROBLEMAS',    color: '#ff4d4f' },
  'DEMANDA FAST': { key: 'DEMANDA FAST', label: 'DEMANDA FAST', color: '#ff9f43' },
  'DEMANDA':      { key: 'DEMANDA',      label: 'DEMANDA',      color: '#3b82f6' },
  'INCIDENTE':    { key: 'INCIDENTE',    label: 'INCIDENTE',    color: '#2ecc71' },
  'SOLICITACAO':  { key: 'SOLICITACAO',  label: 'SOLICITACAO',  color: '#00c2ff' },
};

export default function OperacaoTicketsByPeriodChart({
  filteredTickets = [],
  radarEscopos = [],
  ticketsLoading = false,
  onLoadTickets,
  geralDateFrom,
  geralDateTo,
  onDrillDirect,
  onCardClick,
  activeEscopoKeys,   // Set — multi-select
}) {
  const [selectedEscopos, setSelectedEscopos] = useState([]);
  const [groupBy, setGroupBy] = useState('month');
  const [rangeStart, setRangeStart] = useState(geralDateFrom || '2024-01-01');
  const [rangeEnd, setRangeEnd] = useState(geralDateTo || '');
  const [chartOpen, setChartOpen] = useState(false);   // gráfico recolhido por padrão

  React.useEffect(() => { if (geralDateFrom) setRangeStart(geralDateFrom); }, [geralDateFrom]);
  React.useEffect(() => { if (geralDateTo)   setRangeEnd(geralDateTo);     }, [geralDateTo]);

  const toggleEscopo = key =>
    setSelectedEscopos(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);

  // Cards: use radarEscopos for structure (all escopos visible) but compute counts from
  // filteredTickets when loaded — so the numbers reflect the active filters.
  const totals = useMemo(() => {
    const hasRadar = Array.isArray(radarEscopos) && radarEscopos.length > 0;
    const hasTickets = filteredTickets.length > 0;

    // Build per-escopo count from filtered tickets
    const filteredCounts = {};
    for (const t of filteredTickets) {
      const k = String(t.escopo || '').toUpperCase();
      filteredCounts[k] = (filteredCounts[k] || 0) + 1;
    }

    if (hasRadar) {
      return radarEscopos
        .map(e => {
          const key = String(e.key || '').toUpperCase();
          const meta = RADAR_ESCOPO_META[key];
          if (!meta) return null;
          // When tickets are loaded, show filtered count; otherwise show stats total
          const count = hasTickets ? (filteredCounts[key] || 0) : (e.total || 0);
          return { ...meta, count };
        })
        .filter(Boolean)
        .filter(e => e.count > 0);
    }
    // Fallback: count from filteredTickets (may miss escopos when filtered)
    if (filteredTickets.length > 0) {
      const c = {};
      for (const t of filteredTickets) {
        const k = String(t.escopo || '').toUpperCase();
        if (k) c[k] = (c[k] || 0) + 1;
      }
      return ESCOPOS_META.map(e => ({ ...e, count: c[e.key] || 0 })).filter(e => e.count > 0);
    }
    return [];
  }, [filteredTickets, radarEscopos]);

  const chartTickets = useMemo(() => {
    if (!selectedEscopos.length) return [];
    return filteredTickets.filter(t => {
      const k = String(t.escopo || '').toUpperCase();
      if (!selectedEscopos.includes(k)) return false;
      const d = pd(t.createdAt);
      if (!d) return false;
      const iso = d.toISOString().slice(0, 10);
      if (rangeStart && iso < rangeStart) return false;
      if (rangeEnd   && iso > rangeEnd)   return false;
      return true;
    });
  }, [filteredTickets, selectedEscopos, rangeStart, rangeEnd]);

  const chartData = useMemo(() => mkData(chartTickets, groupBy), [chartTickets, groupBy]);
  const selMeta   = ESCOPOS_META.filter(e => selectedEscopos.includes(e.key));
  const ndNoDate  = chartTickets.filter(t => !pd(t.createdAt)).length;

  if (!totals.length) return null;

  const IS = {
    width: '100%', background: 'var(--gray-3)', border: '1px solid var(--gray-6)',
    borderRadius: 6, padding: '4px 8px', fontSize: 12, color: 'var(--gray-12)', outline: 'none',
  };
  const CT = COLOR_TOTAL;
  const CC = COLOR_CONCLUIDO;
  const CX = COLOR_CANCELADO;
  const ctix = chartTickets;
  const cdata = chartData;
  const gr = groupBy;
  const rs = rangeStart;
  const re = rangeEnd;
  const setRs = setRangeStart;
  const setRe = setRangeEnd;

  return (
    <Box mt="4">
      {/* Escopo total cards */}
      <Text
        size="1" weight="bold" color="gray"
        style={{ textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 10 }}
      >
        Totais por Escopo — clique para distribuição temporal
        {selectedEscopos.length > 1 && (
          <span style={{ marginLeft: 8, color: 'var(--gray-8)', fontWeight: 400, textTransform: 'none', letterSpacing: 'normal' }}>
            ({selectedEscopos.length} escopos selecionados)
          </span>
        )}
      </Text>

      <Flex gap="3" wrap="wrap" mb={filteredTickets.length > 0 ? '2' : '4'}>
        {totals.map(e => {
          const sel = selectedEscopos.includes(e.key);
          const isActive = activeEscopoKeys instanceof Set ? activeEscopoKeys.has(e.key) : false;
          const dimmed = activeEscopoKeys instanceof Set && activeEscopoKeys.size > 0 && !isActive;
          return (
            <button
              key={e.key}
              type="button"
              onClick={() => { toggleEscopo(e.key); onCardClick?.(e.key); }}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4,
                padding: '12px 18px', borderRadius: 12, minWidth: 130, outline: 'none', cursor: 'pointer',
                border: isActive ? '2px solid ' + e.color : '1px solid rgba(255,255,255,.08)',
                background: isActive ? e.color + '22' : 'rgba(255,255,255,.02)',
                transition: 'all .15s',
                opacity: dimmed ? 0.35 : 1,
              }}
            >
              <Flex align="center" gap="1">
                <BarChart2 size={13} color={e.color} />
                <Text size="1" style={{ color: e.color, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' }}>{e.label}</Text>
              </Flex>
              <Text size="6" weight="bold" style={{ color: isActive ? e.color : 'var(--gray-12)', lineHeight: 1 }}>{fN(e.count)}</Text>
              {isActive && <Text size="1" color="gray" style={{ marginTop: 2 }}>selecionado</Text>}
            </button>
          );
        })}
      </Flex>

      {/* Issue type subtotals row — shown below cards when tickets are loaded */}
      {filteredTickets.length > 0 && (() => {
        const rows = totals.map(e => {
          const typeCounts = {};
          for (const t of filteredTickets) {
            if (String(t.escopo || '').toUpperCase() !== e.key) continue;
            const type = t.issueType ? String(t.issueType).trim() : 'Sem tipo';
            typeCounts[type] = (typeCounts[type] || 0) + 1;
          }
          const sorted = Object.entries(typeCounts).sort((a, b) => b[1] - a[1]);
          if (sorted.length <= 1) return null;
          return { e, sorted };
        }).filter(Boolean);
        if (rows.length === 0) return null;
        return (
          <Flex gap="4" wrap="wrap" mb="4" style={{ paddingLeft: 2 }}>
            {rows.map(({ e, sorted }) => (
              <Flex key={e.key} align="center" gap="2" wrap="wrap" style={{ minWidth: 0 }}>
                <Text size="1" style={{ color: e.color, fontWeight: 700, letterSpacing: '0.04em', flexShrink: 0, opacity: 0.7 }}>{e.label}</Text>
                {sorted.map(([type, count]) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      if (onDrillDirect) {
                        const hits = filteredTickets.filter(t => String(t.escopo || '').toUpperCase() === e.key && (t.issueType ? String(t.issueType).trim() : 'Sem tipo') === type);
                        onDrillDirect(hits, `${e.label} · ${type}`);
                      }
                    }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 4,
                      background: 'rgba(255,255,255,0.04)', borderRadius: 6,
                      padding: '2px 8px', border: '1px solid rgba(255,255,255,0.08)',
                      cursor: 'pointer', fontSize: 11, fontWeight: 600,
                      whiteSpace: 'nowrap',
                    }}
                    title={`Ver ${type} (${count} tickets)`}
                  >
                    <span style={{ color: e.color }}>{count}</span>
                    <span style={{ color: 'rgba(255,255,255,0.45)', fontWeight: 400 }}>{type}</span>
                  </button>
                ))}
              </Flex>
            ))}
          </Flex>
        );
      })()}

      {/* Chart panel — toggle header always visible when any escopo is selected */}
      {selectedEscopos.length > 0 && (
        <Box style={{ border: '1px solid rgba(255,255,255,.15)', borderRadius: 16, background: 'rgba(255,255,255,.02)', overflow: 'hidden' }}>
          {/* Header — clique para expandir/recolher */}
          <Flex
            align="center" justify="between" wrap="wrap" gap="3"
            style={{ padding: '12px 18px', borderBottom: chartOpen ? '1px solid rgba(255,255,255,.06)' : 'none', background: 'rgba(255,255,255,.03)', cursor: 'pointer' }}
            onClick={() => setChartOpen(o => !o)}
          >
            <Flex align="center" gap="2" wrap="wrap">
              <BarChart2 size={14} color="var(--gray-9)" />
              {selMeta.map(sm => (
                <Flex key={sm.key} align="center" gap="1">
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: sm.color }} />
                  <Text size="2" weight="bold" style={{ color: sm.color }}>{sm.label}</Text>
                </Flex>
              ))}
              <Text size="2" color="gray">
                {'— ' + fN(chartTickets.length) + ' ticket(s) · por Data de Criação' + (ndNoDate > 0 ? ' · ' + ndNoDate + ' sem data' : '')}
              </Text>
            </Flex>
            <Flex align="center" gap="2">
              <Text size="1" color="gray">{chartOpen ? '▲ Recolher' : '▼ Expandir gráfico'}</Text>
              <button type="button" onClick={e => { e.stopPropagation(); setSelectedEscopos([]); setChartOpen(false); }} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: 'var(--gray-9)' }}>
                <X size={16} />
              </button>
            </Flex>
          </Flex>

          {/* Chart body — only shown when expanded */}
          {/* If tickets haven't loaded, show a load prompt instead of the chart */}
          {chartOpen && filteredTickets.length === 0 && selectedEscopos.length > 0 && (
            <Flex direction="column" align="center" justify="center" gap="3" style={{ padding: '32px 20px', borderBottom: '1px solid rgba(255,255,255,.06)' }}>
              <Text size="2" color="gray">Os dados detalhados ainda não foram carregados para o gráfico temporal.</Text>
              {onLoadTickets && (
                <button type="button" onClick={onLoadTickets} disabled={ticketsLoading}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 18px', borderRadius: 10, border: '1px solid rgba(99,102,241,0.5)', background: 'rgba(99,102,241,0.12)', color: '#a5b4fc', fontSize: 13, fontWeight: 600, cursor: ticketsLoading ? 'default' : 'pointer', opacity: ticketsLoading ? 0.6 : 1 }}>
                  {ticketsLoading ? '⏳ Carregando…' : '⚡ Carregar dados para o gráfico'}
                </button>
              )}
            </Flex>
          )}

          {/* Body */}
          {chartOpen && <div style={{ display: 'flex', minHeight: filteredTickets.length === 0 ? 0 : 360 }}>
            {/* Left sidebar */}
            <div style={{ width: 180, flexShrink: 0, padding: '16px 12px', borderRight: '1px solid rgba(255,255,255,.06)', display: 'flex', flexDirection: 'column', gap: 20, overflowY: 'auto' }}>
              <div>
                <Text size="1" weight="bold" color="gray" style={{ textTransform: 'uppercase', letterSpacing: '0.07em', display: 'block', marginBottom: 8 }}>Agrupamento</Text>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {GR.map(g => (
                    <SBtn key={g.value} label={g.label} active={groupBy === g.value} color={COLOR_TOTAL} onClick={() => setGroupBy(g.value)} />
                  ))}
                </div>
              </div>

              <div>
                <Text size="1" weight="bold" color="gray" style={{ textTransform: 'uppercase', letterSpacing: '0.07em', display: 'block', marginBottom: 8 }}>
                  {'Per\u00edodo'}
                </Text>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div>
                    <Text size="1" color="gray" style={{ display: 'block', marginBottom: 3 }}>De</Text>
                    <input type="date" value={rs} onChange={e => setRs(e.target.value)} style={IS} />
                  </div>
                  <div>
                    <Text size="1" color="gray" style={{ display: 'block', marginBottom: 3 }}>{'At\u00e9'}</Text>
                    <input type="date" value={re} onChange={e => setRe(e.target.value)} style={IS} />
                  </div>
                  {(rs || re) && (
                    <button type="button" onClick={() => { setRs(''); setRe(''); }}
                      style={{ fontSize: 11, padding: '3px 8px', background: 'none', border: '1px solid rgba(255,255,255,.12)', borderRadius: 6, cursor: 'pointer', color: 'var(--gray-9)', textAlign: 'center' }}>
                      {'\u00d7 Limpar per\u00edodo'}
                    </button>
                  )}
                </div>
              </div>

              <div>
                <Text size="1" weight="bold" color="gray" style={{ textTransform: 'uppercase', letterSpacing: '0.07em', display: 'block', marginBottom: 8 }}>Legenda</Text>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <Flex align="center" gap="2"><div style={{ width: 10, height: 10, borderRadius: 2, background: CT, flexShrink: 0 }} /><Text size="1" color="gray">Total</Text></Flex>
                  <Flex align="center" gap="2"><div style={{ width: 10, height: 10, borderRadius: 2, background: CC, flexShrink: 0 }} /><Text size="1" color="gray">{'Conclu\u00eddos'}</Text></Flex>
                  <Flex align="center" gap="2"><div style={{ width: 10, height: 10, borderRadius: 2, background: CX, flexShrink: 0 }} /><Text size="1" color="gray">Cancelados</Text></Flex>
                </div>
              </div>
            </div>

            {/* Chart area */}
            <div style={{ flex: 1, padding: '20px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              {cdata.length === 0 ? (
                <Flex direction="column" align="center" justify="center" style={{ height: 280, gap: 8 }}>
                  <BarChart2 size={36} color="var(--gray-6)" />
                  <Text size="2" color="gray">Nenhum ticket com Data de Cria{'c\u0327'}{'a\u0303'}o preenchida.</Text>
                </Flex>
              ) : (
                <>
                  <Text size="1" color="gray" mb="2" style={{ display: 'block' }}>
                    {cdata.length} {'per\u00edodo(s)'} {'\u00b7'} {fN(cdata.reduce((s, d) => s + d.total, 0))} tickets com data
                  </Text>
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={cdata} margin={{ top: 8, right: 16, left: 0, bottom: cdata.length > 12 ? 40 : 16 }} barCategoryGap="20%">
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.06)" />
                      <XAxis dataKey="label" tick={{ fill: 'var(--gray-9)', fontSize: 11 }} angle={cdata.length > 8 ? -35 : 0} textAnchor={cdata.length > 8 ? 'end' : 'middle'} interval={0} />
                      <YAxis tick={{ fill: 'var(--gray-9)', fontSize: 11 }} allowDecimals={false} />
                      <RTooltip content={<Tip />} />
                      <Bar dataKey="total" name="Total" fill={CT} radius={[4, 4, 0, 0]} maxBarSize={36}
                        onClick={(d) => { if (onDrillDirect && d?.key) { const hits = ctix.filter(t => { const dd = pd(t.createdAt); if (!dd) return false; return bk(dd, gr) === d.key; }); onDrillDirect(hits, 'Criados em ' + d.label); } }}>
                        <LabelList dataKey="total" position="top" fill={CT} fontSize={10} fontWeight={600} formatter={v => v > 0 ? fN(v) : ''} />
                      </Bar>
                      <Bar dataKey="concluidos" name={'Conclu\u00eddos'} fill={CC} radius={[4, 4, 0, 0]} maxBarSize={36}>
                        <LabelList dataKey="concluidos" position="top" fill={CC} fontSize={10} fontWeight={600} formatter={v => v > 0 ? fN(v) : ''} />
                      </Bar>
                      <Bar dataKey="cancelados" name="Cancelados" fill={CX} radius={[4, 4, 0, 0]} maxBarSize={36}>
                        <LabelList dataKey="cancelados" position="top" fill={CX} fontSize={10} fontWeight={600} formatter={v => v > 0 ? fN(v) : ''} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </>
              )}
            </div>
          </div>}
        </Box>
      )}
    </Box>
  );
}
