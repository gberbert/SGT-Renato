import React, { useMemo, useState } from 'react';
import { Box, Flex, Text } from '@radix-ui/themes';
import { Activity, ChevronDown, ChevronUp, Info } from 'lucide-react';
import { computeObservabilidadeIndicators } from '../../utils/observabilidadeRules';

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
const WINDOW = 30;
const PROJ = 30;
const EC = { 'PROBLEMAS': '#ff4d4f', 'DEMANDA FAST': '#ff9f43', 'DEMANDA': '#3b82f6', 'INCIDENTE': '#2ecc71', 'SOLICITACAO': '#00c2ff' };

// Split timeline chart: left=past 30d (actual), right=future 30d (projected)
// Grouped bars per week: cyan=criados, green=concluídos; future is lighter
function SplitTimelineChart({ tickets, avgIn, avgOut }) {
  const today = new Date();
  const W = 700; const H = 220; const PL = 44; const PR = 20; const PT = 24; const PB = 40;
  const cW = W - PL - PR; const cH = H - PT - PB;
  const fmtMonth = (d) => { const mn = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']; return mn[d.getMonth()]+'/'+String(d.getFullYear()).slice(2); };

  // Build weekly buckets for past 30 days (actual data)
  const pastWeeks = [];
  for (let w = 3; w >= 0; w--) {
    const end = new Date(today); end.setDate(today.getDate() - w * 7);
    const start = new Date(end); start.setDate(end.getDate() - 7);
    const startStr = start.toISOString().slice(0, 10);
    const endStr = end.toISOString().slice(0, 10);
    let criados = 0; let concluidos = 0;
    for (const t of tickets) {
      const d = t.createdAt ? t.createdAt.slice(0, 10) : null;
      if (d && d >= startStr && d < endStr) criados++;
      const dc = [t.dataConclusao, t.dataFimDesenvolvimento, t.resolvedAt].find(x => x);
      const ds = dc ? String(dc).slice(0, 10) : null;
      if (ds && ds >= startStr && ds < endStr) {
        const s = (t.status || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (s.includes('concluido') || s.includes('fechad') || s.includes('resolvid')) concluidos++;
      }
    }
    pastWeeks.push({ label: fmtMonth(end), criados, concluidos, projected: false });
  }

  // Build weekly buckets for future 30 days (projected)
  const futureWeeks = [];
  for (let w = 1; w <= 4; w++) {
    const criados = Math.round(avgIn * 7);
    const concluidos = Math.round(avgOut * 7);
    const d = new Date(today); d.setDate(today.getDate() + w * 7);
    futureWeeks.push({ label: fmtMonth(d), criados, concluidos, projected: true });
  }

  const allWeeks = [...pastWeeks, ...futureWeeks];
  const maxV = Math.max(...allWeeks.flatMap(w => [w.criados, w.concluidos]), 1);
  const nBuckets = allWeeks.length; // 8 weeks
  const bucketW = cW / nBuckets;
  const barW = Math.min(18, (bucketW - 8) / 2);
  const xBucket = (i) => PL + i * bucketW;
  const yS = (v) => PT + cH - (v / maxV) * cH;

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ overflow: 'visible' }}>
      {/* Grid lines */}
      {[0.25, 0.5, 0.75, 1].map(r => (
        <line key={r} x1={PL} y1={yS(maxV * r)} x2={W - PR} y2={yS(maxV * r)} stroke="rgba(255,255,255,0.05)" strokeWidth="1" strokeDasharray="4 2" />
      ))}
      {/* Y labels */}
      {[0, 0.5, 1].map(r => (
        <text key={r} x={PL - 5} y={yS(maxV * r) + 4} textAnchor="end" fontSize="10" fill="rgba(255,255,255,0.4)">{fN(Math.round(maxV * r))}</text>
      ))}
      {/* TODAY vertical line (between bucket 3 and 4) */}
      <line x1={PL + 4 * bucketW} y1={PT - 6} x2={PL + 4 * bucketW} y2={PT + cH}
        stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" strokeDasharray="4 2" />
      <text x={PL + 4 * bucketW} y={PT - 10} textAnchor="middle" fontSize="10" fill="rgba(255,255,255,0.5)" fontWeight="700">HOJE</text>
      {/* Past label */}
      <text x={PL + 2 * bucketW} y={PT - 10} textAnchor="middle" fontSize="9" fill="rgba(255,255,255,0.3)">◀ últimos 30 dias (real)</text>
      {/* Future label */}
      <text x={PL + 6 * bucketW} y={PT - 10} textAnchor="middle" fontSize="9" fill="rgba(255,255,255,0.3)">próximos 30 dias (projeção) ▶</text>
      {/* Bars */}
      {allWeeks.map(({ label, criados, concluidos, projected }, i) => {
        const x = xBucket(i) + (bucketW - barW * 2 - 2) / 2;
        const opacity = projected ? 0.45 : 0.85;
        const hC = (criados / maxV) * cH;
        const hCo = (concluidos / maxV) * cH;
        return (
          <g key={i}>
            {/* Criados bar (cyan) */}
            {criados > 0 && (
              <>
                <rect x={x} y={yS(criados)} width={barW} height={hC} fill="#22d3ee" opacity={opacity} rx="2" />
                {criados >= 2 && <text x={x + barW / 2} y={yS(criados) - 3} textAnchor="middle" fontSize="9" fill={projected ? 'rgba(34,211,238,0.5)' : '#22d3ee'} fontWeight="600">{criados}</text>}
              </>
            )}
            {/* Concluídos bar (green) */}
            {concluidos > 0 && (
              <>
                <rect x={x + barW + 2} y={yS(concluidos)} width={barW} height={hCo} fill="#4ade80" opacity={opacity} rx="2" />
                {concluidos >= 2 && <text x={x + barW + 2 + barW / 2} y={yS(concluidos) - 3} textAnchor="middle" fontSize="9" fill={projected ? 'rgba(74,222,128,0.5)' : '#4ade80'} fontWeight="600">{concluidos}</text>}
              </>
            )}
          </g>
        );
      })}
      {/* X axis */}
      <line x1={PL} y1={PT + cH} x2={W - PR} y2={PT + cH} stroke="rgba(255,255,255,0.1)" strokeWidth="1" />
      {/* X labels (every 2 weeks) */}
      {allWeeks.map(({ label, projected }, i) => (
        <text key={i} x={xBucket(i) + bucketW / 2} y={PT + cH + 14} textAnchor="middle" fontSize="9"
          fill={projected ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.5)'}>
          {i % 2 === 0 ? label : ''}
        </text>
      ))}
    </svg>
  );
}

