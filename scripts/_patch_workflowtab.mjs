import { readFileSync, writeFileSync } from 'fs';

const filePath = 'src/components/PlanejamentoCicloHelpers.jsx';
let content = readFileSync(filePath, 'utf8');

// Find the start of WorkflowTab export
const startMarker = '\nexport function WorkflowTab(';
const startIdx = content.indexOf(startMarker);
if (startIdx === -1) { console.log('WorkflowTab not found'); process.exit(1); }

// Find the end of WorkflowTab (the next export function or end of file)
const endMarker = '\nexport function CicloSection(';
const endIdx = content.indexOf(endMarker, startIdx);
if (endIdx === -1) { console.log('CicloSection not found'); process.exit(1); }

const before = content.substring(0, startIdx);
const after = content.substring(endIdx);

const newWorkflowTab = `
export function WorkflowTab({ filteredTickets, escopoFilter, onTicketClick, dateField, showEstimativa = true, showIaStats = false, showIaMode = false, onToggleIaMode }) {
  const [internalIaMode, setInternalIaMode] = React.useState(false);
  const [iaFilter, setIaFilter] = React.useState(null); // { type:'kpi', kind:'esforcoManual'|'esforcoIA' } | { type:'subStatus', key, val }
  const iaMode = onToggleIaMode !== undefined ? showIaMode : internalIaMode;
  const toggleIaMode = onToggleIaMode || (() => setInternalIaMode(v => !v));
  const hasEscopoFilter = escopoFilter && escopoFilter.size > 0;

  // Filter check helpers (avoid || on end-of-line)
  const hasEstimativaInterna = (t) => {
    const v = t.estimativaInterna;
    return v !== null && v !== undefined && String(v).trim() !== '';
  };
  const hasEsforcoIA = (t) => {
    const v = t.iaEsforcoComIA;
    return v !== null && v !== undefined && String(v).trim() !== '';
  };
  const hasSubStatusVal = (t, key, val) => {
    const v = t[key];
    if (val === null) return !v || String(v).trim() === '';
    return String(v || '') === val;
  };

  const filteredByIa = React.useMemo(() => {
    if (!iaFilter) return filteredTickets;
    if (iaFilter.type === 'kpi') {
      if (iaFilter.kind === 'esforcoManual') return filteredTickets.filter(hasEstimativaInterna);
      if (iaFilter.kind === 'esforcoIA') return filteredTickets.filter(hasEsforcoIA);
    }
    if (iaFilter.type === 'subStatus') {
      return filteredTickets.filter(t => hasSubStatusVal(t, iaFilter.key, iaFilter.val));
    }
    return filteredTickets;
  }, [filteredTickets, iaFilter]);

  const toggleFilter = (newFilter) => {
    setIaFilter(prev => {
      if (!prev && !newFilter) return null;
      if (prev && newFilter && prev.type === newFilter.type) {
        const isSame = prev.type === 'kpi'
          ? prev.kind === newFilter.kind
          : prev.key === newFilter.key && prev.val === newFilter.val;
        if (isSame) return null; // toggle off
      }
      return newFilter;
    });
  };

  const isKpiActive = (kind) => iaFilter && iaFilter.type === 'kpi' && iaFilter.kind === kind;
  const isSubActive = (key, val) => iaFilter && iaFilter.type === 'subStatus' && iaFilter.key === key && iaFilter.val === val;

  const groups = React.useMemo(() => {
    if (!hasEscopoFilter) {
      return [{ statusName: 'BACKLOG', tickets: filteredByIa }];
    }
    const order = getWorkflowStatusOrder(escopoFilter);
    const orderIndex = {};
    order.forEach((s, i) => { orderIndex[normStatus(s)] = i; });
    const map = new Map();
    filteredByIa.forEach(t => {
      const s = t.status || '(sem status)';
      if (!map.has(s)) map.set(s, []);
      map.get(s).push(t);
    });
    const entries = [...map.entries()];
    entries.sort(([a], [b]) => {
      const ia = orderIndex[normStatus(a)] ?? order.length;
      const ib = orderIndex[normStatus(b)] ?? order.length;
      if (ia !== ib) return ia - ib;
      return a.localeCompare(b, 'pt-BR');
    });
    return entries.map(([statusName, tickets]) => ({ statusName, tickets }));
  }, [filteredByIa, escopoFilter, hasEscopoFilter]);

  const iaSubFields = [
    { key: 'iaStatusAdocao', label: 'Status Adocao IA', color: '#a5b4fc' },
    { key: 'iaAnaliseIA',    label: 'Analise IA',       color: '#38bdf8' },
    { key: 'iaAnaliseHumana',label: 'Analise Humana',   color: '#fbbf24' },
    { key: 'iaDeployQa',     label: 'Deploy QA',        color: '#fb923c' },
    { key: 'iaDeployPrd',    label: 'Deploy PRD',       color: '#4ade80' },
  ];

  if (filteredTickets.length === 0) {
    return (
      <div style={{ textAlign: 'center', color: 'var(--gray-9)', fontSize: 13, padding: '40px 0' }}>
        Nenhum ticket encontrado com os filtros aplicados
      </div>
    );
  }

  const totalEsforcoManual = filteredTickets.reduce((a, t) => a + (Number(t.estimativaInterna) || 0), 0);
  const totalEsforcoIA = filteredTickets.reduce((a, t) => a + (Number(t.iaEsforcoComIA) || 0), 0);
  const eficienciaGlobal = totalEsforcoManual > 0 ? ((totalEsforcoManual - totalEsforcoIA) / totalEsforcoManual * 100) : null;
  const countComEstimativa = filteredTickets.filter(hasEstimativaInterna).length;
  const countComEsforcoIA = filteredTickets.filter(hasEsforcoIA).length;

  const kpiCard = (content2, label, onClick, isActive, extraStyle) => (
    <div
      onClick={onClick}
      style={{
        padding: '12px 18px', borderRadius: 10, minWidth: 110, cursor: onClick ? 'pointer' : 'default',
        transition: 'all 0.15s',
        outline: isActive ? '2px solid #a5b4fc' : 'none',
        outlineOffset: 2,
        ...extraStyle,
      }}
    >
      {content2}
      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-9)', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 4 }}>{label}</div>
    </div>
  );

  return (
    <div>
      {showIaStats && (
        <div style={{ marginBottom: 18 }}>
          {/* Toolbar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={toggleIaMode}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '5px 14px', borderRadius: 8, fontSize: 12, fontWeight: 700,
                letterSpacing: '0.04em', cursor: 'pointer', transition: 'all 0.15s',
                border: iaMode ? '2px solid #a5b4fc' : '1px solid var(--gray-5)',
                background: iaMode ? 'rgba(99,102,241,0.15)' : 'var(--gray-2)',
                color: iaMode ? '#a5b4fc' : 'var(--gray-10)',
              }}
            >
              {String.fromCodePoint(0x1F916)} {iaMode ? 'Modo IA ativo' : 'Modo IA'}
            </button>
            {iaFilter && (
              <button
                type="button"
                onClick={() => setIaFilter(null)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  padding: '4px 12px', borderRadius: 8, fontSize: 11, fontWeight: 700,
                  cursor: 'pointer',
                  border: '1px solid rgba(239,68,68,0.5)',
                  background: 'rgba(239,68,68,0.12)',
                  color: '#f87171',
                }}
              >
                Filtro IA ativo — Limpar
              </button>
            )}
            {iaFilter && (
              <span style={{ fontSize: 11, color: 'var(--indigo-11)', fontWeight: 600 }}>
                {filteredByIa.length} de {filteredTickets.length} tickets
              </span>
            )}
          </div>
          {/* KPI row */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            {kpiCard(
              <div style={{ fontSize: 36, fontWeight: 900, lineHeight: 1, color: 'var(--gray-12)' }}>{filteredTickets.length}</div>,
              'Total Tickets',
              () => setIaFilter(null),
              !iaFilter,
              { background: 'var(--gray-2)', border: '1px solid var(--gray-5)' }
            )}
            {kpiCard(
              <div style={{ fontSize: 36, fontWeight: 900, lineHeight: 1, color: '#d1d5db' }}>{countComEstimativa}</div>,
              'Com Esforco Manual',
              () => toggleFilter({ type: 'kpi', kind: 'esforcoManual' }),
              isKpiActive('esforcoManual'),
              { background: 'rgba(107,114,128,0.1)', border: '1px solid rgba(107,114,128,0.3)' }
            )}
            {kpiCard(
              <div style={{ fontSize: 36, fontWeight: 900, lineHeight: 1, color: '#4ade80' }}>{countComEsforcoIA}</div>,
              'Com Esforco IA',
              () => toggleFilter({ type: 'kpi', kind: 'esforcoIA' }),
              isKpiActive('esforcoIA'),
              { background: 'rgba(74,222,128,0.1)', border: '1px solid rgba(74,222,128,0.3)' }
            )}
            {kpiCard(
              <div style={{ fontSize: 36, fontWeight: 900, lineHeight: 1, color: '#d1d5db' }}>{totalEsforcoManual || String.fromCodePoint(0x2014)}</div>,
              'Esforco Manual (h)',
              null,
              false,
              { background: 'rgba(107,114,128,0.07)', border: '1px solid rgba(107,114,128,0.2)' }
            )}
            {kpiCard(
              <div style={{ fontSize: 36, fontWeight: 900, lineHeight: 1, color: '#4ade80' }}>{totalEsforcoIA || String.fromCodePoint(0x2014)}</div>,
              'Esforco IA (h)',
              null,
              false,
              { background: 'rgba(74,222,128,0.07
