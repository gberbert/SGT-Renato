import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, ChevronRight, MoveRight, MoveLeft, CalendarDays, Pencil, Trash2, Calendar, Search, AlertCircle, Link2, Flame, ArrowUp, Minus, ArrowDown, Package } from 'lucide-react';
import { updateCiclo, deleteCiclo } from '../services/cicloService';
import { stripNumericPrefix } from '../utils/stripNumericPrefix';

export const ESCOPOS_ALVO = ['DEMANDA', 'DEMANDA FAST', 'PROBLEMAS', 'INCIDENTE', 'SOLICITACAO', 'CATALOGO'];
export const ESCOPO_META = {
  DEMANDA: { color: '#3b82f6', short: 'DEM' },
  'DEMANDA FAST': { color: '#f59e0b', short: 'FAST' },
  PROBLEMAS: { color: '#ef4444', short: 'PROB' },
  SOLICITACAO: { color: '#00c2ff', short: 'SOL' },
  CATALOGO: { color: '#a855f7', short: 'CAT' },
  INCIDENTE: { color: '#4ade80', short: 'INC' },
};
export const CICLO_STATUS_META = {
  planejamento: { label: 'Planejamento', color: '#6b7280' },
  ativo: { label: 'Ativo', color: '#22c55e' },
  concluido: { label: 'Concluido', color: '#8b5cf6' },
};

/**
 * MultiSelectFilter
 * props:
 *   options: string[]
 *   selected: Set<string>   (empty = "all")
 *   onChange: (Set<string>) => void
 *   placeholder: string
 *   maxWidth?: number
 */