export default function OperacaoObservabilidade({ tickets = [], onDrillTickets, systems = [], squads = [] }) {
  const [healthExpanded, setHealthExpanded] = useState(true);
  const [squadExpanded, setSquadExpanded] = useState(true);

  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => isoStr(today), [today]);
  const w30 = useMemo(() => { const d = new Date(today); d.setDate(d.getDate() - WINDOW); return isoStr(d); }, [today]);

  const escopoStats = useMemo(() => ['PROBLEMAS', 'DEMANDA FAST', 'DEMANDA', 'INCIDENTE', 'SOLICITACAO'].map(esc => {
    const all = tickets.filter(t => (t.escopo || '').toUpperCase() === esc);
    const c30 = all.filter(t => { const d = pd(t.createdAt); return d && isoStr(d) >= w30 && isoStr(d) <= todayStr; });
    const co30 = all.filter(t => { const d = [t.dataConclusao, t.dataFimDesenvolvimento, t.resolvedAt].map(pd).find(x => x); return d && isoStr(d) >= w30 && isoStr(d) <= todayStr && isConcluido(t); });
    const avgIn = c30.length / WINDOW; const avgOut = co30.length / WINDOW; const net = avgIn - avgOut;
    const open = all.filter(t => !isConcluido(t)).length;
    return { esc, color: EC[esc] || '#888', total: all.length, open, c30: c30.length, co30: co30.length, avgIn, avgOut, net, daysToBalance: net < 0 && open > 0 ? Math.round(open / Math.abs(net)) : null };
  }).filter(e => e.total > 0), [tickets, w30, todayStr]);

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
      const dC = [t.dataConclusao, t.dataFimDesenvolvimento, t.resolvedAt].map(pd).find(x => x);
      if (dC && isoStr(dC) >= w30 && isoStr(dC) <= todayStr && isConcluido(t)) map[sq].co30++;
      if (!isConcluido(t)) map[sq].open++;
    }
    return Object.entries(map).filter(([sq]) => sq !== '(sem squad)').map(([sq, v]) => ({
      sq, avgIn: v.c30 / WINDOW, avgOut: v.co30 / WINDOW, net: (v.c30 - v.co30) / WINDOW, open: v.open, c30: v.c30, co30: v.co30,
    })).sort((a, b) => b.open - a.open).slice(0, 12);
  }, [tickets, systems, squads, w30, todayStr]);

  const globalProj = useMemo(() => {
    const totalOpen = tickets.filter(t => !isConcluido(t)).length;
    const c30 = tickets.filter(t => { const d = pd(t.createdAt); return d && isoStr(d) >= w30 && isoStr(d) <= todayStr; }).length;
    const co30 = tickets.filter(t => { const d = [t.dataConclusao, t.dataFimDesenvolvimento, t.resolvedAt].map(pd).find(x => x); return d && isoStr(d) >= w30 && isoStr(d) <= todayStr && isConcluido(t); }).length;
    const avgIn = c30 / WINDOW; const avgOut = co30 / WINDOW;
    return { totalOpen, c30, co30, avgIn, avgOut, net: avgIn - avgOut };
  }, [tickets, w30, todayStr]);

  const indicators = useMemo(() => computeObservabilidadeIndicators(tickets), [tickets]);

  if (!tickets.length) return <Box p="4"><Text size="2" color="gray">Nenhum ticket carregado.</Text></Box>;

  const { totalOpen, c30: gC30, co30: gCo30, avgIn: gIn, avgOut: gOut, net: gNet } = globalProj;
  const isImproving = gNet < 0;
  const tc = isImproving ? '#4ade80' : '#f87171';
  const tbg = isImproving ? 'rgba(74,222,128,0.07)' : 'rgba(248,113,113,0.07)';
  const tbd = isImproving ? 'rgba(74,222,128,0.25)' : 'rgba(248,113,113,0.25)';
  const maxBar = Math.max(...escopoStats.map(e => Math.max(e.avgIn, e.avgOut)), 0.01);
  const maxSqBar = Math.max(...squadStats.map(s => Math.max(s.avgIn, s.avgOut)), 0.01);

  return (
    <Box>
      <Flex align="center" gap="2" mb="4">
        <Activity size={18} color="#22d3ee" />
        <Box>
          <Text size="4" weight="bold" style={{ display: 'block' }}>Observabilidade Operacional</Text>
          <Text size="1" color="gray">Cadência dos últimos {WINDOW} dias · Pipeline atual · Projeção dos próximos {PROJ} dias</Text>
        </Box>
      </Flex>

      {/* ── Resumo Global ── */}
      <Box mb="4" style={{ background: tbg, border: `1px solid ${tbd}`, borderRadius: 12, padding: 20 }}>
        <Text size="1" weight="bold" color="gray" style={{ textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 14 }}>
          Visão Geral — Pipeline Atual × Cadência (últimos {WINDOW} dias)
        </Text>
        <Flex gap="4" wrap="wrap" mb="4">
          {[
            { label: 'Pipeline Aberto', value: fN(totalOpen), sub: 'tickets em aberto hoje', color: tc },
            { label: 'Criados / dia', value: fD(gIn), sub: `${fN(gC30)} no período`, color: '#f97316' },
            { label: 'Concluídos / dia', value: fD(gOut), sub: `${fN(gCo30)} no período`, color: '#22c55e' },
            { label: 'Fluxo Líquido / dia', value: (gNet >= 0 ? '+' : '') + fD(gNet), sub: isImproving ? '📉 Backlog reduzindo' : '📈 Backlog crescendo', color: tc },
          ].map(({ label, value, sub, color }) => (
            <Box key={label} style={{ flex: '1 1 140px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '12px 16px' }}>
              <Text size="1" color="gray" style={{ display: 'block', marginBottom: 4 }}>{label}</Text>
              <Text size="6" weight="bold" style={{ color, lineHeight: 1, display: 'block' }}>{value}</Text>
              <Text size="1" color="gray" style={{ marginTop: 4 }}>{sub}</Text>
            </Box>
          ))}
        </Flex>

        {/* Split Timeline Chart */}
        <Box style={{ background: 'rgba(0,0,0,0.2)', borderRadius: 10, padding: '16px 12px 8px' }}>
          <Flex align="center" justify="between" mb="2">
            <Text size="1" weight="bold" color="gray" style={{ textTransform: 'uppercase', letterSpacing: '0.07em' }}>
              Linha do Tempo — real (últimos {WINDOW}d) × projeção (próximos {PROJ}d)
            </Text>
          </Flex>
          <SplitTimelineChart tickets={tickets} avgIn={gIn} avgOut={gOut} />
          <Flex gap="4" mt="1" justify="center">
            <Flex align="center" gap="1"><span style={{ width: 10, height: 10, borderRadius: 2, background: '#22d3ee', display: 'inline-block' }} /><Text size="1" color="gray">Criados (real)</Text></Flex>
            <Flex align="center" gap="1"><span style={{ width: 10, height: 10, borderRadius: 2, background: '#4ade80', display: 'inline-block' }} /><Text size="1" color="gray">Concluídos (real)</Text></Flex>
            <Flex align="center" gap="1"><span style={{ width: 10, height: 10, borderRadius: 2, background: '#22d3ee', opacity: 0.45, display: 'inline-block' }} /><Text size="1" color="gray">Criados (proj.)</Text></Flex>
            <Flex align="center" gap="1"><span style={{ width: 10, height: 10, borderRadius: 2, background: '#4ade80', opacity: 0.45, display: 'inline-block' }} /><Text size="1" color="gray">Concluídos (proj.)</Text></Flex>
            <Flex align="center" gap="1"><span style={{ width: 20, height: 2, background: 'rgba(255,255,255,0.3)', display: 'inline-block', borderTop: '2px dashed rgba(255,255,255,0.3)' }} /><Text size="1" color="gray">Hoje</Text></Flex>
          </Flex>
        </Box>
      </Box>

      {/* ── Cadência por Escopo ── */}
      <Box mb="4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 20 }}>
        <Text size="1" weight="bold" color="gray" style={{ textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 14 }}>
          Cadência por Escopo — últimos {WINDOW} dias
        </Text>
        <Box style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {escopoStats.map(e => (
            <Box key={e.esc} style={{ background: 'rgba(255,255,255,0.02)', border: `1px solid ${e.color}22`, borderRadius: 10, padding: '12px 16px' }}>
              <Flex align="center" justify="between" wrap="wrap" gap="3">
                <Flex align="center" gap="2">
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: e.color, display: 'inline-block', flexShrink: 0 }} />
                  <Text size="2" weight="bold" style={{ color: e.color }}>{e.esc}</Text>
                  <Text size="1" color="gray">· {fN(e.open)} abertos</Text>
                </Flex>
                <Flex gap="4" wrap="wrap">
                  <Box style={{ textAlign: 'center' }}>
                    <Text size="1" color="gray" style={{ display: 'block' }}>Criados/dia</Text>
                    <Text size="3" weight="bold" style={{ color: '#f97316' }}>{fD(e.avgIn)}</Text>
                  </Box>
                  <Box style={{ textAlign: 'center' }}>
                    <Text size="1" color="gray" style={{ display: 'block' }}>Concluídos/dia</Text>
                    <Text size="3" weight="bold" style={{ color: '#22c55e' }}>{fD(e.avgOut)}</Text>
                  </Box>
                  <Box style={{ textAlign: 'center' }}>
                    <Text size="1" color="gray" style={{ display: 'block' }}>Fluxo líquido</Text>
                    <Text size="3" weight="bold" style={{ color: e.net < 0 ? '#4ade80' : '#f87171' }}>{e.net >= 0 ? '+' : ''}{fD(e.net)}/dia</Text>
                  </Box>
                  {e.daysToBalance && (
                    <Box style={{ textAlign: 'center' }}>
                      <Text size="1" color="gray" style={{ display: 'block' }}>Zera em</Text>
                      <Text size="3" weight="bold" style={{ color: '#4ade80' }}>~{fN(e.daysToBalance)}d</Text>
                    </Box>
                  )}
                </Flex>
              </Flex>
              {/* Mini bars */}
              <Flex gap="2" mt="2" align="center">
                <Text size="1" color="gray" style={{ minWidth: 60 }}>Criados</Text>
                <Box style={{ flex: 1, height: 6, borderRadius: 99, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                  <Box style={{ height: '100%', width: `${(e.avgIn / maxBar) * 100}%`, background: '#f97316', borderRadius: 99 }} />
                </Box>
                <Text size="1" color="gray" style={{ minWidth: 36, textAlign: 'right' }}>{fD(e.avgIn)}</Text>
              </Flex>
              <Flex gap="2" mt="1" align="center">
                <Text size="1" color="gray" style={{ minWidth: 60 }}>Concluídos</Text>
                <Box style={{ flex: 1, height: 6, borderRadius: 99, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                  <Box style={{ height: '100%', width: `${(e.avgOut / maxBar) * 100}%`, background: '#22c55e', borderRadius: 99 }} />
                </Box>
                <Text size="1" color="gray" style={{ minWidth: 36, textAlign: 'right' }}>{fD(e.avgOut)}</Text>
              </Flex>
            </Box>
          ))}
        </Box>
      </Box>

      {/* ── Cadência por Squad ── */}
      {squadStats.length > 0 && (
        <Box mb="4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
          <Flex align="center" justify="between" style={{ padding: '14px 20px', cursor: 'pointer', borderBottom: squadExpanded ? '1px solid rgba(255,255,255,0.06)' : 'none' }} onClick={() => setSquadExpanded(!squadExpanded)}>
            <Text size="2" weight="bold">Cadência por Squad — últimos {WINDOW} dias</Text>
            {squadExpanded ? <ChevronUp size={16} color="var(--gray-9)" /> : <ChevronDown size={16} color="var(--gray-9)" />}
          </Flex>
          {squadExpanded && (
            <Box style={{ padding: 20 }}>
              <Box style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {squadStats.map(s => (
                  <Box key={s.sq}>
                    <Flex align="center" gap="2" mb="1">
                      <Text size="1" weight="bold" style={{ minWidth: 90, color: 'rgba(255,255,255,0.75)' }}>{s.sq.length > 12 ? s.sq.slice(0, 11) + '…' : s.sq}</Text>
                      <Text size="1" color="gray" style={{ minWidth: 60 }}>{fN(s.open)} abertos</Text>
                      <Flex gap="2" align="center" style={{ flex: 1 }}>
                        <Box style={{ flex: 1, height: 6, borderRadius: 99, background: 'rgba(249,115,22,0.15)', overflow: 'hidden' }}>
                          <Box style={{ height: '100%', width: `${(s.avgIn / maxSqBar) * 100}%`, background: '#f97316', borderRadius: 99 }} />
                        </Box>
                        <Box style={{ flex: 1, height: 6, borderRadius: 99, background: 'rgba(34,197,94,0.15)', overflow: 'hidden' }}>
                          <Box style={{ height: '100%', width: `${(s.avgOut / maxSqBar) * 100}%`, background: '#22c55e', borderRadius: 99 }} />
                        </Box>
                      </Flex>
                      <Text size="1" style={{ minWidth: 70, textAlign: 'right', color: s.net < 0 ? '#4ade80' : '#f87171', fontWeight: 700 }}>
                        {s.net >= 0 ? '+' : ''}{fD(s.net)}/dia
                      </Text>
                    </Flex>
                  </Box>
                ))}
              </Box>
              <Flex gap="4" mt="3" style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 10 }}>
                <Flex align="center" gap="1"><span style={{ width: 10, height: 6, borderRadius: 2, background: '#f97316', display: 'inline-block' }} /><Text size="1" color="gray">Criados/dia</Text></Flex>
                <Flex align="center" gap="1"><span style={{ width: 10, height: 6, borderRadius: 2, background: '#22c55e', display: 'inline-block' }} /><Text size="1" color="gray">Concluídos/dia</Text></Flex>
              </Flex>
            </Box>
          )}
        </Box>
      )}

      {/* ── Indicadores de Saúde ── */}
      <Box style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
        <Flex align="center" justify="between" style={{ padding: '14px 20px', cursor: 'pointer', borderBottom: healthExpanded ? '1px solid rgba(255,255,255,0.06)' : 'none' }} onClick={() => setHealthExpanded(!healthExpanded)}>
          <Text size="2" weight="bold">Indicadores de Saúde Operacional</Text>
          {healthExpanded ? <ChevronUp size={16} color="var(--gray-9)" /> : <ChevronDown size={16} color="var(--gray-9)" />}
        </Flex>
        {healthExpanded && (
          <Box style={{ padding: 20 }}>
            <Box style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
              {indicators.map(ind => (
                <Box key={ind.key} style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, background: 'rgba(255,255,255,0.02)', padding: 14 }}>
                  <Flex align="center" justify="between" style={{ marginBottom: 8 }}>
                    <Text size="1" color="gray" style={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>{ind.label}</Text>
                    <span title={ind.rule} style={{ cursor: 'help', color: 'var(--gray-8)', display: 'flex' }}><Info size={14} /></span>
                  </Flex>
                  {onDrillTickets && ind.total > 0 ? (
                    <button type="button" onClick={() => onDrillTickets(ind.tickets, 'Observabilidade · ' + ind.label)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                      <Text size="8" weight="bold" style={{ color: '#f87171', textDecoration: 'underline dotted' }}>{fN(ind.total)}</Text>
                    </button>
                  ) : (
                    <Text size="8" weight="bold" style={{ color: ind.total > 0 ? '#f87171' : '#4ade80' }}>{fN(ind.total)}</Text>
                  )}
                </Box>
              ))}
            </Box>
            {indicators.every(i => i.total === 0) && (
              <Text size="2" color="gray" style={{ marginTop: 8, display: 'block' }}>Nenhum indicador acusou pendências. Operação saudável. ✓</Text>
            )}
          </Box>
        )}
      </Box>
    </Box>
  );
}
