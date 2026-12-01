import React, { useMemo } from 'react';
import { Box, Flex, Text } from '@radix-ui/themes';

const ESCOPO_BAR_COLORS = {
  'PROBLEMAS':    '#ff4d4f',
  'DEMANDA FAST': '#ff9f43',
  'DEMANDA':      '#3b82f6',
  'INCIDENTE':    '#2ecc71',
  'SOLICITACAO':  '#00c2ff',
};
const ESCOPOS_ORDER = ['PROBLEMAS', 'DEMANDA', 'DEMANDA FAST', 'INCIDENTE', 'SOLICITACAO'];
const ESCOPO_SHORT = {
  'SOLICITACAO': 'Solic.',
  'DEMANDA FAST': 'D.Fast',
  'DEMANDA': 'Demanda',
  'INCIDENTE': 'Inc.',
  'PROBLEMAS': 'Prob.',
};

function getGroupKey(dateStr, groupBy) {
  if (!dateStr) return null;
  const d = new Date(dateStr.slice(0, 10) + 'T12:00:00');
  if (isNaN(d.getTime())) return null;
  if (groupBy === 'day') return dateStr.slice(0, 10);
  if (groupBy === 'week') {
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const mon = new Date(d);
    mon.setDate(diff);
    return mon.toISOString().slice(0, 10);
  }
  return dateStr.slice(0, 7);
}

