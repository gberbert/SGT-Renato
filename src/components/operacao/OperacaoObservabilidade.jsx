import React, { useCallback, useMemo, useState } from 'react';
import { Box, Flex, Text } from '@radix-ui/themes';
import { Activity, ChevronDown, ChevronUp, Info } from 'lucide-react';
import { computeObservabilidadeIndicators } from '../../utils/observabilidadeRules';
import { ComposedChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, ResponsiveContainer, ReferenceLine, LabelList, Area } from 'recharts';

function pd(v) {
  if (!v) return null;
  if (typeof v === 'object' && typeof v.toDate === 'function') return v.toDate();
  if (typeof v === 'object' && v._seconds != null) return new Date(v._seconds * 1000);
  const d = new Date(v); return isNaN(d) ? null : d;
}
function isoStr(d) { return d.toISOString().slice(0, 10); }
function normSt(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function isConcluido(t) {
  const s = normSt(t.status);
  return s.includes('concluido') || s.includes('fechad') || s === 'done' || s === 'closed' || s.includes('resolvid') || s.includes('aprovad');
}
const fN = v => Number(v || 0).toLocaleString('pt-BR');
const fD = v => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const EC = { 'PROBLEMAS': '#ff4d4f', 'DEMANDA FAST': '#ff9f43', 'DEMANDA': '#3b82f6', 'INCIDENTE': '#2ecc71', 'SOLICITACAO': '#00c2ff' };
const MN = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

function mkBucketKey(date, groupBy) {
  const y = date.getFullYear(); const m = date.getMonth();
  if (groupBy === 'week') {
    // ISO week approximation
    const d7 = new Date(date); d7.setDate(date.getDate() - date.getDay() + 1);
    return `${d7.getFullYear()}-${String(d7.getMonth()+1).padStart(2,'0')}-${String(d7.getDate()).padStart(2,'0')}`;
  }
  if (groupBy === 'month') return `${y}-${String(m+1).padStart(2,'0')}`;
  if (groupBy === 'quarter') return `${y}-Q${Math.floor(m/3)+1}`;
  return `${y}-${String(m+1).padStart(2,'0')}`; // default month
}
function labelBucket(key, groupBy) {
  if (groupBy === 'week') { const p=key.split('-'); return p[2]+'/'+p[1]; }
  if (groupBy === 'quarter') { const p=key.split('-'); return p[1]+' '+p[0].slice(2); }
  const p = key.split('-');
  if (p.length >= 2) return MN[+p[1]-1]+'/'+p[0].slice(2);
  return key;
}

function ChartTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background:'rgba(10,10,15,.95)',border:'1px solid rgba(255,255,255,.12)',borderRadius:8,padding:'8px 12px',fontSize:12 }}>
      <div style={{ color:'var(--gray-10)',marginBottom:4,fontWeight:600 }}>{label}</div>
      {payload.map(p => (
        <div key={p.dataKey} style={{ color:p.fill,fontWeight:700,display:'flex',justifyContent:'space-between',gap:14,marginBottom:1 }}>
          <span>{p.name}</span><span>{fN(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

function SButton({ label, active, color, onClick }) {
  return (
    <button type="button" onClick={onClick} style={{ textAlign:'left',padding:'5px 10px',borderRadius:7,cursor:'pointer',fontSize:12,border:active?'1px solid '+color:'1px solid transparent',background:active?color+'22':'transparent',color:active?color:'rgba(255,255,255,0.55)',fontWeight:active?700:400,transition:'all .12s',width:'100%' }}>{label}</button>
  );
}

export default function OperacaoObservabilidade({ tickets = [], allTickets = null, onDrillTickets, systems = [], squads = [], workflowStatuses = [] }) {
  const [healthExpanded, setHealthExpanded] = useState(true);
  const [squadExpanded, setSquadExpanded] = useState(true);
  const [timelineExpanded, setTimelineExpanded] = useState(true);
  const [groupBy, setGroupBy] = useState('month');
  const [histMonths, setHistMonths] = useState(3);
  const projMonths = 3; // always project 3 months forward
  const [timelineGran, setTimelineGran] = useState('month'); // 'day' | 'month' | 'year'

  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => isoStr(today), [today]);
  const w30 = useMemo(() => { const d = new Date(today); d.setDate(d.getDate() - 30); return isoStr(d); }, [today]);
  // window for rates (always 30d)
  const WINDOW = 30;

  // ── Concluded/Cancelled status sets from workflowStatuses ────────────────
  const concluidoNomes = useMemo(() => {
    if (!workflowStatuses.length) return null; // null = use isConcluido fallback
    const s = new Set(workflowStatuses.filter(ws => (ws.nivel || '').toUpperCase() === 'CONCLUIDO').map(ws => ws.nome));
    return s.size > 0 ? s : null; // null triggers text-matching fallback
  }, [workflowStatuses]);

  const canceladoNomes = useMemo(() => {
    if (!workflowStatuses.length) {
      return new Set(['Cancelada', 'Cancelado', 'Canceled', 'Congelada', 'Reprovado']);
    }
    return new Set(workflowStatuses.filter(ws => (ws.nivel || '').toUpperCase() === 'CANCELADO' || (ws.nivel || '').toUpperCase() === 'CANCELADA').map(ws => ws.nome));
  }, [workflowStatuses]);

  const isConcluidoTicket = useCallback((t) => {
    if (concluidoNomes) return concluidoNomes.has(String(t.status || '').trim());
    // text-matching fallback: match concluída/concluído/fechada/resolvido/etc
    const s = normSt(t.status);
    return s.startsWith('conclu') || s.includes('fechad') || s === 'done' || s === 'closed' || s.includes('resolvid') || s.includes('aprovad');
  }, [concluidoNomes]);

  const isCanceladoTicket = useCallback((t) => {
    const s = normSt(t.status);
    if (canceladoNomes.size > 0) return canceladoNomes.has(t.status || '');
    return s.includes('cancelad') || s.includes('congelad') || s === 'canceled' || s.includes('reprovad');
  }, [canceladoNomes]);

  // ── Global rates from last 30d ─────────────────────────────────────────
  const globalProj = useMemo(() => {
    const totalOpen = tickets.filter(t => !isConcluidoTicket(t)).length;
    const c30 = tickets.filter(t => { const d = pd(t.createdAt); return d && isoStr(d) >= w30 && isoStr(d) <= todayStr; }).length;
    const co30 = tickets.filter(t => { const d = [t.dataConclusao, t.dataFimDesenvolvimento, t.resolvedAt, t.updatedAt].map(pd).find(x => x); return d && isoStr(d) >= w30 && isoStr(d) <= todayStr && isConcluidoTicket(t); }).length;
    const avgIn = c30 / WINDOW; const avgOut = co30 / WINDOW;
    return { totalOpen, c30, co30, avgIn, avgOut, net: avgIn - avgOut };
  }, [tickets, w30, todayStr, isConcluidoTicket]);
  // ── Build chart data: cohort approach (bucket by createdAt) ──────────────
  const chartData = useMemo(() => {
    // Past buckets from histMonths ago to today
    const pastStart = new Date(today);
    pastStart.setMonth(pastStart.getMonth() - histMonths);
    const pastStartStr = isoStr(pastStart);

    // Use allTickets (no status filter) for cohort concluded/cancelled counts
    // Use tickets (active/backlog) for the criados bar count
    // This ensures "criados" matches GERAL total while concluídos/cancelados come from full dataset
    const cohortSource = allTickets && allTickets.length > 0 ? allTickets : tickets;

    // Build lookup maps: issueKey → ticket from cohortSource (for concluded/cancelled checks)
    const cohortMap = new Map();
    for (const t of cohortSource) {
      if (t.issueKey) cohortMap.set(t.issueKey, t);
    }

    // Build real buckets: bucket = createdAt period from ACTIVE tickets (matches GERAL)
    const buckets = new Map();
    for (const t of tickets) {
      const dc = pd(t.createdAt);
      if (!dc || isoStr(dc) < pastStartStr || isoStr(dc) > todayStr) continue;
      const k = mkBucketKey(dc, groupBy);
      if (!buckets.has(k)) buckets.set(k, { criados: 0, concluidos: 0, cancelados: 0, projected: false });
      const b = buckets.get(k);
      b.criados++;
      // Check in cohortSource whether this ticket is concluded/cancelled
      const fullT = cohortMap.get(t.issueKey) || t;
      if (isConcluidoTicket(fullT)) b.concluidos++;
      else if (isCanceladoTicket(fullT)) b.cancelados++;
    }

    // Days per bucket for projections
    const daysPerBucket = groupBy === 'week' ? 7 : groupBy === 'quarter' ? 90 : 30;

    // Future projected buckets (only total criados projected)
    const futureData = [];
    const projEnd = new Date(today);
    projEnd.setMonth(projEnd.getMonth() + projMonths);
    let cursor = new Date(today);
    cursor.setDate(cursor.getDate() + 1);
    const addedKeys = new Set();
    while (cursor <= projEnd) {
      const k = mkBucketKey(cursor, groupBy);
      if (!addedKeys.has(k)) {
        addedKeys.add(k);
        futureData.push({
          key: k,
          label: labelBucket(k, groupBy),
          criados: Math.round(globalProj.avgIn * daysPerBucket),
          concluidos: Math.round(globalProj.avgOut * daysPerBucket),
          cancelados: 0,
          projected: true,
        });
      }
      cursor.setDate(cursor.getDate() + (groupBy === 'week' ? 7 : groupBy === 'quarter' ? 90 : 30));
    }

    // ── Pre-bucket: sum all tickets created before history window ──────────
    const preBucket = { key: '__pre__', label: 'Anteriores', criados: 0, concluidos: 0, cancelados: 0, projected: false, isPre: true };
    for (const t of tickets) {
      const dc = pd(t.createdAt);
      if (!dc || isoStr(dc) >= pastStartStr) continue;
      preBucket.criados++;
      const fullT = cohortMap.get(t.issueKey) || t;
      if (isConcluidoTicket(fullT)) preBucket.concluidos++;
      else if (isCanceladoTicket(fullT)) preBucket.cancelados++;
    }

    // Combine: sort real data, then future (skip future buckets already in real data)
    const realSorted = [...buckets.entries()]
      .sort(([a],[b]) => a.localeCompare(b))
      .map(([k, v]) => ({ key: k, label: labelBucket(k, groupBy), criados: v.criados, concluidos: v.concluidos, cancelados: v.cancelados, projected: false }));
    // Add pre-bucket at the start if it has data
    if (preBucket.criados > 0) realSorted.unshift(preBucket);
    // De-duplicate: remove future buckets that already exist in realSorted
    const realKeys = new Set(realSorted.map(r => r.key));
    const uniqueFutureData = futureData.filter(f => !realKeys.has(f.key));
    const combined = [...realSorted, ...uniqueFutureData];
    // Compute 3-period moving average for trend lines
    const W = 3;
    const withTrends = combined.map((d, i) => {
      const slice = combined.slice(Math.max(0, i - W + 1), i + 1);
      const avgC = slice.reduce((s, x) => s + x.criados, 0) / slice.length;
      const avgR = slice.reduce((s, x) => s + x.concluidos, 0) / slice.length;
      return { ...d, trendCriados: Math.round(avgC), trendConcluidos: Math.round(avgR) };
    });
    // Forward cumulative backlog
    // ── Running backlog: forward cumulative (Anteriores → história → projeção) ──
    // backlog[i] = backlog[i-1] + criados[i] - concluidos[i] - cancelados[i]
    // This gives: Anteriores=sum_antes, Set=Ant+criadosSet-concSet, ... Dez=totalOpen ✓
    let runFwd = 0;
    // Map key → backlog value forward
    const fwdMap = new Map();
    // Process in order: pre-bucket first, then hist, then proj
    const orderedAll = withTrends; // already in order: pre + hist + proj
    for (const d of orderedAll) {
      runFwd += (d.criados - d.concluidos - d.cancelados);
      runFwd = Math.max(0, runFwd);
      fwdMap.set(d.key, runFwd);
    }
    const withBacklog = withTrends.map(d => ({ ...d, backlog: fwdMap.get(d.key) ?? 0 }));
    // Add backlog trend line (3-period moving avg of backlog)
    return withBacklog.map((d, i) => {
      const slice = withBacklog.slice(Math.max(0, i - W + 1), i + 1);
      const avgBL = slice.reduce((s, x) => s + x.backlog, 0) / slice.length;
      return { ...d, trendBacklog: Math.round(avgBL) };
    });
  }, [tickets, allTickets, today, todayStr, histMonths, projMonths, groupBy, globalProj, isConcluidoTicket, isCanceladoTicket]);

  const todayBucketKey = mkBucketKey(today, groupBy);

  // ── Timeline: all backlog tickets by createdAt granularity ───────────────
  const timelineData = useMemo(() => {
    const counts = new Map();
    const concludedCounts = new Map();
    // Build lookup for concluded status
    const cohortSrc = allTickets && allTickets.length > 0 ? allTickets : tickets;
    const cohortM2 = new Map();
    for (const t of cohortSrc) { if (t.issueKey) cohortM2.set(t.issueKey, t); }

    const getKey = (dc) => {
      if (timelineGran === 'day') return isoStr(dc);
      if (timelineGran === 'month') return `${dc.getFullYear()}-${String(dc.getMonth()+1).padStart(2,'0')}`;
      return String(dc.getFullYear());
    };
    const getLabel = (key) => {
      if (timelineGran === 'month') { const [y,m]=key.split('-'); return `${MN[+m-1]}/${y.slice(2)}`; }
      if (timelineGran === 'day') { const [,m,d]=key.split('-'); return `${d}/${m}`; }
      return key;
    };
    // Count from active tickets (criados bar)
    for (const t of tickets) {
      const dc = pd(t.createdAt);
      if (!dc) continue;
      const key = getKey(dc);
      counts.set(key, (counts.get(key) || 0) + 1);
      // Check if this ticket is concluded/cancelled in cohort
      const fullT = cohortM2.get(t.issueKey) || t;
      if (isConcluidoTicket(fullT) || isCanceladoTicket(fullT)) {
        concludedCounts.set(key, (concludedCounts.get(key) || 0) + 1);
      }
    }
    const sorted = [...counts.entries()].sort(([a],[b]) => a.localeCompare(b));
    const limited = timelineGran === 'day' ? sorted.slice(-180) : sorted;
    return limited.map(([key, count]) => ({
      key, label: getLabel(key), count,
      concluded: concludedCounts.get(key) || 0,
    }));
  }, [tickets, allTickets, timelineGran, isConcluidoTicket, isCanceladoTicket]);

  // ── Per-escopo stats ──────────────────────────────────────────────────────
  const escopoStats = useMemo(() => ['PROBLEMAS', 'DEMANDA FAST', 'DEMANDA', 'INCIDENTE', 'SOLICITACAO'].map(esc => {
    const all = tickets.filter(t => (t.escopo || '').toUpperCase() === esc);
    const c30 = all.filter(t => { const d = pd(t.createdAt); return d && isoStr(d) >= w30 && isoStr(d) <= todayStr; });
    const co30 = all.filter(t => { const d = [t.dataConclusao, t.dataFimDesenvolvimento, t.resolvedAt, t.updatedAt].map(pd).find(x => x); return d && isoStr(d) >= w30 && isoStr(d) <= todayStr && isConcluidoTicket(t); });
    const avgIn = c30.length / WINDOW; const avgOut = co30.length / WINDOW; const net = avgIn - avgOut;
    const open = all.filter(t => !isConcluidoTicket(t)).length;
    return { esc, color: EC[esc] || '#888', total: all.length, open, c30: c30.length, co30: co30.length, avgIn, avgOut, net, daysToBalance: net < 0 && open > 0 ? Math.round(open / Math.abs(net)) : null };
  }).filter(e => e.total > 0), [tickets, w30, todayStr]);

  // ── Per-squad stats ───────────────────────────────────────────────────────
  const squadStats = useMemo(() => {
    const getSquad = t => {
      if (t.squadPrincipal) return t.squadPrincipal;
      if (t.sistemasImpactados && systems.length && squads.length) {
        for (const name of String(t.sistemasImpactados).split(',').map(s => s.trim())) {
          const sys = systems.find(s => (s.name || '').trim().toLowerCase() === name.toLowerCase());
          if (sys?.squadId) { const sq = squads.find(s => s.id === sys.squadId); if (sq) return sq.name || sq.nome; }
        }
      }
      return null;
    };
    const map = {};
    for (const t of tickets) {
      const sq = getSquad(t) || '(sem squad)';
      if (!map[sq]) map[sq] = { c30: 0, co30: 0, open: 0 };
      const d = pd(t.createdAt);
      if (d && isoStr(d) >= w30 && isoStr(d) <= todayStr) map[sq].c30++;
      const dC = [t.dataConclusao, t.dataFimDesenvolvimento, t.resolvedAt, t.updatedAt].map(pd).find(x => x);
      if (dC && isoStr(dC) >= w30 && isoStr(dC) <= todayStr && isConcluidoTicket(t)) map[sq].co30++;
      if (!isConcluidoTicket(t)) map[sq].open++;
    }
    return Object.entries(map).filter(([sq]) => sq !== '(sem squad)').map(([sq, v]) => ({
      sq, avgIn: v.c30 / WINDOW, avgOut: v.co30 / WINDOW, net: (v.c30 - v.co30) / WINDOW, open: v.open, c30: v.c30, co30: v.co30,
    })).sort((a, b) => b.open - a.open).slice(0, 12);
  }, [tickets, systems, squads, w30, todayStr]);

  const indicators = useMemo(() => computeObservabilidadeIndicators(tickets), [tickets]);

  if (!tickets.length) return <Box p="4"><Text size="2" color="gray">Nenhum ticket carregado. Aguardando dados…</Text></Box>;

  const { totalOpen, c30: gC30, co30: gCo30, avgIn: gIn, avgOut: gOut, net: gNet } = globalProj;
  const isImproving = gNet < 0;
  const tc = isImproving ? '#4ade80' : '#f87171';
  const tbg = isImproving ? 'rgba(74,222,128,0.07)' : 'rgba(248,113,113,0.07)';
  const tbd = isImproving ? 'rgba(74,222,128,0.25)' : 'rgba(248,113,113,0.25)';
  const maxBar = Math.max(...escopoStats.map(e => Math.max(e.avgIn, e.avgOut)), 0.01);
  const maxSqBar = Math.max(...squadStats.map(s => Math.max(s.avgIn, s.avgOut)), 0.01);
  const totalBuckets = chartData.length;

  return (
    <Box>
      <Flex align="center" gap="2" mb="3">
        <Activity size={16} color="#22d3ee" />
        <Box>
          <Text size="3" weight="bold" style={{ display: 'block' }}>Observabilidade Operacional</Text>
          <Text size="1" color="gray">Pipeline filtrado · Cadência 30d · Linha do tempo configurável</Text>
        </Box>
      </Flex>

      {/* ── KPI Cards ── */}
      <Box mb="4" style={{ background: tbg, border: `1px solid ${tbd}`, borderRadius: 12, padding: '14px 16px' }}>
        {(() => {
          const histBuckets = chartData.filter(d => !d.projected);
          const projBuckets = chartData.filter(d => d.projected);
          const histTotalCriados = histBuckets.reduce((s, d) => s + d.criados, 0);
          const histTotalConcluidos = histBuckets.reduce((s, d) => s + d.concluidos, 0);
          const projTotalCriados = projBuckets.reduce((s, d) => s + d.criados, 0);
          const projTotalConcluidos = projBuckets.reduce((s, d) => s + d.concluidos, 0);
          const projNetChange = projTotalCriados - projTotalConcluidos;
          const projBacklog = totalOpen + projNetChange;
          const histDays = histMonths * 30;
          return (
            <Flex gap="3" mb="3" wrap="wrap" align="stretch">
              {/* LEFT: Histórico — 2 mini-cards side by side */}
              <Box style={{ flex: '1 1 240px', background: 'rgba(249,115,22,0.07)', border: '1px solid rgba(249,115,22,0.2)', borderRadius: 10, padding: '8px 12px' }}>
                <Text size="1" weight="bold" style={{ color: '#f97316', display: 'block', marginBottom: 6, letterSpacing: '0.07em', fontSize: 9, textTransform: 'uppercase' }}>Histórico {histMonths}m</Text>
                <Flex gap="2">
                  <Box style={{ flex: 1, background: 'rgba(34,211,238,0.07)', borderRadius: 7, padding: '6px 8px' }}>
                    <Text size="3" weight="bold" style={{ color: '#22d3ee', display: 'block', lineHeight: 1 }}>{fN(histTotalCriados)}</Text>
                    <Text size="1" color="gray" style={{ fontSize: 10 }}>criados · {fD(histTotalCriados / histDays)}/dia</Text>
                  </Box>
                  <Box style={{ flex: 1, background: 'rgba(74,222,128,0.07)', borderRadius: 7, padding: '6px 8px' }}>
                    <Text size="3" weight="bold" style={{ color: '#4ade80', display: 'block', lineHeight: 1 }}>{fN(histTotalConcluidos)}</Text>
                    <Text size="1" color="gray" style={{ fontSize: 10 }}>concluídos · {fD(histTotalConcluidos / histDays)}/dia</Text>
                  </Box>
                </Flex>
              </Box>
              {/* CENTER: Hoje */}
              <Box style={{ flex: '0 0 auto', background: tbg, border: `1px solid ${tbd}`, borderRadius: 10, padding: '8px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minWidth: 110 }}>
                <Text size="1" weight="bold" style={{ color: tc, display: 'block', marginBottom: 2, letterSpacing: '0.07em', fontSize: 9, textTransform: 'uppercase' }}>Backlog Hoje</Text>
                <Text size="6" weight="bold" style={{ color: tc, lineHeight: 1, display: 'block' }}>{fN(totalOpen)}</Text>
                <Text size="1" color="gray" style={{ marginTop: 2, fontSize: 10 }}>{(gNet >= 0 ? '+' : '') + fD(gNet)}/dia</Text>
              </Box>
              {/* RIGHT: Projeção 3m — 3 mini-cards */}
              <Box style={{ flex: '1 1 280px', background: 'rgba(129,140,248,0.07)', border: '1px solid rgba(129,140,248,0.2)', borderRadius: 10, padding: '8px 12px' }}>
                <Text size="1" weight="bold" style={{ color: '#818cf8', display: 'block', marginBottom: 6, letterSpacing: '0.07em', fontSize: 9, textTransform: 'uppercase' }}>Projeção 3m</Text>
                <Flex gap="2">
                  <Box style={{ flex: 1, background: 'rgba(168,85,247,0.07)', borderRadius: 7, padding: '6px 8px' }}>
                    <Text size="3" weight="bold" style={{ color: '#a855f7', display: 'block', lineHeight: 1 }}>{fN(projTotalCriados)}</Text>
                    <Text size="1" color="gray" style={{ fontSize: 10 }}>novos esperados</Text>
                  </Box>
                  <Box style={{ flex: 1, background: 'rgba(192,132,252,0.07)', borderRadius: 7, padding: '6px 8px' }}>
                    <Text size="3" weight="bold" style={{ color: '#c084fc', display: 'block', lineHeight: 1 }}>{fN(projTotalConcluidos)}</Text>
                    <Text size="1" color="gray" style={{ fontSize: 10 }}>conclusões previstas</Text>
                  </Box>
                  <Box style={{ flex: 1, background: projNetChange > 0 ? 'rgba(248,113,113,0.07)' : 'rgba(74,222,128,0.07)', borderRadius: 7, padding: '6px 8px' }}>
                    <Text size="3" weight="bold" style={{ color: projNetChange > 0 ? '#f87171' : '#4ade80', display: 'block', lineHeight: 1 }}>{fN(projBacklog)}</Text>
                    <Text size="1" color="gray" style={{ fontSize: 10 }}>backlog previsto</Text>
                  </Box>
                </Flex>
              </Box>
            </Flex>
          );
        })()}

        {/* Chart with sidebar - same layout as reference */}
        <Box style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, background: 'rgba(8,8,14,0.95)', overflow: 'hidden' }}>
          <Flex>
            {/* Left sidebar */}
            <Box style={{ width: 160, flexShrink: 0, padding: '12px 10px', borderRight: '1px solid rgba(255,255,255,0.06)', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <Text size="1" weight="bold" color="gray" style={{ textTransform: 'uppercase', letterSpacing: '0.07em', display: 'block', marginBottom: 6 }}>Agrupamento</Text>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {[{ v:'week',l:'Semana'},{v:'month',l:'Mês'},{v:'quarter',l:'Trimestre'}].map(g => (
                    <SButton key={g.v} label={g.l} active={groupBy===g.v} color="#22d3ee" onClick={() => setGroupBy(g.v)} />
                  ))}
                </div>
              </div>
              <div>
                <Text size="1" weight="bold" color="gray" style={{ textTransform: 'uppercase', letterSpacing: '0.07em', display: 'block', marginBottom: 6 }}>Histórico</Text>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {[{v:1,l:'1 mês'},{v:3,l:'3 meses'},{v:6,l:'6 meses'},{v:12,l:'12 meses'}].map(h => (
                    <SButton key={h.v} label={h.l} active={histMonths===h.v} color="#22d3ee" onClick={() => setHistMonths(h.v)} />
                  ))}
                </div>
              </div>
              <div>
                <Text size="1" weight="bold" color="gray" style={{ textTransform: 'uppercase', letterSpacing: '0.07em', display: 'block', marginBottom: 6 }}>Legenda</Text>
                <Flex align="center" gap="2" mb="1"><div style={{ width: 10, height: 10, borderRadius: 2, background: '#22d3ee', flexShrink: 0 }} /><Text size="1" color="gray">Criados</Text></Flex>
                <Flex align="center" gap="2" mb="1"><div style={{ width: 10, height: 10, borderRadius: 2, background: '#4ade80', flexShrink: 0 }} /><Text size="1" color="gray">Concluídos</Text></Flex>
                <Flex align="center" gap="2" mb="1"><div style={{ width: 10, height: 10, borderRadius: 2, background: '#f97316', flexShrink: 0 }} /><Text size="1" color="gray">Cancelados</Text></Flex>
                <Flex align="center" gap="2" mb="1"><div style={{ width: 10, height: 10, borderRadius: 2, background: 'rgba(234,179,8,0.45)', border: '1px solid #eab308', flexShrink: 0 }} /><Text size="1" color="gray">Backlog</Text></Flex>
                <Flex align="center" gap="2"><div style={{ width: 20, height: 2, background: 'rgba(255,255,255,0.4)', flexShrink: 0, borderTop: '1.5px dashed rgba(255,255,255,0.4)' }} /><Text size="1" color="gray">Hoje</Text></Flex>
              </div>
            </Box>

            {/* Chart area */}
            <Box style={{ flex: 1, padding: '12px 8px', minWidth: 0 }}>
              <Text size="1" color="gray" style={{ display: 'block', marginBottom: 6 }}>
                {totalBuckets} período(s) · {fN(tickets.length)} tickets em backlog
              </Text>
              {chartData.length === 0 ? (
                <Flex align="center" justify="center" style={{ height: 200 }}>
                  <Text size="2" color="gray">Sem dados no período</Text>
                </Flex>
              ) : (
                <ResponsiveContainer width="100%" height={360}>
                  <ComposedChart data={chartData} margin={{ top: 20, right: 12, left: 0, bottom: totalBuckets > 10 ? 36 : 20 }} barCategoryGap="20%">
                    <defs>
                      <linearGradient id="gradTrendC" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#22d3ee" stopOpacity={0.03} />
                      </linearGradient>
                      <linearGradient id="gradTrendR" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4ade80" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#4ade80" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                    <XAxis dataKey="label" tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }}
                      angle={totalBuckets > 8 ? -35 : 0} textAnchor={totalBuckets > 8 ? 'end' : 'middle'} interval={0} />
                    <YAxis yAxisId="left" tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }} allowDecimals={false} />
                    <RTooltip content={<ChartTip />} />
                    <ReferenceLine yAxisId="left"
                      x={labelBucket(todayBucketKey, groupBy)}
                      stroke="#00f7ff" strokeWidth={2}
                      label={{ value: 'HOJE', position: 'insideTopRight', fontSize: 10, fill: '#00f7ff', fontWeight: 700 }}
                    />
                    {/* Horizontal reference at current backlog level */}
                    <ReferenceLine yAxisId="left" y={totalOpen} stroke="#eab308" strokeWidth={1.5} strokeDasharray="6 3"
                      label={{ value: `BL ${fN(totalOpen)}`, position: 'insideTopLeft', fontSize: 9, fill: '#eab308', fontWeight: 700 }} />
                    {/* Backlog trend line (3-period moving avg of accumulated backlog) */}
                    <Area yAxisId="left" type="monotone" dataKey="trendBacklog" name="Tendência Backlog"
                      stroke="#eab308" strokeWidth={2} strokeDasharray="4 2" fill="rgba(234,179,8,0.08)"
                      dot={false} activeDot={false} legendType="none" />
                    <Bar yAxisId="left" dataKey="criados" name="Criados" radius={[3,3,0,0]} maxBarSize={28}
                      shape={(props) => {
                        const { x, y, width, height } = props;
                        const isProj = props.projected;
                        return <rect x={x} y={y} width={width} height={height} rx={3} ry={3} fill={isProj ? '#a855f7' : '#22d3ee'} opacity={isProj ? 0.5 : 0.85} />;
                      }}>
                      <LabelList dataKey="criados"
                        content={(lProps) => { const { x, y, width, value, index } = lProps; if (!value) return null; const isProj = chartData[index]?.projected; return <text x={+x + +width/2} y={+y - 3} textAnchor="middle" fontSize={8} fontWeight={600} fill={isProj ? '#c084fc' : '#22d3ee'}>{fN(value)}</text>; }} />
                    </Bar>
                    <Bar yAxisId="left" dataKey="concluidos" name="Concluídos" radius={[3,3,0,0]} maxBarSize={28}
                      shape={(props) => {
                        const { x, y, width, height } = props;
                        const isProj = props.projected;
                        return <rect x={x} y={y} width={width} height={height} rx={3} ry={3} fill={isProj ? '#a855f7' : '#4ade80'} opacity={isProj ? 0.35 : 0.85} />;
                      }}>
                      <LabelList dataKey="concluidos"
                        content={(lProps) => { const { x, y, width, value, index } = lProps; if (!value) return null; const isProj = chartData[index]?.projected; return <text x={+x + +width/2} y={+y - 3} textAnchor="middle" fontSize={8} fontWeight={600} fill={isProj ? '#c084fc' : '#4ade80'}>{fN(value)}</text>; }} />
                    </Bar>
                    <Bar yAxisId="left" dataKey="cancelados" name="Cancelados" radius={[3,3,0,0]} maxBarSize={28}
                      shape={(props) => {
                        const { x, y, width, height } = props;
                        return <rect x={x} y={y} width={width} height={height} rx={3} ry={3} fill="#f97316" opacity={0.8} />;
                      }}>
                      <LabelList dataKey="cancelados"
                        content={(lProps) => { const { x, y, width, value } = lProps; if (!value) return null; return <text x={+x + +width/2} y={+y - 3} textAnchor="middle" fontSize={8} fontWeight={600} fill="#f97316">{fN(value)}</text>; }} />
                    </Bar>
                    {/* Backlog acumulado — ÚLTIMO no grupo (eixo esquerdo, âmbar) */}
                    <Bar yAxisId="left" dataKey="backlog" name="Backlog acumulado" radius={[2,2,0,0]} maxBarSize={28}
                      shape={(props) => {
                        const { x, y, width, height } = props;
                        const isProj = props.projected;
                        return <rect x={x} y={y} width={width} height={height} rx={2} ry={2} fill={isProj ? 'rgba(234,179,8,0.2)' : 'rgba(234,179,8,0.5)'} stroke="#eab308" strokeWidth={1.5} />;
                      }}>
                      <LabelList dataKey="backlog"
                        content={(lProps) => { const { x, y, width, value } = lProps; if (!value) return null; return <text x={+x + +width/2} y={+y - 2} textAnchor="middle" fontSize={7} fontWeight={700} fill="#eab308">{fN(value)}</text>; }} />
                    </Bar>
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </Box>
          </Flex>
        </Box>
      </Box>

      {/* ── Legenda extra: tendência backlog ── */}
      <Flex gap="3" mb="4" style={{ flexWrap: 'wrap', paddingLeft: 4 }}>
        <Flex align="center" gap="1"><div style={{ width: 20, height: 2, background: '#eab308', borderTop: '2px dashed #eab308' }} /><Text size="1" color="gray">Tendência backlog acumulado</Text></Flex>
        <Text size="1" color="gray" style={{ opacity: 0.5 }}>Média móvel 3 períodos</Text>
      </Flex>

      {/* ── Linha do Tempo: distribuição de criação ── */}
      <Box mb="4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
        <Flex align="center" justify="between" style={{ padding: '14px 20px', cursor: 'pointer', borderBottom: timelineExpanded ? '1px solid rgba(255,255,255,0.06)' : 'none' }} onClick={() => setTimelineExpanded(!timelineExpanded)}>
          <div>
            <Text style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-12)', display: 'block' }}>Linha do Tempo — Distribuição de Criação</Text>
            <Text size="1" color="gray">{fN(tickets.length)} tickets do backlog filtrado · {fN(timelineData.length)} períodos</Text>
          </div>
          <span style={{ fontSize: 18, color: 'var(--gray-9)' }}>{timelineExpanded ? '▼' : '▶'}</span>
        </Flex>
        {timelineExpanded && (
          <Box style={{ padding: 16 }}>
            <Flex gap="2" mb="3">
              {[{v:'day',l:'Dia'},{v:'month',l:'Mês'},{v:'year',l:'Ano'}].map(g => (
                <button key={g.v} type="button" onClick={() => setTimelineGran(g.v)} style={{ padding: '5px 14px', borderRadius: 7, cursor: 'pointer', fontSize: 12, border: timelineGran===g.v ? '1px solid #22d3ee' : '1px solid rgba(255,255,255,0.15)', background: timelineGran===g.v ? 'rgba(34,211,238,0.12)' : 'rgba(255,255,255,0.05)', color: timelineGran===g.v ? '#22d3ee' : 'rgba(255,255,255,0.55)', fontWeight: timelineGran===g.v ? 700 : 400 }}>
                  {g.l}
                </button>
              ))}
              {timelineGran === 'day' && <Text size="1" color="gray" style={{ alignSelf: 'center', opacity: 0.5 }}>Últimos 180 dias</Text>}
            </Flex>
            {timelineData.length === 0 ? (
              <Text size="2" color="gray">Sem dados de criação.</Text>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <ComposedChart data={timelineData} margin={{ top: 10, right: 8, left: 0, bottom: timelineData.length > 20 ? 36 : 16 }} barCategoryGap="10%">
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                  <XAxis dataKey="label" tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 9 }}
                    angle={timelineData.length > 15 ? -35 : 0} textAnchor={timelineData.length > 15 ? 'end' : 'middle'} interval={timelineGran === 'day' ? Math.floor(timelineData.length / 20) : 0} />
                  <YAxis tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }} allowDecimals={false} />
                  <RTooltip content={<ChartTip />} />
                  <Bar dataKey="count" name="Criados" maxBarSize={timelineGran === 'year' ? 60 : timelineGran === 'month' ? 30 : 8}
                    shape={(props) => {
                      const { x, y, width, height } = props;
                      return <rect x={x} y={y} width={width} height={height} rx={2} ry={2} fill="#22d3ee" opacity={0.8} />;
                    }}>
                      <LabelList dataKey="count"
                        content={(lProps) => { const { x, y, width, value } = lProps; if (!value) return null; return <text x={+x + +width/2} y={+y - 2} textAnchor="middle" fontSize={timelineData.length > 24 ? 7 : 8} fontWeight={600} fill="#22d3ee">{fN(value)}</text>; }} />
                  </Bar>
                  <Bar dataKey="concluded" name="Concluídos/Canc." maxBarSize={timelineGran === 'year' ? 60 : timelineGran === 'month' ? 30 : 8}
                    shape={(props) => {
                      const { x, y, width, height } = props;
                      return <rect x={x} y={y} width={width} height={height} rx={2} ry={2} fill="#4ade80" opacity={0.75} />;
                    }}>
                      <LabelList dataKey="concluded"
                        content={(lProps) => { const { x, y, width, value } = lProps; if (!value) return null; return <text x={+x + +width/2} y={+y - 2} textAnchor="middle" fontSize={timelineData.length > 24 ? 7 : 8} fontWeight={600} fill="#4ade80">{fN(value)}</text>; }} />
                  </Bar>
                </ComposedChart>
              </ResponsiveContainer>
            )}
            {/* Summary row */}
            {(() => {
              const totalCriados = timelineData.reduce((s,d)=>s+d.count,0);
              const totalConcluidos = timelineData.reduce((s,d)=>s+d.concluded,0);
              const n = timelineData.length || 1;
              const unit = timelineGran === 'day' ? 'dia' : timelineGran === 'month' ? 'mês' : 'ano';
              const peakItem = timelineData.length > 0 ? timelineData.reduce((mx,d)=>d.count>mx.count?d:mx,timelineData[0]) : null;
              return (
                <Flex gap="3" mt="2" wrap="wrap">
                  <Text size="1" color="gray">Total criados: <Text as="span" weight="bold" style={{ color: '#22d3ee' }}>{fN(totalCriados)}</Text></Text>
                  <Text size="1" color="gray">Total concluídos: <Text as="span" weight="bold" style={{ color: '#4ade80' }}>{fN(totalConcluidos)}</Text></Text>
                  {peakItem && <Text size="1" color="gray">Pico: <Text as="span" weight="bold" style={{ color: '#f97316' }}>{fN(peakItem.count)}</Text> ({peakItem.label})</Text>}
                  <Text size="1" color="gray">Média criação: <Text as="span" weight="bold" style={{ color: '#22d3ee' }}>{fD(totalCriados / n)}</Text>/{unit}</Text>
                  <Text size="1" color="gray">Média conclusão: <Text as="span" weight="bold" style={{ color: '#4ade80' }}>{fD(totalConcluidos / n)}</Text>/{unit}</Text>
                </Flex>
              );
            })()}
          </Box>
        )}
      </Box>

      {/* ── Cadência por Escopo ── */}
      <Box mb="4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 16 }}>
        <Text size="1" weight="bold" color="gray" style={{ textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 12 }}>
          Cadência por Escopo — últimos 30 dias
        </Text>
        <Box style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {escopoStats.map(e => (
            <Box key={e.esc} style={{ background: 'rgba(255,255,255,0.02)', border: `1px solid ${e.color}22`, borderRadius: 8, padding: '10px 14px' }}>
              <Flex align="center" justify="between" wrap="wrap" gap="2">
                <Flex align="center" gap="2">
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: e.color, display: 'inline-block', flexShrink: 0 }} />
                  <Text size="2" weight="bold" style={{ color: e.color }}>{e.esc}</Text>
                  <Text size="1" color="gray">· {fN(e.open)} abertos</Text>
                </Flex>
                <Flex gap="3" wrap="wrap">
                  <Text size="1" color="gray">🟠 {fD(e.avgIn)}/dia criados</Text>
                  <Text size="1" color="gray">🟢 {fD(e.avgOut)}/dia concluídos</Text>
                  <Text size="1" style={{ color: e.net < 0 ? '#4ade80' : '#f87171', fontWeight: 700 }}>
                    {e.net >= 0 ? '📈 +' : '📉 '}{fD(e.net)}/dia
                  </Text>
                  {e.daysToBalance && <Text size="1" style={{ color: '#4ade80' }}>· zera em ~{fN(e.daysToBalance)}d</Text>}
                </Flex>
              </Flex>
              <Flex gap="2" mt="2" align="center">
                <Box style={{ flex: 1, height: 5, borderRadius: 99, background: 'rgba(249,115,22,0.15)', overflow: 'hidden' }}>
                  <Box style={{ height: '100%', width: `${(e.avgIn / maxBar) * 100}%`, background: '#f97316', borderRadius: 99 }} />
                </Box>
                <Box style={{ flex: 1, height: 5, borderRadius: 99, background: 'rgba(74,222,128,0.15)', overflow: 'hidden' }}>
                  <Box style={{ height: '100%', width: `${(e.avgOut / maxBar) * 100}%`, background: '#4ade80', borderRadius: 99 }} />
                </Box>
              </Flex>
            </Box>
          ))}
        </Box>
      </Box>

      {/* ── Cadência por Squad ── */}
      {squadStats.length > 0 && (
        <Box mb="4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
          <Flex align="center" justify="between" style={{ padding: '12px 16px', cursor: 'pointer', borderBottom: squadExpanded ? '1px solid rgba(255,255,255,0.06)' : 'none' }} onClick={() => setSquadExpanded(!squadExpanded)}>
            <Text size="2" weight="bold">Cadência por Squad — últimos 30 dias</Text>
            {squadExpanded ? <ChevronUp size={16} color="var(--gray-9)" /> : <ChevronDown size={16} color="var(--gray-9)" />}
          </Flex>
          {squadExpanded && (
            <Box style={{ padding: 16 }}>
              {squadStats.map(s => (
                <Flex key={s.sq} align="center" gap="2" style={{ marginBottom: 6 }}>
                  <Text size="1" weight="bold" style={{ minWidth: 90, color: 'rgba(255,255,255,0.75)', fontSize: 11 }}>{s.sq.length > 12 ? s.sq.slice(0,11)+'…' : s.sq}</Text>
                  <Text size="1" color="gray" style={{ minWidth: 55, fontSize: 11 }}>{fN(s.open)} ab.</Text>
                  <Box style={{ flex: 1, height: 5, borderRadius: 99, background: 'rgba(249,115,22,0.15)', overflow: 'hidden' }}>
                    <Box style={{ height: '100%', width: `${(s.avgIn / maxSqBar) * 100}%`, background: '#f97316', borderRadius: 99 }} />
                  </Box>
                  <Box style={{ flex: 1, height: 5, borderRadius: 99, background: 'rgba(34,197,94,0.15)', overflow: 'hidden' }}>
                    <Box style={{ height: '100%', width: `${(s.avgOut / maxSqBar) * 100}%`, background: '#22c55e', borderRadius: 99 }} />
                  </Box>
                  <Text size="1" style={{ minWidth: 65, textAlign: 'right', color: s.net < 0 ? '#4ade80' : '#f87171', fontWeight: 700, fontSize: 11 }}>
                    {s.net >= 0 ? '+' : ''}{fD(s.net)}/dia
                  </Text>
                </Flex>
              ))}
            </Box>
          )}
        </Box>
      )}

      {/* ── Indicadores de Saúde ── */}
      <Box style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
        <Flex align="center" justify="between" style={{ padding: '12px 16px', cursor: 'pointer', borderBottom: healthExpanded ? '1px solid rgba(255,255,255,0.06)' : 'none' }} onClick={() => setHealthExpanded(!healthExpanded)}>
          <Text size="2" weight="bold">Indicadores de Saúde Operacional</Text>
          {healthExpanded ? <ChevronUp size={16} color="var(--gray-9)" /> : <ChevronDown size={16} color="var(--gray-9)" />}
        </Flex>
        {healthExpanded && (
          <Box style={{ padding: 16 }}>
            <Box style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
              {indicators.map(ind => (
                <Box key={ind.key} style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, background: 'rgba(255,255,255,0.02)', padding: 12 }}>
                  <Flex align="center" justify="between" style={{ marginBottom: 6 }}>
                    <Text size="1" color="gray" style={{ textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: 10 }}>{ind.label}</Text>
                    <span title={ind.rule} style={{ cursor: 'help', color: 'var(--gray-8)', display: 'flex' }}><Info size={12} /></span>
                  </Flex>
                  {onDrillTickets && ind.total > 0 ? (
                    <button type="button" onClick={() => onDrillTickets(ind.tickets, 'Observabilidade · ' + ind.label)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                      <Text size="7" weight="bold" style={{ color: '#f87171', textDecoration: 'underline dotted' }}>{fN(ind.total)}</Text>
                    </button>
                  ) : (
                    <Text size="7" weight="bold" style={{ color: ind.total > 0 ? '#f87171' : '#4ade80' }}>{fN(ind.total)}</Text>
                  )}
                </Box>
              ))}
            </Box>
            {indicators.every(i => i.total === 0) && (
              <Text size="2" color="gray" style={{ marginTop: 8, display: 'block' }}>Nenhum indicador acusou pendências. ✓</Text>
            )}
          </Box>
        )}
      </Box>
    </Box>
  );
}