export function MultiSelectFilter({ options, selected, onChange, placeholder = 'Selecionar…', maxWidth = 200 }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0 });
  const ref = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    const handler = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => { if (!open) setQuery(''); }, [open]);

  const handleOpen = () => {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setDropdownPos({
        top: rect.bottom + window.scrollY + 4,
        left: rect.left + window.scrollX,
      });
    }
    setOpen(v => !v);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter(o => o.toLowerCase().includes(q)) : options;
  }, [options, query]);

  const allSelected = selected.size === 0;
  const allFilteredSelected = filtered.length > 0 && filtered.every(o => selected.has(o));

  const toggle = (val) => {
    const next = new Set(selected);
    if (next.has(val)) next.delete(val); else next.add(val);
    onChange(next);
  };

  const toggleAll = () => {
    if (allFilteredSelected) {
      const next = new Set(selected);
      filtered.forEach(o => next.delete(o));
      onChange(next);
    } else {
      const next = new Set(selected);
      filtered.forEach(o => next.add(o));
      onChange(next);
    }
  };

  const clearAll = () => onChange(new Set());

  const label = allSelected
    ? placeholder
    : selected.size === 1
      ? [...selected][0]
      : `${selected.size} status`;

  const triggerStyle = {
    fontSize: 12,
    background: 'var(--gray-2)',
    border: `1px solid ${allSelected ? 'var(--gray-5)' : 'var(--indigo-8)'}`,
    borderRadius: 6,
    padding: '3px 8px',
    color: allSelected ? 'var(--gray-12)' : 'var(--indigo-11)',
    maxWidth,
    cursor: 'pointer',
    display: 'flex', alignItems: 'center', gap: 5,
    whiteSpace: 'nowrap', overflow: 'hidden',
  };

  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      <button ref={triggerRef} type="button" style={triggerStyle} onClick={handleOpen}>
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
        <ChevronDown size={11} style={{ flexShrink: 0, opacity: 0.6 }} />
      </button>

      {open && (
        <div style={{
          position: 'fixed',
          top: dropdownPos.top,
          left: dropdownPos.left,
          zIndex: 9999,
          background: 'var(--color-panel-solid)',
          border: '1px solid var(--gray-5)',
          borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,.35)',
          minWidth: 220, maxWidth: 320,
        }}>
          {/* search */}
          <div style={{ padding: '8px 10px 6px', borderBottom: '1px solid var(--gray-4)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Search size={12} style={{ color: 'var(--gray-9)', flexShrink: 0 }} />
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Buscar status…"
              style={{ flex: 1, fontSize: 12, background: 'none', border: 'none', outline: 'none', color: 'var(--gray-12)' }}
            />
          </div>

          {/* select all / clear */}
          <div style={{ padding: '5px 10px', borderBottom: '1px solid var(--gray-4)', display: 'flex', gap: 8 }}>
            <button
              onClick={toggleAll}
              style={{ fontSize: 11, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--indigo-10)', padding: 0, fontWeight: 600 }}
            >
              {allFilteredSelected ? 'Desmarcar todos' : 'Selecionar todos'}
              {query.trim() ? ` (${filtered.length})` : ''}
            </button>
            {!allSelected && (
              <>
                <span style={{ color: 'var(--gray-6)' }}>|</span>
                <button
                  onClick={clearAll}
                  style={{ fontSize: 11, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-9)', padding: 0 }}
                >
                  Limpar
                </button>
              </>
            )}
          </div>

          {/* options */}
          <div style={{ maxHeight: 240, overflowY: 'auto', padding: '4px 0' }}>
            {filtered.length === 0 ? (
              <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--gray-9)' }}>Nenhum resultado</div>
            ) : filtered.map(o => (
              <label
                key={o}
                style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 12px', cursor: 'pointer', fontSize: 13 }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--gray-3)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <input
                  type="checkbox"
                  checked={selected.has(o)}
                  onChange={() => toggle(o)}
                  style={{ accentColor: 'var(--indigo-9)', width: 13, height: 13, flexShrink: 0 }}
                />
                <span style={{ color: 'var(--gray-12)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * GroupedMultiSelectFilter
 * props:
 *   groups: Array<{ label: string, options: string[] }>
 *   selected: Set<string>  (empty = "all")
 *   onChange: (Set<string>) => void
 *   placeholder: string
 *   maxWidth?: number
 */
export function GroupedMultiSelectFilter({ groups = [], selected, onChange, placeholder = 'Selecionar…', maxWidth = 220 }) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0 });
  const ref = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    const handler = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => { if (!open) setSearchQuery(''); }, [open]);

  const handleOpen = () => {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setDropdownPos({ top: rect.bottom + window.scrollY + 4, left: rect.left + window.scrollX });
    }
    setOpen(v => !v);
  };

  const allOptions = useMemo(() => groups.flatMap(g => g.options), [groups]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map(g => ({ ...g, options: g.options.filter(o => o.toLowerCase().includes(q)) }))
      .filter(g => g.options.length > 0);
  }, [groups, searchQuery]);

  const allSelected = selected.size === 0;

  const toggle = (val) => {
    const next = new Set(selected);
    if (next.has(val)) next.delete(val); else next.add(val);
    onChange(next);
  };

  const toggleGroup = (groupOptions) => {
    const allInGroup = groupOptions.every(o => selected.has(o));
    const next = new Set(selected);
    if (allInGroup) groupOptions.forEach(o => next.delete(o));
    else groupOptions.forEach(o => next.add(o));
    onChange(next);
  };

  const clearAll = () => onChange(new Set());
  const selectAll = () => onChange(new Set(allOptions));

  const label = allSelected
    ? placeholder
    : selected.size === 1
      ? [...selected][0]
      : `${selected.size} selecionados`;

  const triggerStyle = {
    fontSize: 12,
    background: 'var(--gray-2)',
    border: `1px solid ${allSelected ? 'var(--gray-5)' : 'var(--indigo-8)'}`,
    borderRadius: 6,
    padding: '3px 8px',
    color: allSelected ? 'var(--gray-12)' : 'var(--indigo-11)',
    maxWidth,
    cursor: 'pointer',
    display: 'flex', alignItems: 'center', gap: 5,
    whiteSpace: 'nowrap', overflow: 'hidden',
  };

  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      <button ref={triggerRef} type="button" style={triggerStyle} onClick={handleOpen}>
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
        <ChevronDown size={11} style={{ flexShrink: 0, opacity: 0.6 }} />
      </button>

      {open && (
        <div style={{
          position: 'fixed',
          top: dropdownPos.top,
          left: dropdownPos.left,
          zIndex: 9999,
          background: 'var(--color-panel-solid)',
          border: '1px solid var(--gray-5)',
          borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,.35)',
          minWidth: 240, maxWidth: 340,
        }}>
          {/* search */}
          <div style={{ padding: '8px 10px 6px', borderBottom: '1px solid var(--gray-4)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Search size={12} style={{ color: 'var(--gray-9)', flexShrink: 0 }} />
            <input
              autoFocus
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Buscar..."
              style={{ flex: 1, fontSize: 12, background: 'none', border: 'none', outline: 'none', color: 'var(--gray-12)' }}
            />
          </div>
          {/* actions */}
          <div style={{ padding: '5px 10px', borderBottom: '1px solid var(--gray-4)', display: 'flex', gap: 8 }}>
            <button onClick={selectAll} style={{ fontSize: 11, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--indigo-10)', padding: 0, fontWeight: 600 }}>
              Todos
            </button>
            {!allSelected && (
              <>
                <span style={{ color: 'var(--gray-6)' }}>|</span>
                <button onClick={clearAll} style={{ fontSize: 11, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-9)', padding: 0 }}>
                  Limpar
                </button>
              </>
            )}
          </div>
          {/* grouped options */}
          <div style={{ maxHeight: 320, overflowY: 'auto', padding: '4px 0' }}>
            {filteredGroups.length === 0 ? (
              <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--gray-9)' }}>Nenhum resultado</div>
            ) : filteredGroups.map(group => {
              const groupSelected = group.options.filter(o => selected.has(o)).length;
              const groupAllSel = groupSelected === group.options.length;
              return (
                <div key={group.label}>
                  <div
                    style={{ padding: '6px 12px 3px', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', userSelect: 'none' }}
                    onClick={() => toggleGroup(group.options)}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--gray-3)')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                  >
                    <input
                      type="checkbox"
                      readOnly
                      checked={groupAllSel}
                      ref={el => { if (el) el.indeterminate = groupSelected > 0 && !groupAllSel; }}
                      style={{ accentColor: 'var(--indigo-9)', width: 13, height: 13, flexShrink: 0 }}
                    />
                    <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--gray-10)', textTransform: 'uppercase', letterSpacing: '0.07em', flex: 1 }}>
                      {group.label}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--gray-8)' }}>
                      {groupSelected}/{group.options.length}
                    </span>
                  </div>
                  {group.options.map(o => (
                    <label
                      key={o}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 12px 4px 28px', cursor: 'pointer', fontSize: 13 }}
                      onMouseEnter={e => (e.currentTarget.style.background = 'var(--gray-3)')}
                      onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                    >
                      <input
                        type="checkbox"
                        checked={selected.has(o)}
                        onChange={() => toggle(o)}
                        style={{ accentColor: 'var(--indigo-9)', width: 13, height: 13, flexShrink: 0 }}
                      />
                      <span style={{ color: 'var(--gray-12)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o}</span>
                    </label>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function getStatusColor(s) {
  if (!s) return '#6b7280';
  const l = String(s).toLowerCase().trim();
  // Concluída → verde neon
  if (l === 'concluída' || l === 'concluida' || l === 'done' || l.includes('resolvid') || l === 'fechado' || l === 'fechada') return '#4ade80';
  if (l.includes('conclu')) return '#4ade80';
  // Em Execução / Execução → azul neon
  if (l === 'em execução' || l === 'em execucao' || l === 'execução' || l === 'execucao' || l === 'em atendimento' || l === 'em andamento') return '#38bdf8';
  if (l.includes('execu') || l.includes('andament') || l.includes('progress')) return '#38bdf8';
  // Homologação / Revisão de Homologação → laranja neon
  if (l.includes('homolog') || l.includes('revisão de homolog') || l.includes('revisao de homolog')) return '#fb923c';
  // Revisão de Requisitos → cinza
  if (l.includes('revisão de requisito') || l.includes('revisao de requisito')) return '#9ca3af';
  // Análise e T-Shirt → amarelo neon
  if (l.includes('t-shirt') || l.includes('t shirt') || l.includes('tshirt')) return '#facc15';
  // Planejamento → lilás neon
  if (l === 'planejamento' || l === 'em planejamento' || l === 'aprovação de planejamento' || l === 'aprovacao de planejamento' || l === 'aguardando planejamento') return '#c084fc';
  if (l.includes('planejament')) return '#c084fc';
  // Aguardando Mudança → azul água neon
  if (l.includes('aguardando mudança') || l.includes('aguardando mudanca') || l.includes('aguard') && l.includes('mudan')) return '#22d3ee';
  // Aguardando específicos → cinza
  if (l.includes('aguardando demanda') || l.includes('aguardando profissional') || l.includes('aguardando solicitante')) return '#9ca3af';
  // Outros aguardando → amber
  if (l.includes('aguard') || l.includes('pendente')) return '#f59e0b';
  // Impedido/bloqueado → vermelho
  if (l.includes('block') || l.includes('impedi')) return '#ef4444';
  // Análise/revisão → violeta
  if (l.includes('analis') || l.includes('review') || l.includes('revisão') || l.includes('revisao')) return '#a78bfa';
  return '#6b7280';
}

function getPriorityMeta(prioridadeInterna) {
  const p = String(prioridadeInterna || '').toLowerCase().trim();
  if (p === 'crise' || p === 'crítica' || p === 'critica') return { label: 'Crise', color: '#fca5a5', bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.35)', iconType: 'flame' };
  if (p === 'alto' || p === 'alta') return { label: 'Alto', color: '#fdba74', bg: 'rgba(249,115,22,0.12)', border: 'rgba(249,115,22,0.35)', iconType: 'up' };
  if (p === 'medio' || p === 'médio' || p === 'media' || p === 'média') return { label: 'Médio', color: '#fde68a', bg: 'rgba(234,179,8,0.12)', border: 'rgba(234,179,8,0.35)', iconType: 'minus' };
  if (p === 'baixo' || p === 'baixa') return { label: 'Baixo', color: '#93c5fd', bg: 'rgba(59,130,246,0.12)', border: 'rgba(59,130,246,0.35)', iconType: 'down' };
  if (p === 'muito baixo') return { label: 'M.Baixo', color: '#c7d2fe', bg: 'rgba(99,102,241,0.08)', border: 'rgba(99,102,241,0.25)', iconType: 'down' };
  return null;
}

export const DATE_FIELD_OPTIONS = [
  { value: 'none', label: 'Nenhuma data' },
  { value: 'dataFimDesenvolvimento', label: 'Fim Desenvolvimento' },
  { value: 'dataFimTesteInterno', label: 'Fim Teste Interno' },
  { value: 'dataFimTesteQa', label: 'Fim Teste (QA)' },
  { value: 'dataFimHomologacao', label: 'Fim Homologação' },
  { value: 'dataConclusao', label: 'Conclusão' },
];

// Ordem de status para exportação (workflow das demandas)
export const STATUS_EXPORT_ORDER = [
  'Aguardando Aprovação Gestor Imediato',
  'Escrita de Requerimento',
  'Validação Comitê',
  'Aguardando Solicitante',
  'Detalhamento de Requisitos',
  'Aguardando Profissional de TI',
  'Aguardando Demanda/Projeto',
  'Revisão de Requisitos de Projeto',
  'Análise e T-Shirt',
  'Aguardando Análise Técnica',
  'Aguardando Aprovação T-Shirt',
  'Planejamento',
  'Aprovação de Planejamento',
  'Aguardando Planejamento',
  'Em Execução',
  'Em Teste',
  'Em homologação',
  'Revisão de homologação',
  'Etapa de KT',
  'Aguardando Mudança',
  'Concluída',
];

export function exportTicketsToXlsx(tickets, filename = 'tickets.xlsx') {
  if (!tickets || tickets.length === 0) {
    alert('Nenhum ticket para exportar');
    return;
  }

  // Importar XLSX dinamicamente
  import('xlsx').then(({ utils: XLSXUtils, writeFile, SSF }) => {
    // Criar mapa de status para ordenação
    const statusIndexMap = {};
    STATUS_EXPORT_ORDER.forEach((status, index) => {
      statusIndexMap[status] = index;
    });

    // Ordenar tickets conforme a ordem de status
    const sortedTickets = [...tickets].sort((a, b) => {
      const statusA = a.status || '';
      const statusB = b.status || '';
      const orderA = statusIndexMap[statusA] ?? STATUS_EXPORT_ORDER.length;
      const orderB = statusIndexMap[statusB] ?? STATUS_EXPORT_ORDER.length;
      return orderA - orderB;
    });

    // Preparar dados para exportação — TODOS os campos da collection tickets_global
    const fmtD = v => v ? formatDateForExport(v) : '';
    const data = sortedTickets.map(t => ({
      // ── Identificação ──────────────────────────────────────────
      'Issue_Key': t.issueKey || t.id || '',
      'JIRA_ID': t.jiraId || '',
      'URL Jira': t.issueUrl || '',
      'Resumo': t.summary || '',
      'ISSUE_TYPE': t.issueType || '',
      'ESCOPO': t.escopo || '',
      'Sync Batch': t.syncBatch || '',
      'PROJECT_KEY': t.projectKey || '',
      'PROJECT_NAME': t.projectName || '',
      'Parent Key': t.parentKey || '',
      'Epic Key': t.epicKey || '',
      'Work Items Vinculados': Array.isArray(t.linkedWorkItems) ? t.linkedWorkItems.join(', ') : (t.linkedWorkItems || ''),

      // ── Status / Fluxo ─────────────────────────────────────────
      'Status': t.status || '',
      'Status Category': t.statusCategory || '',
      'Status Category Key': t.statusCategoryKey || '',
      'Resolução': t.resolution || '',
      '% Conclusão': t.percentualConclusao != null ? t.percentualConclusao : '',
      '% Conclusão Teste Interno': t.percentualConclusaoTesteInterno != null ? t.percentualConclusaoTesteInterno : '',
      'Aging (dias)': t.agingDays != null ? t.agingDays : '',

      // ── Responsáveis ───────────────────────────────────────────
      'Squad': t._resolvedSquad || t.squadPrincipal || stripNumericPrefix(t.grupoSuporte) || t.squad || '',
      'Squad Principal': t.squadPrincipal || '',
      'Grupo Suporte': t.grupoSuporte || '',
      'Grupo Solucionador': t.grupoSolucionador || '',
      'Fila': t.fila || '',
      'Assignee': t.assignee || '',
      'Assignee Email': t.assigneeEmail || '',
      'Reporter': t.reporter || '',
      'Reporter Email': t.reporterEmail || '',
      'Criado Por': t.creator || '',
      'Resp. Desenvolvimento': t.responsavelDesenvolvimento || '',
      'Resp. Teste Interno': t.responsavelTesteInterno || '',
      'Resp. Atual': t.responsavelAtual || '',
      'Resp. Execução': t.responsavelExecucao || '',

      // ── Classificação ──────────────────────────────────────────
      'Prioridade Interna': t.prioridadeInterna || '',
      'Prioridade Jira': t.priority || '',
      'Natureza da Iniciativa': t.naturezaIniciativa || t.naturezaOperacao || '',
      'Torre de Atuação': t.torreAtuacao || '',
      'Empresa': t.empresa || '',
      'Fornecedor': t.fornecedor || '',
      'Fornecedor TI': t.fornecedorTi || '',
      'Fornecedores (dropdown)': t.fornecedoresDropdown || '',
      'Sistemas Impactados': t.sistemasImpactados || '',
      'Ambiente': t.environment || '',
      'Labels': Array.isArray(t.labels) ? t.labels.join(', ') : (t.labels || ''),
      'Componentes': Array.isArray(t.components) ? t.components.join(', ') : (t.components || ''),
      'Demanda Fast': t.demandaFast || '',
      'Demanda Vulnerabilidade': t.demandaVulnerabilidade || '',
      'Severidade': t.severidade || '',
      'Qtd. Reaberturas': t.reopenCount != null ? t.reopenCount : '',
      'Qtd. Comentários': t.commentCount != null ? t.commentCount : '',
      'Qtd. Subtarefas': t.subtaskCount != null ? t.subtaskCount : '',

      // ── Estimativas ────────────────────────────────────────────
      'Estimativa Macro': t.estimativaMacro != null ? t.estimativaMacro : '',
      'Estimativa Macro Jira': t.estimativaMacroJira != null ? t.estimativaMacroJira : '',
      'Estimativa Interna (h)': t.estimativaInterna != null ? t.estimativaInterna : '',
      'Estimativa Total': t.estimativaTotal != null ? t.estimativaTotal : '',
      'Estimativa Horas (Jira)': t.estimativaHoras != null ? t.estimativaHoras : '',
      'Plan. Horas Demanda Fast': t.planejamentoHorasDemandaFast != null ? t.planejamentoHorasDemandaFast : '',

      // ── Impedimento / Observações ──────────────────────────────
      'Impedido': t.impedimento ? 'Sim' : 'Não',
      'Classificação': t.classificacao || '',
      'Observação Adicional': t.observacaoAdicional || '',
      'Observação': t.observacao || '',
      'Motivo Impedimento': t.motivoImpedimento || '',
      'Tickets Vinculados': t.ticketsVinculados || '',
      'Data Previsão': fmtD(t.dataPrevisao),

      // ── Datas Jira ─────────────────────────────────────────────
      'Data Criação': fmtD(t.createdAt),
      'Data Atualização': fmtD(t.updatedAt),
      'Data Resolução': fmtD(t.resolvedAt),
      'Due Date': fmtD(t.dueDate),
      'Data Aprovação EF/SR': fmtD(t.dataAprovacaoEfsr),
      'Data Início Atend. Plan.': fmtD(t.dataInicioAtendimentoPlanejada),
      'Data Início Atendimento': fmtD(t.dataInicioAtendimento),
      'Data Aprovação QA Plan.': fmtD(t.dataAprovacaoQaPlanejada),
      'Data Início Homolog. Plan.': fmtD(t.dataInicioHomologacaoPlanejada),
      'Data Início Homolog. Efetiva': fmtD(t.dataInicioHomologacaoEfetiva),
      'Data Fim Homolog. Plan.': fmtD(t.dataFimHomologacaoPlanejada),
      'Data Fim Homolog. Efetiva': fmtD(t.dataFimHomologacaoEfetiva),
      'Data Entrega Produção Prev.': fmtD(t.dataEntregaProducaoPrevista),
      'Data Fim Planejado': fmtD(t.dataFimPlanejado),

      // ── Datas SGT Interno ──────────────────────────────────────
      'Data Fim Desenvolvimento': fmtD(t.dataFimDesenvolvimento),
      'Data Fim Teste Interno': fmtD(t.dataFimTesteInterno),
      'Data Fim Teste QA': fmtD(t.dataFimTesteQa),
      'Data Fim Homologação': fmtD(t.dataFimHomologacao),
      'Data Conclusão (CPFL)': fmtD(t.dataConclusao),

      // ── Ciclos ─────────────────────────────────────────────────
      'Ciclos': Array.isArray(t.ciclos)
        ? t.ciclos.map(c => (typeof c === 'string' ? c : c?.nome || '')).filter(Boolean).join(', ')
        : (t.cicloId || ''),
      'Ciclo ID': t.cicloId || '',
    }));

    const HEADERS = [
      // ── Prioridades / visibilidade imediata ────────────────────
      'Issue_Key', 'Resumo', 'Status', 'Prioridade Interna',
      'Sistemas Impactados', 'Squad', 'Impedido', 'Classificação', 'Observação',
      'Data Fim Teste Interno', '% Conclusão', 'Aging (dias)',
      // ── Identificação ──────────────────────────────────────────
      'JIRA_ID', 'ISSUE_TYPE', 'ESCOPO', 'PROJECT_KEY', 'PROJECT_NAME',
      'Parent Key', 'Epic Key', 'Work Items Vinculados', 'URL Jira', 'Sync Batch',
      // ── Status ─────────────────────────────────────────────────
      'Status Category', 'Status Category Key', 'Resolução',
      '% Conclusão Teste Interno',
      // ── Responsáveis ───────────────────────────────────────────
      'Squad Principal', 'Grupo Suporte', 'Grupo Solucionador', 'Fila',
      'Assignee', 'Assignee Email', 'Reporter', 'Reporter Email', 'Criado Por',
      'Resp. Desenvolvimento', 'Resp. Teste Interno', 'Resp. Atual', 'Resp. Execução',
      // ── Classificação ──────────────────────────────────────────
      'Prioridade Jira', 'Natureza da Iniciativa', 'Torre de Atuação',
      'Empresa', 'Fornecedor', 'Fornecedor TI', 'Fornecedores (dropdown)',
      'Ambiente', 'Labels', 'Componentes',
      'Demanda Fast', 'Demanda Vulnerabilidade', 'Severidade',
      'Qtd. Reaberturas', 'Qtd. Comentários', 'Qtd. Subtarefas',
      // ── Estimativas ────────────────────────────────────────────
      'Estimativa Macro', 'Estimativa Macro Jira',
      'Estimativa Interna (h)', 'Estimativa Total',
      'Estimativa Horas (Jira)', 'Plan. Horas Demanda Fast',
      // ── Impedimento / Observações ──────────────────────────────
      'Motivo Impedimento', 'Observação Adicional', 'Tickets Vinculados',
      'Data Previsão',
      // ── Datas Jira ─────────────────────────────────────────────
      'Data Criação', 'Data Atualização', 'Data Resolução', 'Due Date',
      'Data Aprovação EF/SR', 'Data Início Atend. Plan.', 'Data Início Atendimento',
      'Data Aprovação QA Plan.', 'Data Início Homolog. Plan.', 'Data Início Homolog. Efetiva',
      'Data Fim Homolog. Plan.', 'Data Fim Homolog. Efetiva', 'Data Entrega Produção Prev.',
      'Data Fim Planejado',
      // ── Datas SGT Interno ──────────────────────────────────────
      'Data Fim Desenvolvimento', 'Data Fim Teste QA',
      'Data Fim Homologação', 'Data Conclusão (CPFL)',
      // ── Ciclos ─────────────────────────────────────────────────
      'Ciclos', 'Ciclo ID',
    ];

    // Criar worksheet
    const ws = XLSXUtils.json_to_sheet(data, { header: HEADERS });

    // Configurar largura das colunas
    ws['!cols'] = HEADERS.map(h => {
      if (['Resumo', 'Motivo Impedimento / Observação', 'Observação', 'Tickets Vinculados'].includes(h)) return { wch: 40 };
      if (['Issue_Key', 'JIRA_ID', 'PROJECT_KEY', 'Ciclo ID', 'Sync Batch'].includes(h)) return { wch: 16 };
      if (h.startsWith('Data')) return { wch: 20 };
      if (h === 'URL Jira') return { wch: 45 };
      return { wch: 22 };
    });

    // ── Sheet 2: Por Squad ───────────────────────────────────────────
    const SQUAD_COLS = [
      'Chave', 'Status', 'Resumo',
      'Grupo Solucionador', 'Severidade', 'Impedido', 'Motivo Impedimento',
      'Squad', 'Tickets Vinculados', 'Issue Type',
      'Estimativa Interna (h)', 'Data Fim Teste Interno', 'Ciclo',
      'Resp. Desenvolvimento', 'Resp. Teste Interno',
    ];

    const getSquadName = t =>
      t._resolvedSquad || t.squadPrincipal || stripNumericPrefix(t.grupoSuporte) || t.squad || '(Sem Squad)';

    const getCicloLabel = t => {
      if (Array.isArray(t.ciclos) && t.ciclos.length > 0)
        return t.ciclos.map(c => (typeof c === 'string' ? c : c?.nome || '')).filter(Boolean).join(', ');
      return t.cicloId || '';
    };

    // Build a key-map for child discovery
    const allTicketMap = new Map(sortedTickets.map(t => [t.issueKey || t.id, t]));

    // Depth-first traversal within each squad group
    // Group tickets by squad preserving input order
    const squadGroups = new Map(); // squadName → [ticket, ...]
    for (const t of sortedTickets) {
      const sn = getSquadName(t);
      if (!squadGroups.has(sn)) squadGroups.set(sn, []);
      squadGroups.get(sn).push(t);
    }

    // Sort squad groups alphabetically
    const sortedSquadNames = [...squadGroups.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR'));

    // Within each squad group, do depth-first traversal (parent → children)
    const buildSquadRow = (t, squadName) => [
      t.issueKey || t.id || '',
      t.status || '',
      t.summary || '',
      stripNumericPrefix(t.grupoSolucionador || t.grupoSuporte || '') || '',
      t.severidade || '',
      t.impedimento ? 'Sim' : 'Não',
      t.observacaoAdicional || t.motivoImpedimento || '',
      squadName,
      t.ticketsVinculados || '',
      t.issueType || '',
      t.estimativaInterna != null ? t.estimativaInterna : '',
      fmtD(t.dataFimTesteInterno),
      getCicloLabel(t),
      t.responsavelDesenvolvimento || '',
      t.responsavelTesteInterno || '',
    ];

    const visitHierarchical = (ticketsInGroup, squadName) => {
      const keySet = new Set(ticketsInGroup.map(t => t.issueKey || t.id));
      const rows = [];
      // find roots (no parent in this group)
      const roots = ticketsInGroup.filter(t => {
        const pk = t.parentKey || t.parent?.key;
        return !pk || !keySet.has(pk);
      });
      const addNode = (t) => {
        rows.push(buildSquadRow(t, squadName));
        // find children from the FULL ticket list (not just same group)
        const children = sortedTickets.filter(c => {
          const pk = c.parentKey || c.parent?.key;
          return pk === (t.issueKey || t.id) && getSquadName(c) === squadName;
        });
        children.forEach(addNode);
      };
      roots.forEach(addNode);
      // add any tickets not yet captured (orphan children)
      const added = new Set(rows.map(r => r[0])); // r[0] = Chave
      ticketsInGroup.filter(t => !added.has(t.issueKey || t.id)).forEach(t => rows.push(buildSquadRow(t, squadName)));
      return rows;
    };

    // Build rows with group headers
    const squadRows = [SQUAD_COLS]; // header row first

    for (const squadName of sortedSquadNames) {
      const group = squadGroups.get(squadName) || [];
      // separator / group header row
      squadRows.push([`▶ ${squadName}`, '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
      visitHierarchical(group, squadName).forEach(r => squadRows.push(r));
    }

    // aoa_to_sheet: array of arrays
    const ws2 = XLSXUtils.aoa_to_sheet(squadRows);

    // Column widths for sheet 2
    ws2['!cols'] = [
      { wch: 14 }, // Chave
      { wch: 22 }, // Status
      { wch: 50 }, // Resumo
      { wch: 30 }, // Grupo Solucionador
      { wch: 14 }, // Severidade
      { wch: 10 }, // Impedido
      { wch: 35 }, // Motivo Impedimento
      { wch: 20 }, // Squad
      { wch: 30 }, // Tickets Vinculados
      { wch: 16 }, // Issue Type
      { wch: 18 }, // Estimativa Interna
      { wch: 20 }, // Data Fim Teste Interno
      { wch: 20 }, // Ciclo
      { wch: 30 }, // Resp. Desenvolvimento
      { wch: 30 }, // Resp. Teste Interno
    ];

    // ── Aba Report ──────────────────────────────────────────────────────────
    const reportHeader = ['Issue Key', 'Resumo', 'Status', 'Comentário Atual'];
    const reportRows = tickets.map(t => {
      const squad  = t.squadPrincipal || t._resolvedSquad || (t.grupoSuporte ? t.grupoSuporte.replace(/^\d+\s*-\s*/, '').trim() : '') || '';
      const pct    = t.percentualConclusao != null ? `${t.percentualConclusao}%` : '';
      const pctT   = t.percentualConclusaoTesteInterno != null ? `${t.percentualConclusaoTesteInterno}%` : '';
      const imp    = t.impedimento === true ? 'Sim' : 'Não';
      const motivo = t.motivoImpedimento || t.observacaoAdicional || t.observacao || '';
      const fmtDt = v => { if (!v) return ''; const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v); };
      const LB = '\n';
      const comentario =
        `Ticket: ${t.issueKey || ''}` + LB +
        `Resumo: ${t.summary || ''}` + LB +
        `Squad: ${squad}` + LB +
        `% Conclusão Desenvolvimento: ${pct}` + LB +
        `% Teste Interno: ${pctT}` + LB +
        `Data Fim Teste Interno: ${fmtDt(t.dataFimTesteInterno)}` + LB +
        `Impedida: ${imp}` + LB +
        `Motivo / Observação: ${motivo}`;
      return [t.issueKey || '', t.summary || '', t.status || '', comentario];
    });
    const wsReport = XLSXUtils.aoa_to_sheet([reportHeader, ...reportRows]);
    wsReport['!cols'] = [{ wch: 16 }, { wch: 50 }, { wch: 24 }, { wch: 80 }];
    // Aplicar wrap text em todas as células da coluna Comentário Atual (col D)
    const rng = XLSXUtils.decode_range(wsReport['!ref'] || 'A1');
    for (let R = rng.s.r + 1; R <= rng.e.r; R++) {
      const addr = XLSXUtils.encode_cell({ r: R, c: 3 });
      if (wsReport[addr]) wsReport[addr].s = { alignment: { wrapText: true, vertical: 'top' } };
    }

    // Criar workbook
    const wb = XLSXUtils.book_new();
    XLSXUtils.book_append_sheet(wb, ws, 'Tickets');
    XLSXUtils.book_append_sheet(wb, ws2, 'Por Squad');
    XLSXUtils.book_append_sheet(wb, wsReport, 'Report');

    // Exportar arquivo
    writeFile(wb, filename);
  }).catch(err => {
    console.error('Erro ao exportar XLSX:', err);
    alert('Erro ao exportar arquivo');
  });
}

function formatDateForExport(dateStr) {
  if (!dateStr) return '';
  const s = String(dateStr);
  // Converte yyyy-mm-dd ou yyyy-mm-ddTHH... para dd/mm/yyyy
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}

function fmtDateShort(val) {
  if (!val) return null;
  const s = String(val);
  // ISO yyyy-mm-dd or yyyy-mm-ddTHH...
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}

export function TicketRow({ ticket, cicloId, ciclos, onMoveToCiclo, onMoveToBacklog, onTicketClick, dateField, showEstimativa = true, allTickets = [], level = 0, alwaysExpanded = false, defaultExpanded = false, showIaMode = false }) {
  const [open, setOpen] = useState(false);
  const [expandChildren, setExpandChildren] = useState(defaultExpanded);
  const em = ESCOPO_META[ticket.escopo] || { color: '#6b7280', short: (ticket.escopo || '?').slice(0, 4) };
  const sc = getStatusColor(ticket.status);
  const tkey = ticket.issueKey || ticket.id;

  const childTickets = useMemo(() => {
    if (!allTickets || allTickets.length === 0) return [];
    return allTickets.filter(t => {
      const parentKey = t.parentKey || t.parent?.key;
      return parentKey === tkey;
    });
  }, [allTickets, tkey]);

  const hasChildren = childTickets.length > 0;

  // alwaysExpanded: children sempre visíveis (modo CICLOS tab)
  const showChildren = alwaysExpanded ? hasChildren : (hasChildren && expandChildren);

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', paddingLeft: `${14 + level * 20}px`, borderRadius: 6, background: level > 0 ? 'rgba(99,102,241,0.04)' : 'var(--color-surface)', border: '1px solid var(--gray-4)', marginBottom: 3 }}>
        {hasChildren && !alwaysExpanded ? (
          <button
            onClick={() => setExpandChildren(!expandChildren)}
            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', color: 'var(--indigo-9)', flexShrink: 0 }}
            title={expandChildren ? 'Colapsar filhos' : 'Expandir filhos'}
          >
            {expandChildren ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : (
          <div style={{ width: 14, flexShrink: 0 }} />
        )}
        <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 5px', borderRadius: 4, background: em.color, color: '#fff', flexShrink: 0, minWidth: 34, textAlign: 'center' }}>{em.short}</span>
        {ticket.issueType && (
          <span style={{ fontSize: 9, fontWeight: 600, padding: '2px 6px', borderRadius: 3, background: 'rgba(107,114,128,0.2)', color: 'var(--gray-11)', flexShrink: 0, whiteSpace: 'nowrap' }} title={`Tipo: ${ticket.issueType}`}>
            {ticket.issueType}
          </span>
        )}
        {level > 0 && <span style={{ fontSize: 9, color: 'var(--gray-8)', flexShrink: 0 }}>↳</span>}
      <button
        onClick={() => onTicketClick && onTicketClick(ticket)}
        title="Ver detalhes"
        style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-9)', flexShrink: 0, minWidth: 88, fontFamily: 'monospace', background: 'none', border: 'none', cursor: 'pointer', padding: 0, textDecoration: 'underline', textUnderlineOffset: 2 }}
      >
        {tkey}
      </button>
      <span style={{ flex: 1, fontSize: 13, color: 'var(--gray-12)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={ticket.summary}>{ticket.summary || '(sem titulo)'}</span>
      {!showIaMode && (() => {
        const pm = getPriorityMeta(ticket.prioridadeInterna);
        if (!pm) return null;
        const Icon = pm.iconType === 'flame' ? Flame : pm.iconType === 'up' ? ArrowUp : pm.iconType === 'minus' ? Minus : ArrowDown;
        return (
          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 6, background: pm.bg, color: pm.color, border: `1px solid ${pm.border}`, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap' }} title={`Prioridade: ${ticket.prioridadeInterna}`}>
            <Icon size={11} />{pm.label}
          </span>
        );
      })()}
      {ticket.impedimento && (
        <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 6, background: 'rgba(251,191,36,0.15)', color: '#fbbf24', border: '1px solid rgba(251,191,36,0.4)', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap' }} title="Ticket impedido">
          <AlertCircle size={13} />
        </span>
      )}
      {ticket.ticketsVinculados && String(ticket.ticketsVinculados).trim() !== '' && (
        <span
          title={`Tickets vinculados: ${ticket.ticketsVinculados}`}
          style={{ fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 6, background: 'rgba(6,182,212,0.15)', color: '#22d3ee', border: '1px solid rgba(6,182,212,0.4)', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap' }}
        >
          <Link2 size={13} />
        </span>
      )}
      {!showIaMode && ticket.pacote && String(ticket.pacote).trim() !== '' && (
        <span
          title={`Pacote (Release): ${ticket.pacote}`}
          style={{ fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 6, background: 'rgba(99,102,241,0.15)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.4)', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap', maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          <Package size={12} style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{String(ticket.pacote).replace(/Pacote\s+/i, '')}</span>
        </span>
      )}
      {!showIaMode && (() => {
        const pct = ticket.percentualConclusao != null && ticket.percentualConclusao !== ''
          ? Math.min(100, Math.max(0, Number(ticket.percentualConclusao)))
          : 0;
        const pctColor = pct >= 100 ? '#4ade80' : pct >= 75 ? '#22d3ee' : pct >= 40 ? '#fbbf24' : '#f87171';
        return (
          <span
            title={`% Conclusão: ${pct}%`}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 5,
              fontSize: 11, fontWeight: 700,
              padding: '2px 8px', borderRadius: 12,
              background: pctColor + '22', color: pctColor,
              border: `1px solid ${pctColor}55`,
              flexShrink: 0, whiteSpace: 'nowrap', minWidth: 46, justifyContent: 'center',
            }}
          >
            {pct}%
          </span>
        );
      })()}
      {!showIaMode && ticket.percentualConclusaoTesteInterno != null && ticket.percentualConclusaoTesteInterno !== '' && (() => {
        const pT = Math.min(100, Math.max(0, Number(ticket.percentualConclusaoTesteInterno)));
        const cT = pT >= 100 ? '#4ade80' : pT >= 75 ? '#22d3ee' : pT >= 40 ? '#fbbf24' : '#f87171';
        return (
          <span
            title={`% Conclusão Teste Interno: ${pT}%`}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 5,
              fontSize: 11, fontWeight: 700,
              padding: '2px 8px', borderRadius: 12,
              background: cT + '11', color: cT,
              border: `1px dashed ${cT}66`,
              flexShrink: 0, whiteSpace: 'nowrap', minWidth: 50, justifyContent: 'center',
            }}
          >
            T:{pT}%
          </span>
        );
      })()}
      <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 12, background: sc + '22', color: sc, flexShrink: 0, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ticket.status || 'Sem status'}</span>
      {(() => {
        const squadName = ticket._resolvedSquad || ticket.squadPrincipal || stripNumericPrefix(ticket.grupoSuporte) || ticket.squad || null;
        if (!squadName) return null;
        return (
          <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 12, background: 'rgba(16,185,129,0.12)', color: '#6ee7b7', border: '1px solid rgba(16,185,129,0.3)', flexShrink: 0, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={squadName}>
            {squadName}
          </span>
        );
      })()}
      {showIaMode && ticket.iaAnaliseIA && (
        <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 12, background: 'rgba(99,102,241,0.18)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.4)', flexShrink: 0, whiteSpace: 'nowrap' }} title={'Analise IA: ' + ticket.iaAnaliseIA}>
          🤖 {ticket.iaAnaliseIA}
        </span>
      )}
      {showIaMode && ticket.estimativaInterna != null && (
        <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 12, background: 'rgba(107,114,128,0.18)', color: '#d1d5db', border: '1px solid rgba(107,114,128,0.4)', flexShrink: 0, whiteSpace: 'nowrap' }} title={'Esforco Manual: ' + ticket.estimativaInterna + 'h'}>
          ⚒ {ticket.estimativaInterna}h
        </span>
      )}
      {showIaMode && ticket.iaEsforcoComIA != null && (
        <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 12, background: 'rgba(74,222,128,0.18)', color: '#4ade80', border: '1px solid rgba(74,222,128,0.4)', flexShrink: 0, whiteSpace: 'nowrap' }} title={'Esforco IA: ' + ticket.iaEsforcoComIA + 'h'}>
          🧠 {ticket.iaEsforcoComIA}h
        </span>
      )}
      {showIaMode && Number(ticket.estimativaInterna) > 0 && ticket.iaEsforcoComIA != null && (() => {
        const ef = ((Number(ticket.estimativaInterna) - Number(ticket.iaEsforcoComIA)) / Number(ticket.estimativaInterna)) * 100;
        const efColor = ef >= 50 ? '#4ade80' : ef >= 20 ? '#fbbf24' : '#f87171';
        return (
          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 12, background: efColor + '22', color: efColor, border: '1px solid ' + efColor + '55', flexShrink: 0, whiteSpace: 'nowrap' }} title={'Eficiencia: ' + ef.toFixed(1) + '%'}>
            ⚡ {ef.toFixed(0)}%
          </span>
        );
      })()}
      {!showIaMode && showEstimativa && ticket.estimativaInterna && (
        <span
          title={'Estimativa interna: ' + ticket.estimativaInterna}
          style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 12, background: 'rgba(99,102,241,0.15)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.35)', flexShrink: 0, whiteSpace: 'nowrap' }}
        >
          ⏱ {ticket.estimativaInterna}
        </span>
      )}
      {dateField && dateField !== 'none' && (() => {
        const dateVal = ticket[dateField];
        const label = DATE_FIELD_OPTIONS.find(o => o.value === dateField)?.label || dateField;
        return (
          <span
            title={`${label}: ${dateVal || '—'}`}
            style={{
              display: 'flex', alignItems: 'center', gap: 3,
              fontSize: 11, fontWeight: 600,
              padding: '2px 8px', borderRadius: 12,
              background: dateVal ? 'rgba(251,191,36,0.12)' : 'rgba(107,114,128,0.1)',
              color: dateVal ? '#fbbf24' : 'var(--gray-8)',
              border: `1px solid ${dateVal ? 'rgba(251,191,36,0.35)' : 'var(--gray-5)'}`,
              flexShrink: 0, whiteSpace: 'nowrap',
            }}
          >
            <Calendar size={10} />
            {fmtDateShort(dateVal) || '—'}
          </span>
        );
      })()}
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <button
          onClick={() => setOpen(!open)}
          style={{ background: 'none', border: '1px solid var(--gray-5)', borderRadius: 6, padding: '3px 7px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 3, color: 'var(--gray-11)', fontSize: 12 }}
        >
          <MoveRight size={12} />
        </button>
        {open && (
          <div
            onMouseLeave={() => setOpen(false)}
            style={{ position: 'absolute', right: 0, top: '110%', zIndex: 200, background: 'var(--color-panel-solid)', border: '1px solid var(--gray-5)', borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,.3)', minWidth: 175, overflow: 'hidden' }}
          >
            <div style={{ padding: '5px 10px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', borderBottom: '1px solid var(--gray-4)', textTransform: 'uppercase' }}>Mover para</div>
            {cicloId && (
              <div
                onClick={() => { onMoveToBacklog(); setOpen(false); }}
                style={{ padding: '7px 12px', cursor: 'pointer', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--gray-3)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <MoveLeft size={12} /> Backlog
              </div>
            )}
            {ciclos.filter(c => c.id !== cicloId).map(c => (
              <div
                key={c.id}
                onClick={() => { onMoveToCiclo(c.id); setOpen(false); }}
                style={{ padding: '7px 12px', cursor: 'pointer', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--gray-3)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <MoveRight size={12} /> {c.nome}
              </div>
            ))}
          </div>
        )}
      </div>
      </div>

      {showChildren && (
        <div>
          {childTickets.map(childTicket => (
            <TicketRow
              key={childTicket.issueKey || childTicket.id}
              ticket={childTicket}
              cicloId={cicloId}
              ciclos={ciclos}
              onMoveToCiclo={onMoveToCiclo}
              onMoveToBacklog={onMoveToBacklog}
              onTicketClick={onTicketClick}
              dateField={dateField}
              showEstimativa={showEstimativa}
              allTickets={allTickets}
              level={level + 1}
              alwaysExpanded={alwaysExpanded}
              defaultExpanded={defaultExpanded}
              showIaMode={showIaMode}
            />
          ))}
        </div>
      )}
    </>
  );
}

// ── Workflow status order per escopo ─────────────────────────────────────────
const WORKFLOW_STATUS_ORDER_DEMANDA = [
  'Aguardando Aprovação Gestor Imediato',
  'Escrita de Requerimento',
  'Validação Comitê',
  'Aguardando Solicitante',
  'Detalhamento de Requisitos',
  'Aguardando Profissional de TI',
  'Aguardando Demanda/Projeto',
  'Revisão de Requisitos de Projeto',
  'Análise e T-Shirt',
  'Aguardando Análise Técnica',
  'Aguardando Aprovação T-Shirt',
  'Planejamento',
  'Aprovação de Planejamento',
  'Aguardando Planejamento',
  'Em Execução',
  'Em Teste',
  'Em homologação',
  'Revisão de homologação',
  'Etapa de KT',
  'Aguardando Mudança',
  'Concluída',
];
const WORKFLOW_STATUS_ORDER_FAST = [
  'Aguardando Atendimento',
  'Em Atendimento',
  'Resolvido',
  'Reaberto',
  'Fechada',
  'Canceled',
  'Aprovação Demanda Fast',
  'Aguardando Aprovação Gestor',
  'Aguardando Aprovação Tecnica',
  'Aguardando Aprovação Adicional',
  'Aprovado',
  'Reprovado',
  'Agendado',
  'Aguardando Compra',
  'Aguardando Validação',
  'Aguardando Problema',
  'Aguardando Mudança',
  'Aguardando Fornecedor',
  'Aguardando Solicitante',
];
const WORKFLOW_STATUS_ORDER_PROBLEMAS = [
  'Aguardando RCA',
  'Aguardando Aprovação Líder de Torre',
  'Aguardando Aprovação Ger. Problema',
  'Solução Rejeitada',
  'Aguardando Planejamento',
  'Aguardando Execução',
  'Em Execução',
  'Aguardando Demanda/Projeto',
  'Em Monitoramento',
  'Fechado',
  'Cancelado',
  'RCA em Desenvolvimento',
  'Aguardando Aprovação Técnica RCA',
  'Aguardando Aprovação Governança RCA',
  'Resolvido',
  'Em Planejamento',
  'Aguardando Aprovação Técnica',
  'Aguardando Aprovação Governança',
  'Aguardando Demanda',
];

// Normalize status for accent-insensitive matching
function normStatus(s) {
  return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
}

function getWorkflowStatusOrder(escopos) {
  // Build a merged ordered list based on selected escopos
  const seen = new Set();
  const order = [];
  const addList = (list) => { list.forEach(s => { const n = normStatus(s); if (!seen.has(n)) { seen.add(n); order.push(s); } }); };
  if (!escopos || escopos.size === 0) return [];
  if (escopos.has('DEMANDA')) addList(WORKFLOW_STATUS_ORDER_DEMANDA);
  if (escopos.has('DEMANDA FAST')) addList(WORKFLOW_STATUS_ORDER_FAST);
  if (escopos.has('PROBLEMAS')) addList(WORKFLOW_STATUS_ORDER_PROBLEMAS);
  if (escopos.has('INCIDENTE')) addList(WORKFLOW_STATUS_ORDER_FAST); // INCIDENTE shares FAST order
  return order;
}

/**
 * WorkflowStatusSection — mirrors CicloSection but groups by a status value
 */
export function WorkflowStatusSection({ statusName, tickets, onTicketClick, dateField, showEstimativa = true, allTickets = [], showIaMode = false }) {
  const [collapsed, setCollapsed] = useState(false);
  const sc = getStatusColor(statusName);

  return (
    <div style={{ marginBottom: 14 }}>
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '9px 13px', background: 'var(--gray-3)',
          borderRadius: collapsed ? 8 : '8px 8px 0 0',
          border: '1px solid var(--gray-5)',
          borderBottom: collapsed ? '1px solid var(--gray-5)' : 'none',
          cursor: 'pointer', userSelect: 'none',
        }}
        onClick={() => setCollapsed(v => !v)}
      >
        <span style={{ color: 'var(--gray-9)', display: 'flex' }}>
          {collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
        </span>
        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-12)' }}>{statusName}</span>
        <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 12, background: sc + '22', color: sc, border: `1px solid ${sc}55`, flexShrink: 0 }}>
          {tickets.length} {tickets.length === 1 ? 'ticket' : 'tickets'}
        </span>
        {showEstimativa && (() => {
          const total = tickets.reduce((acc, t) => acc + (Number(t.estimativaInterna) || 0), 0);
          if (!total) return null;
          return (
            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 9px', borderRadius: 10, background: 'rgba(99,102,241,0.15)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.3)', marginLeft: 2 }}>
              ⏱ {total}h
            </span>
          );
        })()}
      </div>
      {!collapsed && (
        <div style={{ border: '1px solid var(--gray-5)', borderTop: 'none', borderRadius: '0 0 8px 8px', padding: '8px 10px', background: 'var(--color-background)' }}>
          {(() => {
            const ticketKeySet = new Set(tickets.map(t => t.issueKey || t.id));
            const rootTickets = tickets.filter(t => {
              const parentKey = t.parentKey || t.parent?.key;
              return !parentKey || !ticketKeySet.has(parentKey);
            });
            return rootTickets.map(t => (
              <TicketRow
                key={t.issueKey || t.id}
                ticket={t}
                cicloId={null}
                ciclos={[]}
                onMoveToCiclo={() => {}}
                onMoveToBacklog={() => {}}
                onTicketClick={onTicketClick}
                dateField={dateField}
                showEstimativa={showEstimativa}
                allTickets={tickets}
                level={0}
                showIaMode={showIaMode}
              />
            ));
          })()}
        </div>
      )}
    </div>
  );
}

/**
 * WorkflowTab — renders all filteredTickets grouped by status following workflow order.
 * When no escopo is selected, shows a single BACKLOG group.
 */
export function WorkflowTab({ filteredTickets, escopoFilter, onTicketClick, dateField, showEstimativa = true, showIaStats = false, showIaMode = false, onToggleIaMode }) {
  const [internalIaMode, setInternalIaMode] = useState(false);
  const [iaFilter, setIaFilter] = useState(null);
  const iaMode = onToggleIaMode !== undefined ? showIaMode : internalIaMode;
  const toggleIaMode = onToggleIaMode || (() => setInternalIaMode(v => !v));
  const hasEscopoFilter = escopoFilter && escopoFilter.size > 0;

  const hasEstimativaInterna = (t) => {
    const v = t.estimativaInterna;
    return v !== null && v !== undefined && String(v).trim() !== '';
  };
  const hasEsforcoComIA = (t) => {
    const v = t.iaEsforcoComIA;
    return v !== null && v !== undefined && String(v).trim() !== '';
  };
  const hasSubStatusMatch = (t, fieldKey, val) => {
    const v = t[fieldKey];
    if (val === null) return !v || String(v).trim() === '';
    return String(v ? v : '') === val;
  };

  const filteredByIa = useMemo(() => {
    if (!iaFilter) return filteredTickets;
    const src = filteredTickets;
    if (iaFilter.type === 'kpi') {
      if (iaFilter.kind === 'esforcoManual') return src.filter(hasEstimativaInterna);
      if (iaFilter.kind === 'esforcoIA') return src.filter(hasEsforcoComIA);
    }
    if (iaFilter.type === 'subStatus') {
      return src.filter(t => hasSubStatusMatch(t, iaFilter.key, iaFilter.val));
    }
    return src;
  }, [filteredTickets, iaFilter]);

  const toggleIaFilter = (newFilter) => {
    setIaFilter(prev => {
      if (!newFilter) return null;
      if (prev && prev.type === newFilter.type) {
        const same = prev.type === 'kpi'
          ? prev.kind === newFilter.kind
          : prev.key === newFilter.key && prev.val === newFilter.val;
        if (same) return null;
      }
      return newFilter;
    });
  };
  const isKpiActive = (kind) => !!(iaFilter && iaFilter.type === 'kpi' && iaFilter.kind === kind);
  const isSubActive = (k, v) => !!(iaFilter && iaFilter.type === 'subStatus' && iaFilter.key === k && iaFilter.val === v);
  const countComEstimativa = filteredTickets.filter(hasEstimativaInterna).length;
  const countComEsforcoIA = filteredTickets.filter(hasEsforcoComIA).length;

  const groups = useMemo(() => {
    const src = filteredByIa;
    if (!hasEscopoFilter) {
      return [{ statusName: 'BACKLOG', tickets: src }];
    }
    const order = getWorkflowStatusOrder(escopoFilter);
    const orderIndex = {};
    order.forEach((s, i) => { orderIndex[normStatus(s)] = i; });
    const map = new Map();
    src.forEach(t => {
      const s = t.status ? t.status : '(sem status)';
      if (!map.has(s)) map.set(s, []);
      map.get(s).push(t);
    });
    const entries2 = [...map.entries()];
    entries2.sort(([a], [b]) => {
      const oa = orderIndex[normStatus(a)] !== undefined ? orderIndex[normStatus(a)] : order.length;
      const ob = orderIndex[normStatus(b)] !== undefined ? orderIndex[normStatus(b)] : order.length;
      if (oa !== ob) return oa - ob;
      return a.localeCompare(b, 'pt-BR');
    });
    return entries2.map(([statusName, tickets]) => ({ statusName, tickets }));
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

  return (
    <div>
      {/* ── IA stats header ── */}
      {showIaStats && (
        <div style={{ marginBottom: 18 }}>
          {/* Toolbar with IA mode toggle */}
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
              🤖 {iaMode ? 'Modo IA ativo' : 'Modo IA'}
            </button>
            {iaMode && (
              <span style={{ fontSize: 11, color: 'var(--gray-8)', fontStyle: 'italic' }}>
                Exibindo: Analise IA, Esforco Manual, Esforco IA, Eficiencia — ocultando: Prioridade, Pacote, % Conclusao, % Teste Interno
              </span>
            )}
          </div>
          {/* Filter active indicator */}
          {iaFilter && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, padding: '6px 12px', borderRadius: 8, background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.3)' }}>
              <span style={{ fontSize: 12, color: 'var(--indigo-11)', fontWeight: 700 }}>Filtro IA:</span>
              <span style={{ fontSize: 12, color: 'var(--gray-12)' }}>{filteredByIa.length} de {filteredTickets.length} tickets</span>
              <button type="button" onClick={() => setIaFilter(null)} style={{ marginLeft: 'auto', fontSize: 11, padding: '2px 8px', borderRadius: 6, border: '1px solid rgba(239,68,68,0.5)', background: 'rgba(239,68,68,0.12)', color: '#f87171', cursor: 'pointer', fontWeight: 600 }}>Limpar</button>
            </div>
          )}
          {/* Big number KPI row */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            {/* Total tickets — clicavel, limpa filtro */}
            <div onClick={() => setIaFilter(null)} style={{ padding: '12px 18px', borderRadius: 10, background: 'var(--gray-2)', border: !iaFilter ? '2px solid #a5b4fc' : '1px solid var(--gray-5)', minWidth: 110, cursor: 'pointer', transition: 'all 0.15s' }}>
              <div style={{ fontSize: 36, fontWeight: 900, lineHeight: 1, color: 'var(--gray-12)' }}>{filteredTickets.length}</div>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-9)', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 4 }}>Total Tickets</div>
            </div>
            {/* Com Esforco Manual — clicavel */}
            <div onClick={() => toggleIaFilter({ type: 'kpi', kind: 'esforcoManual' })} style={{ padding: '12px 18px', borderRadius: 10, background: 'rgba(107,114,128,0.1)', border: isKpiActive('esforcoManual') ? '2px solid #d1d5db' : '1px solid rgba(107,114,128,0.3)', minWidth: 110, cursor: 'pointer', transition: 'all 0.15s' }}>
              <div style={{ fontSize: 36, fontWeight: 900, lineHeight: 1, color: '#d1d5db' }}>{countComEstimativa}</div>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-9)', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 4 }}>Com Esforco Manual</div>
            </div>
            {/* Com Esforco IA — clicavel */}
            <div onClick={() => toggleIaFilter({ type: 'kpi', kind: 'esforcoIA' })} style={{ padding: '12px 18px', borderRadius: 10, background: 'rgba(74,222,128,0.1)', border: isKpiActive('esforcoIA') ? '2px solid #4ade80' : '1px solid rgba(74,222,128,0.3)', minWidth: 110, cursor: 'pointer', transition: 'all 0.15s' }}>
              <div style={{ fontSize: 36, fontWeight: 900, lineHeight: 1, color: '#4ade80' }}>{countComEsforcoIA}</div>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-9)', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 4 }}>Com Esforco IA</div>
            </div>
            {/* Totais de horas (nao clicavel) */}
            <div style={{ padding: '12px 18px', borderRadius: 10, background: 'rgba(107,114,128,0.07)', border: '1px solid rgba(107,114,128,0.2)', minWidth: 110 }}>
              <div style={{ fontSize: 36, fontWeight: 900, lineHeight: 1, color: '#d1d5db' }}>{totalEsforcoManual ? totalEsforcoManual : '—'}</div>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-9)', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 4 }}>Esforco Manual (h)</div>
            </div>
            <div style={{ padding: '12px 18px', borderRadius: 10, background: 'rgba(74,222,128,0.07)', border: '1px solid rgba(74,222,128,0.2)', minWidth: 110 }}>
              <div style={{ fontSize: 36, fontWeight: 900, lineHeight: 1, color: '#4ade80' }}>{totalEsforcoIA ? totalEsforcoIA : '—'}</div>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-9)', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 4 }}>Esforco IA (h)</div>
            </div>
            {/* Eficiencia global */}
            {eficienciaGlobal != null && (
              <div style={{ padding: '12px 18px', borderRadius: 10, background: eficienciaGlobal >= 50 ? 'rgba(74,222,128,0.1)' : 'rgba(251,191,36,0.1)', border: '1px solid ' + (eficienciaGlobal >= 50 ? 'rgba(74,222,128,0.3)' : 'rgba(251,191,36,0.3)'), minWidth: 110 }}>
                <div style={{ fontSize: 36, fontWeight: 900, lineHeight: 1, color: eficienciaGlobal >= 50 ? '#4ade80' : '#fbbf24' }}>{eficienciaGlobal.toFixed(0)}%</div>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-9)', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 4 }}>Eficiencia</div>
              </div>
            )}
          </div>
          {/* Sub-status breakdown — clicavel */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {iaSubFields.map(({ key, label, color }) => {
              const rawCounts = filteredTickets.reduce((acc, t) => {
                const v = t[key] ? String(t[key]) : null;
                if (v) acc[v] = (acc[v] || 0) + 1;
                return acc;
              }, {});
              const entries = Object.entries(rawCounts).sort((a, b) => b[1] - a[1]);
              const total = filteredTickets.length;
              const naoInformadoCnt = filteredTickets.filter(t => !t[key] || String(t[key]).trim() === '').length;
              const isCardActive = !!(iaFilter && iaFilter.type === 'subStatus' && iaFilter.key === key);
              return (
                <div key={key} style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--gray-2)', border: isCardActive ? '2px solid ' + color : '1px solid var(--gray-5)', minWidth: 150 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>{label}</div>
                  {entries.length === 0 && naoInformadoCnt === total
                    ? <div style={{ fontSize: 12, color: 'var(--gray-7)' }}>Sem dados</div>
                    : entries.map(([val, cnt]) => {
                        const active = isSubActive(key, val);
                        return (
                          <div key={val} onClick={() => toggleIaFilter({ type: 'subStatus', key, val })} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3, cursor: 'pointer', padding: '2px 4px', borderRadius: 4, background: active ? color + '22' : 'transparent', outline: active ? '1px solid ' + color + '55' : 'none' }}>
                            <div style={{ flex: 1, fontSize: 11, color: active ? 'var(--gray-12)' : 'var(--gray-10)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: active ? 700 : 400 }}>{val}</div>
                            <span style={{ fontSize: 12, fontWeight: 700, color, flexShrink: 0 }}>{cnt}</span>
                            <span style={{ fontSize: 10, color: 'var(--gray-8)', flexShrink: 0 }}>({Math.round(cnt * 100 / total)}%)</span>
                          </div>
                        );
                      })
                  }
                  {naoInformadoCnt > 0 && (
                    <div onClick={() => toggleIaFilter({ type: 'subStatus', key, val: null })} style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, paddingTop: 4, borderTop: '1px dashed var(--gray-5)', cursor: 'pointer', padding: '2px 4px', borderRadius: 4, background: isSubActive(key, null) ? 'rgba(107,114,128,0.15)' : 'transparent' }}>
                      <div style={{ flex: 1, fontSize: 11, color: 'var(--gray-8)', fontStyle: 'italic', fontWeight: isSubActive(key, null) ? 700 : 400 }}>Nao informado</div>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-9)', flexShrink: 0 }}>{naoInformadoCnt}</span>
                      <span style={{ fontSize: 10, color: 'var(--gray-8)', flexShrink: 0 }}>({Math.round(naoInformadoCnt * 100 / total)}%)</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {groups.map(g => (
        <WorkflowStatusSection
          key={g.statusName}
          statusName={g.statusName}
          tickets={g.tickets}
          onTicketClick={onTicketClick}
          dateField={dateField}
          showEstimativa={showEstimativa}
          allTickets={filteredByIa}
          showIaMode={iaMode}
        />
      ))}
    </div>
  );
}


export function CicloSection({ ciclo, tickets, allCiclos, allTickets = [], onMoveToCiclo, onMoveToBacklog, onTicketClick, dateField, showEstimativa = true }) {
  const [collapsed, setCollapsed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editNome, setEditNome] = useState(ciclo.nome);
  const [editInicio, setEditInicio] = useState(ciclo.dataInicio || '');
  const [editFim, setEditFim] = useState(ciclo.dataFim || '');
  const meta = CICLO_STATUS_META[ciclo.status] || CICLO_STATUS_META.planejamento;

  const saveEdit = async () => {
    if (!editNome.trim()) return;
    await updateCiclo(ciclo.id, { nome: editNome.trim(), dataInicio: editInicio || null, dataFim: editFim || null });
    setEditing(false);
  };

  const handleDelete = async () => {
    if (!window.confirm('Excluir "' + ciclo.nome + '"? Tickets voltarao ao Backlog.')) return;
    if ((ciclo.ticketKeys || []).length) await updateCiclo(ciclo.id, { ticketKeys: [] });
    await deleteCiclo(ciclo.id);
  };

  return (
    <div style={{ marginBottom: 14 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 13px', background: 'var(--gray-3)', borderRadius: collapsed ? 8 : '8px 8px 0 0', border: '1px solid var(--gray-5)', borderBottom: collapsed ? '1px solid var(--gray-5)' : 'none', userSelect: 'none' }}>
        <span onClick={() => setCollapsed(!collapsed)} style={{ cursor: 'pointer', color: 'var(--gray-9)', display: 'flex' }}>
          {collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
        </span>
        {editing ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flex: 1, flexWrap: 'wrap' }}>
            <input
              value={editNome}
              onChange={e => setEditNome(e.target.value)}
              autoFocus
              onKeyDown={e => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditing(false); }}
              style={{ fontSize: 14, fontWeight: 700, background: 'var(--gray-1)', border: '1px solid var(--accent-8)', borderRadius: 4, padding: '2px 8px', color: 'var(--gray-12)', minWidth: 130 }}
            />
            <input type="date" value={editInicio} onChange={e => setEditInicio(e.target.value)} style={{ fontSize: 12, background: 'var(--gray-1)', border: '1px solid var(--gray-5)', borderRadius: 4, padding: '2px 5px', color: 'var(--gray-12)' }} />
            <span style={{ fontSize: 12, color: 'var(--gray-9)' }}>ate</span>
            <input type="date" value={editFim} onChange={e => setEditFim(e.target.value)} style={{ fontSize: 12, background: 'var(--gray-1)', border: '1px solid var(--gray-5)', borderRadius: 4, padding: '2px 5px', color: 'var(--gray-12)' }} />
            <button onClick={saveEdit} style={{ padding: '3px 10px', background: 'var(--accent-9)', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', fontSize: 12 }}>Salvar</button>
            <button onClick={() => setEditing(false)} style={{ padding: '3px 10px', background: 'var(--gray-5)', color: 'var(--gray-12)', border: 'none', borderRadius: 4, cursor: 'pointer', fontSize: 12 }}>Cancelar</button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, cursor: 'pointer' }} onClick={() => setCollapsed(!collapsed)}>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-12)' }}>{ciclo.nome}</span>
            {(ciclo.dataInicio || ciclo.dataFim) && (
              <span style={{ fontSize: 12, color: 'var(--gray-9)', display: 'flex', alignItems: 'center', gap: 3 }}>
                <CalendarDays size={11} /> {ciclo.dataInicio || '?'} - {ciclo.dataFim || '?'}
              </span>
            )}
            <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10, background: meta.color + '22', color: meta.color }}>{meta.label}</span>
            <span style={{ fontSize: 12, color: 'var(--gray-10)' }}>({tickets.length} tickets)</span>
            {showEstimativa && (() => {
              const total = tickets.reduce((acc, t) => acc + (Number(t.estimativaInterna) || 0), 0);
              if (!total) return null;
              return (
                <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 9px', borderRadius: 10, background: 'rgba(99,102,241,0.15)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.3)', marginLeft: 2 }}>
                  ⏱ {total}h
                </span>
              );
            })()}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
          {ciclo.status === 'planejamento' && (
            <button
              onClick={() => updateCiclo(ciclo.id, { status: 'ativo' })}
              style={{ padding: '3px 10px', fontSize: 12, fontWeight: 600, background: '#22c55e22', color: '#22c55e', border: '1px solid #22c55e55', borderRadius: 4, cursor: 'pointer' }}
            >
              Iniciar
            </button>
          )}
          {ciclo.status === 'ativo' && (
            <button
              onClick={() => updateCiclo(ciclo.id, { status: 'concluido' })}
              style={{ padding: '3px 10px', fontSize: 12, fontWeight: 600, background: '#8b5cf622', color: '#8b5cf6', border: '1px solid #8b5cf655', borderRadius: 4, cursor: 'pointer' }}
            >
              Concluir
            </button>
          )}
          <button
            onClick={() => setEditing(true)}
            style={{ padding: '3px 7px', background: 'none', border: '1px solid var(--gray-5)', borderRadius: 4, cursor: 'pointer', color: 'var(--gray-10)', display: 'flex', alignItems: 'center' }}
          >
            <Pencil size={12} />
          </button>
          <button
            onClick={handleDelete}
            style={{ padding: '3px 7px', background: 'none', border: '1px solid var(--gray-5)', borderRadius: 4, cursor: 'pointer', color: '#ef4444', display: 'flex', alignItems: 'center' }}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
      {/* Body */}
      {!collapsed && (
        <div style={{ border: '1px solid var(--gray-5)', borderTop: 'none', borderRadius: '0 0 8px 8px', padding: '8px 10px', background: 'var(--color-background)' }}>
          {tickets.length === 0 ? (
            <div style={{ textAlign: 'center', color: 'var(--gray-9)', fontSize: 13, padding: '16px 0' }}>Nenhum ticket neste ciclo</div>
          ) : (() => {
            const ticketKeySet = new Set(tickets.map(t => t.issueKey || t.id));
            const rootTickets = tickets.filter(t => {
              const parentKey = t.parentKey || t.parent?.key;
              return !parentKey || !ticketKeySet.has(parentKey);
            });
            // Use the full enriched set for child discovery so children are always found
            const childPool = allTickets.length > 0 ? allTickets : tickets;
            return rootTickets.map(t => (
              <TicketRow
                key={t.issueKey || t.id}
                ticket={t}
                cicloId={ciclo.id}
                ciclos={allCiclos}
                onMoveToCiclo={destId => onMoveToCiclo(t, ciclo.id, destId)}
                onMoveToBacklog={() => onMoveToBacklog(t, ciclo.id)}
                onTicketClick={onTicketClick}
                dateField={dateField}
                showEstimativa={showEstimativa}
                allTickets={childPool}
                level={0}
                alwaysExpanded={false}
                defaultExpanded={false}
              />
            ));
          })()}
        </div>
      )}
    </div>
  );
}