function formatKey(key, groupBy) {
  if (!key) return '';
  if (groupBy === 'month') {
    const [y, m] = key.split('-');
    const months = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
    return `${months[parseInt(m, 10) - 1]}/${y.slice(2)}`;
  }
  if (groupBy === 'week') {
    const d = new Date(key + 'T12:00:00');
    return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}`;
  }
  const [, m, dd] = key.split('-');
  return `${dd}/${m}`;
}

export default function OperacaoTicketsByPeriodChart({ filteredTickets = [], geralDateFrom, geralDateTo, onDrillDirect }) {
  const { buckets, sortedKeys, maxTotal, groupBy, activeEscopos } = useMemo(() => {
    if (!filteredTickets.length) return { buckets: new Map(), sortedKeys: [], maxTotal: 1, groupBy: 'day', activeEscopos: [] };

    const fromD = geralDateFrom ? new Date(geralDateFrom + 'T00:00:00') : new Date('2024-01-01');
    const toD   = geralDateTo   ? new Date(geralDateTo   + 'T23:59:59') : new Date();
    const rangeDays = Math.max(1, Math.round((toD - fromD) / 86400000));
    const groupBy = rangeDays <= 62 ? 'day' : rangeDays <= 365 ? 'week' : 'month';

    const buckets = new Map();
    for (const t of filteredTickets) {
      const key = getGroupKey(t.createdAt, groupBy);
      if (!key) continue;
      if (!buckets.has(key)) buckets.set(key, { total: 0, byEscopo: {} });
      const b = buckets.get(key);
      b.total++;
      const esc = String(t.escopo || 'OUTROS').toUpperCase();
      b.byEscopo[esc] = (b.byEscopo[esc] || 0) + 1;
    }

    const sortedKeys = [...buckets.keys()].sort();
    const maxTotal = Math.max(...sortedKeys.map(k => buckets.get(k).total), 1);
    const activeEscopos = ESCOPOS_ORDER.filter(e =>
      sortedKeys.some(k => (buckets.get(k)?.byEscopo[e] || 0) > 0)
    );

    return { buckets, sortedKeys, maxTotal, groupBy, activeEscopos };
  }, [filteredTickets, geralDateFrom, geralDateTo]);

  if (!sortedKeys.length) return null;

  const CHART_H = 130;
  const LABEL_H = sortedKeys.length > 30 ? 36 : 22;
  const YAXIS_W = 32;
  const BAR_W = Math.max(6, Math.min(32, Math.floor(560 / sortedKeys.length)));
  const GAP   = Math.max(1, Math.min(5, Math.floor(BAR_W * 0.25)));
  const totalSvgW = sortedKeys.length * (BAR_W + GAP) + YAXIS_W + 8;

  // Y-axis ticks
  const rawTick = maxTotal <= 5 ? 1 : maxTotal <= 20 ? 5 : maxTotal <= 50 ? 10 : maxTotal <= 200 ? 25 : maxTotal <= 500 ? 50 : 100;
  const yTicks = [];
  for (let v = 0; v <= maxTotal; v += rawTick) yTicks.push(v);
  if (yTicks[yTicks.length - 1] < maxTotal) yTicks.push(Math.ceil(maxTotal / rawTick) * rawTick);
  const yMax = yTicks[yTicks.length - 1] || 1;

  const groupLabel = groupBy === 'day' ? 'Dia' : groupBy === 'week' ? 'Semana' : 'Mês';

  return (
    <Box mt="4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: '16px 20px' }}>
      <Flex align="center" justify="between" mb="3" wrap="wrap" gap="2">
        <Box>
          <Text style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-12)', display: 'block' }}>
            Tickets Criados por {groupLabel}
          </Text>
          <Text size="1" color="gray">
            {filteredTickets.length} tickets no período · agrupado por {groupLabel.toLowerCase()}
          </Text>
        </Box>
        <Flex align="center" gap="3" wrap="wrap">
          {activeEscopos.map(e => (
            <Flex key={e} align="center" gap="1">
              <span style={{ width: 8, height: 8, borderRadius: 2, background: ESCOPO_BAR_COLORS[e], flexShrink: 0, display: 'inline-block' }} />
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>{ESCOPO_SHORT[e] || e}</span>
            </Flex>
          ))}
        </Flex>
      </Flex>
      <Box style={{ overflowX: 'auto', overflowY: 'hidden' }}>
        <svg
          width={Math.max(560, totalSvgW)}
          height={CHART_H + LABEL_H + 8}
          style={{ display: 'block' }}
        >
          {/* Y-axis grid lines + labels */}
          {yTicks.map(v => {
            const y = CHART_H - (v / yMax) * CHART_H;
            return (
              <g key={v}>
                <line
                  x1={YAXIS_W} y1={y}
                  x2={Math.max(560, totalSvgW)} y2={y}
                  stroke="rgba(255,255,255,0.06)" strokeWidth={1}
                />
                <text
                  x={YAXIS_W - 4} y={y + 4}
                  textAnchor="end"
                  style={{ fontSize: 9, fill: 'rgba(255,255,255,0.3)', fontFamily: 'monospace' }}
                >
                  {v}
                </text>
              </g>
            );
          })}

          {/* Bars */}
          {sortedKeys.map((key, i) => {
            const b = buckets.get(key);
            const x = YAXIS_W + 4 + i * (BAR_W + GAP);
            let yOffset = CHART_H;
            const segments = [
              ...ESCOPOS_ORDER.map(esc => ({ esc, count: b.byEscopo[esc] || 0 })).filter(s => s.count > 0),
              ...Object.keys(b.byEscopo)
                .filter(esc => !ESCOPOS_ORDER.includes(esc) && b.byEscopo[esc] > 0)
                .map(esc => ({ esc, count: b.byEscopo[esc] })),
            ];
            const barH = (b.total / yMax) * CHART_H;
            const label = formatKey(key, groupBy);
            const rotate = sortedKeys.length > 30;

            return (
              <g
                key={key}
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  if (!onDrillDirect) return;
                  const hits = filteredTickets.filter(t => getGroupKey(t.createdAt, groupBy) === key);
                  onDrillDirect(hits, `Criados em ${label}`);
                }}
              >
                <title>{`${label}: ${b.total} ticket(s)`}</title>
                {/* Hover rect */}
                <rect
                  x={x - 1} y={0} width={BAR_W + 2} height={CHART_H}
                  fill="transparent"
                  onMouseEnter={e => { e.currentTarget.style.fill = 'rgba(255,255,255,0.03)'; }}
                  onMouseLeave={e => { e.currentTarget.style.fill = 'transparent'; }}
                />
                {/* Stacked bar segments */}
                {segments.map(({ esc, count }) => {
                  const segH = (count / yMax) * CHART_H;
                  yOffset -= segH;
                  const col = ESCOPO_BAR_COLORS[esc] || '#888';
                  return (
                    <rect
                      key={esc}
                      x={x} y={yOffset}
                      width={BAR_W} height={Math.max(0.5, segH)}
                      fill={col}
                      rx={BAR_W > 10 ? 2 : 1}
                      opacity={0.85}
                    />
                  );
                })}
                {/* Value on top — only if tall enough */}
                {barH > 14 && (
                  <text
                    x={x + BAR_W / 2}
                    y={CHART_H - barH - 2}
                    textAnchor="middle"
                    style={{ fontSize: Math.max(8, Math.min(10, BAR_W - 1)), fill: 'rgba(255,255,255,0.7)', fontWeight: 700, fontFamily: 'monospace' }}
                  >
                    {b.total}
                  </text>
                )}
                {/* X-axis label */}
                <text
                  x={x + BAR_W / 2}
                  y={CHART_H + 14}
                  textAnchor={rotate ? 'end' : 'middle'}
                  transform={rotate ? `rotate(-45, ${x + BAR_W / 2}, ${CHART_H + 14})` : undefined}
                  style={{ fontSize: Math.max(8, Math.min(10, BAR_W + 2)), fill: 'rgba(255,255,255,0.35)', fontFamily: 'monospace' }}
                >
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
      </Box>
    </Box>
  );
}
