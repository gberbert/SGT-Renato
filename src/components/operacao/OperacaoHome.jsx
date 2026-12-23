import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Box, Flex, Text, Callout, Progress, TextField, Tabs as RadixTabs } from '@radix-ui/themes';
import { Radar, RefreshCw, XCircle, Search, ChevronRight, ChevronDown, Loader2, Clock, Download, DatabaseZap, Eye, Pencil } from 'lucide-react';
import {
  WORKFLOW_STEPS_DEMANDAS,
  WORKFLOW_STEPS_FAST,
  WORKFLOW_STEPS_SERVICES,
  WORKFLOW_STEPS_PROBLEMAS,
  WorkflowModal,
} from '../../components/WorkflowReferenceModal';
import * as XLSX from 'xlsx';
import { collection, getDocs, query, orderBy, where } from 'firebase/firestore';
import { db } from '../../firebase';
import DemandaDetailsModal from './DemandaDetailsModal';
import OperacaoProgressHistoryTable from './OperacaoProgressHistoryTable';
import OperacaoMultiCombobox from './OperacaoMultiCombobox';
import GrupoSolucionadorPicker from './GrupoSolucionadorPicker';
import OperacaoDateRangeFilter from './OperacaoDateRangeFilter';
import OperacaoEscopoTimelineChart from './OperacaoEscopoTimelineChart';
import OperacaoEfficiencyChart from './OperacaoEfficiencyChart';
import OperacaoObservabilidade from './OperacaoObservabilidade';
import OperacaoTicketsByPeriodChart from './OperacaoTicketsByPeriodChart';
import { useOperacaoRadar } from '../../contexts/OperacaoRadarContext';
import { formatCallableError } from '../../utils/callableError';
import { getPermissionProfile } from '../../services/permissionService';
import { PermissionFunctionKeys } from '../../services/permissionKeys';
import {
  createRadarFilterState,
  fetchTicketById,
  fetchTicketsForRoadmap,
  filterTickets,
  flattenDrillHierarchy,
  getEscopoRadarMeta,
  prepareDrillHierarchy,
  computeRadarEscopos,
  updateTicketRadarFields,
  PRIORIDADE_INTERNA_OPTIONS,
  normalizeEscopoKey,
} from '../../services/operacaoRadarService';
import { subscribeToWorkflowStatuses, subscribeToTicketClassificacoes } from '../../services/settingsService';
import { GroupedMultiSelectFilter } from '../PlanejamentoCicloHelpers';
import { stripNumericPrefix } from '../../utils/stripNumericPrefix';
import './operacao-radar.css';

const formatNumber = (value) => {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return Number(value).toLocaleString('pt-BR');
};

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('pt-BR');
};

const fmtDate = (v) => {
  if (!v) return '—';
  const s = String(v).slice(0, 10);
  if (s.length < 10) return String(v);
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
};

function exportRowsToExcel(rows, filename = 'radar-operacao.xlsx') {
  const HEADERS = [
    'ESCOPO',
    'ISSUE_KEY', 'STATUS', 'ISSUETYPE', 'SUMMARY', 'SQUAD', 'GRUPO_SOLUCIONADOR', 'PRIORIDADE',
    'IMPEDIMENTO', 'MOTIVO_IMPEDIMENTO', 'CLASSIFICACAO', 'CICLO',
    'ESTIMATIVA MACRO', 'ESTIMATIVA TOTAL',
    'DESENVOLVIMENTO', 'TESTE INTERNO', 'TESTE (QA)', 'HOMOLOGAÇÃO', 'PRODUÇÃO',
    'DATA_CRIACAO',
  ];

  const fmtPrio = (t) => {
    if (t.prioridadeInterna != null) {
      return String(t.prioridadeInterna);
    }
    return t.priority || '';
  };

  const data = [
    HEADERS,
    ...rows.map((t) => [
      t.escopo || '',
      t.issueKey || '',
      t.status || '',
      t.issueType || '',
      t.summary || '',
      stripNumericPrefix(t.grupoSolucionador || t.grupoSuporte) || '',
      t.grupoSolucionador || t.grupoSuporte || '',
      fmtPrio(t),
      t.impedimento ? 'Sim' : 'Não',
      t.motivoImpedimento || t.observacaoAdicional || t.impedimentoMotivo || '',
      (() => { const c = t.classificacao || t.classificacaoNome || ''; return typeof c === 'object' ? (c.classificacao || c.nome || JSON.stringify(c)) : String(c); })(),
      (Array.isArray(t.ciclos) && t.ciclos.length > 0 ? t.ciclos.map(c => typeof c === 'object' ? (c.nome || c.name || '') : String(c)).filter(Boolean).join(', ') : '') || t.cicloId || t.ciclo || '',
      t.estimativaMacroJira != null ? String(t.estimativaMacroJira) : '',
      t.estimativaTotal != null ? Number(t.estimativaTotal) : '',
      t.dataFimDesenvolvimento ? String(t.dataFimDesenvolvimento).slice(0, 10) : '',
      t.dataFimTesteInterno ? String(t.dataFimTesteInterno).slice(0, 10) : '',
      t.dataFimTesteQa ? String(t.dataFimTesteQa).slice(0, 10) : '',
      t.dataFimHomologacao ? String(t.dataFimHomologacao).slice(0, 10) : '',
      t.dataConclusao ? String(t.dataConclusao).slice(0, 10) : '',
      t.createdAt ? String(t.createdAt).slice(0, 10) : '',
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(data);

  // Larguras automáticas por coluna
  const colWidths = HEADERS.map((h, i) => {
    const maxLen = Math.max(
      h.length,
      ...rows.map((r) => String(data[rows.indexOf(r) + 1]?.[i] ?? '').length)
    );
    return { wch: Math.min(60, Math.max(10, maxLen + 2)) };
  });
  ws['!cols'] = colWidths;

  // Estilo do cabeçalho (bold) via cell styles — SheetJS community não suporta estilos completos;
  // a primeira linha fica no header da planilha de forma natural
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Radar Operação');

  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

/** Status do fluxo de trabalho de DEMANDAS — fila CPFL Previsto (pré-análise) */
const DEMANDA_STATUS_FLOW_PREVISTO = [
  { status: 'Aguardando Aprovação Gestor Imediato', responsible: 'CPFL' },
  { status: 'Escrita de Requerimento',              responsible: 'CPFL' },
  { status: 'Validação Comitê',                     responsible: 'CPFL' },
  { status: 'Aguardando Solicitante',               responsible: 'CPFL' },
  { status: 'Detalhamento de Requisitos',           responsible: 'CPFL' },
  { status: 'Aguardando Profissional de TI',        responsible: 'CPFL' },
  { status: 'Aguardando Demanda/Projeto',           responsible: 'CPFL' },
  { status: 'Revisão de Requisitos de Projeto',     responsible: 'CPFL' },
];

/** Status do fluxo de trabalho de DEMANDAS — ordem e responsável pela fila */
const DEMANDA_STATUS_FLOW_ROW1 = [
  { status: 'Análise e T-Shirt',              responsible: 'NTT Data' },
  { status: 'T-Shirt Aguardando Aprovação PO', responsible: 'CPFL'    },
  { status: 'T-Shirt Concluída',               responsible: 'CPFL'    },
  { status: 'Planejamento',                    responsible: 'NTT Data' },
  { status: 'Aprovação de Planejamento',       responsible: 'CPFL'    },
  { status: 'Execução',                        responsible: 'NTT Data' },
  { status: 'Em Execução',                     responsible: 'NTT Data' },
  { status: 'Em Teste',                        responsible: 'CPFL'    },
  { status: 'Em homologação',                  responsible: 'CPFL'    },
  { status: 'Revisão de homologação',          responsible: 'NTT Data' },
  { status: 'Aguardando Mudança',              responsible: 'NTT Data' },
  { status: 'Concluída',                       responsible: 'CPFL'    },
  { status: 'Cancelada',                       responsible: 'CPFL'    },
  { status: 'Congelada',                       responsible: 'CPFL'    },
];
const DEMANDA_STATUS_FLOW_ROW2 = [];

/** Status do fluxo de trabalho de DEMANDA FAST */
const DEMANDA_FAST_STATUS_FLOW = [
  { status: 'Aguardando Atendimento',          responsible: 'NTT Data' },
  { status: 'Em Atendimento',                  responsible: 'NTT Data' },
  { status: 'Resolvido',                       responsible: 'CPFL'     },
  { status: 'Reaberto',                        responsible: 'NTT Data' },
  { status: 'Fechada',                         responsible: 'CPFL'     },
  { status: 'Canceled',                        responsible: 'CPFL'     },
  { status: 'Aprovação Demanda Fast',          responsible: 'CPFL'     },
  { status: 'Aguardando Aprovação Gestor',     responsible: 'CPFL'     },
  { status: 'Aguardando Aprovação Tecnica',    responsible: 'CPFL'     },
  { status: 'Aguardando Aprovação Adicional',  responsible: 'CPFL'     },
  { status: 'Aprovado',                        responsible: 'NTT Data' },
  { status: 'Reprovado',                       responsible: 'NTT Data' },
  { status: 'Agendado',                        responsible: 'NTT Data' },
  { status: 'Aguardando Compra',               responsible: 'CPFL'     },
  { status: 'Aguardando Validação',            responsible: 'CPFL'     },
  { status: 'Aguardando Problema',             responsible: 'NTT Data' },
  { status: 'Aguardando Mudança',              responsible: 'NTT Data' },
  { status: 'Aguardando Fornecedor',           responsible: 'CPFL'     },
  { status: 'Aguardando Solicitante',          responsible: 'CPFL'     },
];

const RESPONSIBLE_STYLE = {
  'NTT Data': { bg: 'rgba(56,189,248,0.15)', border: 'rgba(56,189,248,0.4)', color: '#38bdf8' },
  CPFL:       { bg: 'rgba(34,197,94,0.15)',  border: 'rgba(34,197,94,0.4)',  color: '#22c55e' },
};

const _buildFilaMap = (steps) => {
  const m = new Map();
  steps.forEach((s) => { if (s.status && s.fila) m.set(s.status, s.fila); });
  return m;
};
/** Status excluídos do filtro GERAL por padrão (terminais/fechados) — idêntico ao PlanejamentoCiclo */
const GERAL_STATUS_EXCLUIDOS = new Set([
  'Cancelada', 'Cancelado', 'Canceled',
  'Concluída', 'Congelada', 'Fechada', 'Fechado',
  'Horas Aprovadas', 'Horas Reprovadas', 'Reprovado', 'Resolvido',
]);

/** Grupos Solucionadores excluídos do filtro padrão do GERAL */
const GRUPO_SOLUCIONADOR_EXCLUIDOS = new Set([
  'TI_Infra_Proxy',
  'TI_Mensageria_CPFL',
  'TI_Infra_Rede_Dedicado',
  'CPFL-T_Sustain_GTS',
  'TI_PERFIL_SALESFORCE',
  'TI_SAPCCS_FAT',
  'TI_SAPCCS_TAC (CRM 5.0)',
]);

const STATUS_FILA_BY_ESCOPO = {
  'DEMANDA':      _buildFilaMap(WORKFLOW_STEPS_DEMANDAS),
  'DEMANDA FAST': _buildFilaMap(WORKFLOW_STEPS_FAST.filter(s => !s.separator)),
  'INCIDENTE':    _buildFilaMap(WORKFLOW_STEPS_SERVICES),
  'SOLICITACAO':  _buildFilaMap(WORKFLOW_STEPS_SERVICES),
  'PROBLEMAS':    _buildFilaMap(WORKFLOW_STEPS_PROBLEMAS),
};

function FilaTagInline({ fila }) {
  if (!fila) return null;
  const isNTT = fila === 'NTT Data';
  const isPrevista = fila === 'CPFL Prevista';
  const bg     = isNTT ? 'rgba(59,130,246,0.15)' : isPrevista ? 'rgba(255,180,50,0.15)' : 'rgba(255,120,0,0.15)';
  const color  = isNTT ? '#60a5fa'                : isPrevista ? '#ffd166'               : '#ff8c00';
  const border = isNTT ? 'rgba(59,130,246,0.45)'  : isPrevista ? 'rgba(255,180,50,0.5)' : 'rgba(255,120,0,0.5)';
  return (
    <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 8, background: bg, color, border: `1px solid ${border}`, whiteSpace: 'nowrap', marginTop: 2, display: 'inline-block' }}>
      {fila}
    </span>
  );
}

const RADAR_TAB_DEFS = [
  { value: 'GERAL', slug: 'geral', label: 'Geral', requiredFn: PermissionFunctionKeys.RADAR_GERAL_VIEW },
  { value: 'PROBLEMAS', slug: 'problemas', label: 'Problemas', requiredFn: PermissionFunctionKeys.RADAR_PROBLEMAS_VIEW },
  { value: 'DEMANDA', slug: 'demandas', label: 'Demandas', requiredFn: PermissionFunctionKeys.RADAR_DEMANDAS_TAB_VIEW },
  { value: 'DEMANDA FAST', slug: 'demanda-fast', label: 'Demanda Fast', requiredFn: PermissionFunctionKeys.RADAR_DEMANDA_FAST_TAB_VIEW },
  { value: 'INCIDENTE', slug: 'incidentes', label: 'Incidentes', requiredFn: PermissionFunctionKeys.RADAR_INCIDENTES_VIEW },
  { value: 'SOLICITACAO', slug: 'solicitacoes', label: 'Solicitações', requiredFn: PermissionFunctionKeys.RADAR_SOLICITACOES_VIEW },
  { value: 'CATALOGO', slug: 'catalogo', label: 'Catálogo', requiredFn: PermissionFunctionKeys.RADAR_CATALOGO_VIEW },
  { value: 'PRECIFICACAO DEMANDAS', slug: 'precificacao-demandas', label: 'Precificação', requiredFn: PermissionFunctionKeys.RADAR_PRECIFICACAO_DEMANDAS_VIEW },
  { value: 'EFICIENCIA', slug: 'eficiencia', label: 'Eficiência', requiredFn: PermissionFunctionKeys.RADAR_EFICIENCIA_VIEW },
  { value: 'OBSERVABILIDADE', slug: 'observabilidade', label: 'Observabilidade', requiredFn: PermissionFunctionKeys.RADAR_OBSERVABILIDADE_VIEW },
];

const slugToTabValue = (slug) => {
  const found = RADAR_TAB_DEFS.find((t) => t.slug === String(slug || '').toLowerCase());
  return found ? found.value : null;
};

const tabValueToSlug = (value) => {
  const found = RADAR_TAB_DEFS.find((t) => t.value === value);
  return found ? found.slug : 'geral';
};

/** Banner exibido dentro de cada aba quando os dados ainda não foram carregados. */
function TabLoadBanner({ tabLabel, onLoad, loading }) {
  return (
    <Box className="radar-tab-load-banner">
      <Flex direction="column" align="center" gap="3">
        <DatabaseZap size={40} color="#38bdf8" strokeWidth={1.5} />
        <Box style={{ textAlign: 'center' }}>
          <Text size="4" weight="bold" style={{ display: 'block', marginBottom: 6 }}>
            Dados não carregados
          </Text>
          <Text size="2" color="gray">
            Clique no botão abaixo para buscar os dados da aba{' '}
            <Text as="span" weight="bold" style={{ color: 'var(--gray-12)' }}>
              {tabLabel}
            </Text>{' '}
            do Firestore.
          </Text>
        </Box>
        <button
          type="button"
          className="btn btn-primary radar-tab-load-btn"
          onClick={onLoad}
          disabled={loading}
        >
          {loading ? (
            <>
              <span className="radar-tab-load-spinner" />
              Carregando dados…
            </>
          ) : (
            <>
              <DatabaseZap size={16} />
              Carregar dados — {tabLabel}
            </>
          )}
        </button>
      </Flex>
    </Box>
  );
}

function useSystems() {
  const [systems, setSystems] = useState([]);
  useEffect(() => {
    getDocs(query(collection(db, 'systems'), orderBy('name', 'asc')))
      .then((snap) => setSystems(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
  }, []);
  return systems;
}

function useSquads() {
  const [squads, setSquads] = useState([]);
  useEffect(() => {
    getDocs(query(collection(db, 'squads'), orderBy('name', 'asc')))
      .then((snap) => setSquads(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
  }, []);
  return squads;
}

function resolveSquadFromTicket(ticket, systems, squads) {
  if (!ticket.sistemasImpactados || !systems.length || !squads.length) return null;
  const sysNames = String(ticket.sistemasImpactados).split(',').map((s) => s.trim()).filter(Boolean);
  const squadIds = [...new Set(
    sysNames
      .map((name) => systems.find((s) => s.name?.trim().toLowerCase() === name.toLowerCase())?.squadId)
      .filter(Boolean)
  )];
  if (!squadIds.length) return null;
  const names = squadIds.map((id) => squads.find((sq) => sq.id === id)?.name).filter(Boolean);
  return names.length ? names.join(', ') : null;
}

/** Returns the squad array for a ticket, preferring squadPrincipal if set */
function getTicketSquads(ticket, systems, squads) {
  if (ticket.squadPrincipal) return [ticket.squadPrincipal];
  return resolveSquadsArrayFromTicket(ticket, systems, squads);
}

function resolveSquadsArrayFromTicket(ticket, systems, squads) {
  if (!ticket.sistemasImpactados || !systems.length || !squads.length) return [];
  const sysNames = String(ticket.sistemasImpactados).split(',').map((s) => s.trim()).filter(Boolean);
  const squadIds = [...new Set(
    sysNames
      .map((name) => systems.find((s) => s.name?.trim().toLowerCase() === name.toLowerCase())?.squadId)
      .filter(Boolean)
  )];
  if (!squadIds.length) return [];
  return squadIds.map((id) => squads.find((sq) => sq.id === id)?.name).filter(Boolean);
}

function resolveGrupoSuporteFromTicket(ticket, systems) {
  if (!ticket.sistemasImpactados || !systems.length) return null;
  const sysNames = String(ticket.sistemasImpactados).split(',').map((s) => s.trim()).filter(Boolean);
  const grupos = [...new Set(
    sysNames
      .map((name) => systems.find((s) => s.name?.trim().toLowerCase() === name.toLowerCase())?.grupoSuporte)
      .filter(Boolean)
  )];
  return grupos.length ? grupos.join(', ') : null;
}

/** Resolve squad name from a grupoSolucionador/grupoSuporte key via systems → squadId → squad name */
function resolveSquadFromGrupo(grupoKey, systems, squads) {
  if (!grupoKey || !systems.length || !squads.length) return null;
  const g = grupoKey.trim().toLowerCase();
  const sys = systems.find((s) => (s.grupoSuporte || '').trim().toLowerCase() === g);
  if (!sys?.squadId) return null;
  return squads.find((sq) => sq.id === sys.squadId)?.name || null;
}

/**
 * Returns resolved squad names for a ticket using all available paths:
 * 1. squadPrincipal field
 * 2. sistemasImpactados → squadId → squad name
 * 3. For INCIDENTE/SOLICITACAO: grupoSolucionador/grupoSuporte → system.grupoSuporte → squadId → squad name
 */
function resolveTicketSquadNames(ticket, systems, squads) {
  if (ticket.squadPrincipal) return [ticket.squadPrincipal];
  const fromSistemas = resolveSquadsArrayFromTicket(ticket, systems, squads);
  if (fromSistemas.length > 0) return fromSistemas;
  const esc = String(ticket.escopo || '').toUpperCase();
  if (esc === 'INCIDENTE' || esc === 'SOLICITACAO') {
    const grupoKey = ticket.grupoSolucionador || ticket.grupoSuporte;
    const sqFromGrupo = resolveSquadFromGrupo(grupoKey, systems, squads);
    if (sqFromGrupo) return [sqFromGrupo];
  }
  return [];
}

const OperacaoHome = ({ userRole, tabParam: tabParamProp }) => {
  const systems = useSystems();
  const squads = useSquads();

  const {
    bootLoading,
    error,
    statsRadar,
    statsFingerprint,
    lastSyncAt,
    filterOptions,
    ensureRadarBootstrap,
    refreshRadar,
    squadGrupoMap,
  } = useOperacaoRadar();

  const [allowedFunctions, setAllowedFunctions] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function loadAllowed() {
      if (!userRole) {
        if (!cancelled) setAllowedFunctions([]);
        return;
      }
      try {
        const profile = await getPermissionProfile(userRole);
        const af = Array.isArray(profile?.allowedFunctions) ? profile.allowedFunctions : [];
        if (!cancelled) setAllowedFunctions(af);
      } catch {
        if (!cancelled) setAllowedFunctions([]);
      }
    }
    loadAllowed();
    return () => {
      cancelled = true;
    };
  }, [userRole]);

  // Consistente com Sidebar.jsx: ADMIN_ALL não é implícito para cada chave individual —
  // precisa estar explicitamente marcado no perfil junto com a chave da aba (ou ser adicionado
  // explicitamente aqui) para não conflitar com o toggle manual de cada aba no SECOPS.
  const hasFn = useCallback(
    (fnKey) => allowedFunctions === null || allowedFunctions.includes(fnKey),
    [allowedFunctions]
  );

  const visibleTabs = useMemo(
    () => RADAR_TAB_DEFS.filter((tab) => hasFn(tab.requiredFn)),
    [hasFn]
  );

  const navigate = useNavigate();
  const { tabParam: tabParamRoute } = useParams();
  // tabParamProp is provided when rendered outside <Routes> (keep-alive mode)
  const tabParam = tabParamProp ?? tabParamRoute;

  const [filters, setFilters] = useState(createRadarFilterState);
  const [activeEscopoTab, setActiveEscopoTab] = useState(() => slugToTabValue(tabParam) || 'GERAL');

  // Sincroniza a aba ativa com o parâmetro de rota (permite acesso direto via URL)
  useEffect(() => {
    const fromUrl = slugToTabValue(tabParam);
    if (fromUrl && fromUrl !== activeEscopoTab) {
      setActiveEscopoTab(fromUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabParam]);

  useEffect(() => {
    if (visibleTabs.length === 0) return;
    if (!visibleTabs.some((tab) => tab.value === activeEscopoTab)) {
      const fallback = visibleTabs[0].value;
      setActiveEscopoTab(fallback);
      navigate(fallback === 'GERAL' ? '/' : `/radar/${tabValueToSlug(fallback)}`, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleTabs]);

  const [ticketsCache, setTicketsCache] = useState(null);
  const [ticketsCacheLoading, setTicketsCacheLoading] = useState(false);
  // Tracks which escopos have been successfully loaded
  const [loadedEscopos, setLoadedEscopos] = useState(new Set());

  const [selectedGeralEscopo, setSelectedGeralEscopo] = useState(null);
  const [geralEscopoLoading, setGeralEscopoLoading] = useState(false);
  // GERAL tab date filter — defaults to 2024-01-01 → today
  const [geralDateFrom, setGeralDateFrom] = useState('2024-01-01');
  const [geralDateTo, setGeralDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  // GERAL tab status multi-filter — initialized on first ticket load (excluding terminals)
  const geralStatusFilterInitialized = useRef(false);
  const [geralStatusFilter, setGeralStatusFilter] = useState(() => new Set());
  // GERAL tab issuetype + escopo filters
  const [geralIssueTypeFilter, setGeralIssueTypeFilter] = useState(() => new Set());
  const [geralEscopoFilter, setGeralEscopoFilter] = useState(() => new Set(['PROBLEMAS', 'DEMANDA FAST', 'DEMANDA', 'INCIDENTE', 'SOLICITACAO']));
  // GERAL tab fila filter — NTT Data + CPFL pre-selected by default
  const [geralFilaFilter, setGeralFilaFilter] = useState(() => new Set(['NTT Data', 'CPFL']));
  // GERAL tab grupoSolucionador filter
  const [geralGrupoSolucionadorFilter, setGeralGrupoSolucionadorFilter] = useState(() => new Set());
  // GERAL tab squad filter
  const [geralSquadFilter, setGeralSquadFilter] = useState(() => new Set());
  // Workflow modal
  const [showWorkflowModal, setShowWorkflowModal] = useState(false);
  const [computedRadar, setComputedRadar] = useState(null);
  const [drillEscopo, setDrillEscopo] = useState(null);
  const [drillLabel, setDrillLabel] = useState('');
  const [drillIssueKeyQuery, setDrillIssueKeyQuery] = useState('');
  const [expandedParents, setExpandedParents] = useState(() => new Set());
  const [drillTickets, setDrillTickets] = useState([]);
  const [drillLoading, setDrillLoading] = useState(false);
  const [drillError, setDrillError] = useState('');
  const [drillIssueTypeFilter, setDrillIssueTypeFilter] = useState(null);
  const [drillStatusFilter, setDrillStatusFilter] = useState(null);
  const [demandaStatusFilters, setDemandaStatusFilters] = useState(() => new Set());
  const [filteringImpedidas, setFilteringImpedidas] = useState(false);
  const [selectedSquadFilter, setSelectedSquadFilter] = useState(null);
  const [selectedPriorityFilter, setSelectedPriorityFilter] = useState(null);
  const [selectedDueDateFilter, setSelectedDueDateFilter] = useState(null); // null | 'today' | '2days'
  const [previstoExpanded, setPrevistoExpanded] = useState(true);
  const [principalExpanded, setPrincipalExpanded] = useState(true);
  const [demandaModalTicket, setDemandaModalTicket] = useState(null);
  const [editModalTicket, setEditModalTicket] = useState(null);
  const [modalLoadingKey, setModalLoadingKey] = useState(null);
  const [demandaVulnerabFilter, setDemandaVulnerabFilter] = useState(false);
  const [selectedNaturezaFilter, setSelectedNaturezaFilter] = useState(() => new Set());
  const [progressHistoryMap, setProgressHistoryMap] = useState(null);
  const [progressHistoryLoading, setProgressHistoryLoading] = useState(false);
  // workflow_statuses from Configurações > Workflow
  const [workflowStatuses, setWorkflowStatuses] = useState([]);
  // ticket_classificacoes for classification chart responsavel
  const [ticketClassificacoesCatalog, setTicketClassificacoesCatalog] = useState([]);
  // FILA ATENDIMENTO removed — constant empty set to avoid removing dozens of references
  const geralGrupoSuporteFilter = useMemo(() => new Set(), []);
  const setGeralGrupoSuporteFilter = useCallback(() => {}, []);
  // GERAL tab: expand/collapse for chart sections
  const [geralChartCollapsed, setGeralChartCollapsed] = useState({ donut: false, escopo: false, classif: false, status: false });
  const toggleGeralChart = (key) => setGeralChartCollapsed(prev => ({ ...prev, [key]: !prev[key] }));
  // GERAL tab: active escopo card selection (filters all charts below)
  const [geralActiveEscopo, setGeralActiveEscopo] = useState(new Set());
  // GERAL tab: show/hide issuetype subtotals
  const [geralShowIssueTypes, setGeralShowIssueTypes] = useState(false);

  // Pre-compute squad per issueKey as soon as drillTickets + systems + squads are available
  const squadByIssueKey = useMemo(() => {
    const map = new Map();
    if (!drillTickets.length) return map;
    for (const ticket of drillTickets) {
      // 0. Priority: squadPrincipal set directly on the ticket
      if (ticket.squadPrincipal) { map.set(ticket.issueKey, ticket.squadPrincipal); continue; }
      // 1. Try to resolve squad name via sistemas → squadId → squad name
      const sq = resolveSquadFromTicket(ticket, systems, squads);
      if (sq) { map.set(ticket.issueKey, sq); continue; }
      // 2. For INCIDENTE/SOLICITACAO: resolve via grupoSolucionador → system.grupoSuporte → squadId
      const esc = String(ticket.escopo || '').toUpperCase();
      if (esc === 'INCIDENTE' || esc === 'SOLICITACAO') {
        const grupoKey = ticket.grupoSolucionador || ticket.grupoSuporte;
        const sqFromGrupo = resolveSquadFromGrupo(grupoKey, systems, squads);
        if (sqFromGrupo) { map.set(ticket.issueKey, sqFromGrupo); continue; }
      }
      // 3. Fallback: grupoSuporte from matching system
      const gs = resolveGrupoSuporteFromTicket(ticket, systems);
      if (gs) { map.set(ticket.issueKey, gs); continue; }
      // 4. Fallback: direct ticket.grupoSuporte field
      if (ticket.grupoSuporte) map.set(ticket.issueKey, stripNumericPrefix(ticket.grupoSuporte));
    }
    return map;
  }, [drillTickets, systems, squads]);

  const radar = useMemo(
    () => computedRadar || statsRadar || { total: 0, escopos: [] },
    [computedRadar, statsRadar]
  );

  const radarDataReady =
    !ticketsCacheLoading && Array.isArray(ticketsCache) && ticketsCache.length > 0;

  // Feedback visual de progresso (estimado) durante o bootstrap
  const [bootProgress, setBootProgress] = useState(0);

  useEffect(() => {
    if (!bootLoading) {
      setBootProgress(100);
      const t = setTimeout(() => setBootProgress(0), 400);
      return () => clearTimeout(t);
    }

    setBootProgress(5);

    const start = Date.now();
    const durationMs = 2500; // UX: estimativa até 2.5s

    const id = setInterval(() => {
      const elapsed = Date.now() - start;
      const ratio = Math.min(0.98, elapsed / durationMs);
      const next = Math.round(5 + ratio * 90);

      setBootProgress((prev) => {
        const prevN = Number.isFinite(prev) ? prev : 0;
        const nextN = Number.isFinite(next) ? next : 5;
        return Math.max(prevN, nextN);
      });
    }, 100);

    return () => clearInterval(id);
  }, [bootLoading]);

  const drillHierarchy = useMemo(() => {
    if (drillEscopo === null) {
      return { roots: [], childrenByParent: new Map(), totalTickets: 0 };
    }
    return prepareDrillHierarchy(drillTickets, drillEscopo || undefined, drillIssueKeyQuery);
  }, [drillTickets, drillEscopo, drillIssueKeyQuery]);

  const drillRows = useMemo(
    () => flattenDrillHierarchy(drillHierarchy, expandedParents),
    [drillHierarchy, expandedParents]
  );

  const derivedStatusOptions = useMemo(() => {
    if (!Array.isArray(ticketsCache) || ticketsCache.length === 0) return [];
    const counts = new Map();
    for (const t of ticketsCache) {
      const s = t.status ? String(t.status).trim() : '';
      if (!s) continue;
      counts.set(s, (counts.get(s) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([nome, total]) => ({ id: nome, nome, total }))
      .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [ticketsCache]);

  const effectiveFilterOptions = useMemo(() => {
    const base = filterOptions || { grupos: [], squads: [], statuses: [] };
    const statuses = Array.isArray(base.statuses) && base.statuses.length > 0
      ? base.statuses
      : derivedStatusOptions;
    return { ...base, statuses };
  }, [filterOptions, derivedStatusOptions]);

  const hasData = Boolean(statsRadar?.total);
  const filterActive =
    filters.grupos.size > 0 ||
    filters.squads.size > 0 ||
    filters.statuses.size > 0 ||
    Boolean(filters.createdAt?.start) ||
    Boolean(filters.createdAt?.end) ||
    Boolean(filters.resolvedAt?.start) ||
    Boolean(filters.resolvedAt?.end);

  const filtersReady =
    Array.isArray(filterOptions?.grupos) &&
    filterOptions.grupos.length > 0 &&
    Array.isArray(filterOptions?.squads) &&
    filterOptions.squads.length > 0 &&
    Array.isArray(effectiveFilterOptions?.statuses) &&
    effectiveFilterOptions.statuses.length > 0;

  const shouldBlockFilters = bootLoading || ticketsCacheLoading || !filtersReady;

  const openDrillDirect = useCallback((tickets, label) => {
    setDrillIssueKeyQuery('');
    setExpandedParents(new Set());
    setDrillEscopo('');
    setDrillLabel(label);
    setDrillIssueTypeFilter(null);
    setDrillStatusFilter(null);
    setDrillError('');
    setDrillTickets(tickets);
  }, []);

  const openDrill = useCallback(
    async (escopoKey, label, issueTypeFilter = null, statusFilter = null) => {
      setDrillIssueKeyQuery('');
      setExpandedParents(new Set());
      setDrillEscopo(escopoKey);
      setDrillLabel(label);
      setDrillIssueTypeFilter(issueTypeFilter);
      setDrillStatusFilter(statusFilter);
      setDrillTickets([]);
      setDrillError('');
      setDrillLoading(true);

      try {
        if (!Array.isArray(ticketsCache)) {
          setDrillTickets([]);
          return;
        }

        const baseTickets = escopoKey
          ? ticketsCache.filter(
              (t) => String(t.escopo || '').toUpperCase() === String(escopoKey).toUpperCase()
            )
          : ticketsCache;

        let filteredTickets = filterTickets(baseTickets, filters, squadGrupoMap || new Map());
        if (issueTypeFilter) {
          filteredTickets = filteredTickets.filter(
            (t) => (t.issueType || 'Sem tipo') === issueTypeFilter
          );
        }
        if (statusFilter) {
          filteredTickets = filteredTickets.filter(
            (t) => String(t.status || '').trim() === statusFilter
          );
        }
        setDrillTickets(filteredTickets);
      } catch (err) {
        setDrillError(formatCallableError(err));
      } finally {
        setDrillLoading(false);
      }
    },
    [ticketsCache, filters, squadGrupoMap]
  );

  const handleSaveTicketField = useCallback(
    async (issueKey, fieldName, rawValue) => {
      try {
        const patch = { [fieldName]: rawValue };
        const saved = await updateTicketRadarFields(issueKey, patch);

        const applyPatch = (list) =>
          Array.isArray(list)
            ? list.map((t) => (t.issueKey === issueKey ? { ...t, ...saved } : t))
            : list;

        setDrillTickets((prev) => applyPatch(prev));
        setTicketsCache((prev) => applyPatch(prev));
      } catch (err) {
        console.error('Erro ao salvar campo do ticket:', err);
      }
    },
    []
  );

  const openDemandaModal = useCallback(async (ticket, mode) => {
    setModalLoadingKey(ticket.issueKey);
    try {
      const full = await fetchTicketById(ticket.issueKey);
      if (mode === 'edit') setEditModalTicket(full || ticket);
      else setDemandaModalTicket(full || ticket);
    } catch {
      if (mode === 'edit') setEditModalTicket(ticket);
      else setDemandaModalTicket(ticket);
    } finally {
      setModalLoadingKey(null);
    }
  }, []);

  const toggleParentExpand = (issueKey) => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (next.has(issueKey)) next.delete(issueKey);
      else next.add(issueKey);
      return next;
    });
  };

  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const clearFilters = () => {
    setFilters(createRadarFilterState());
    setDrillEscopo(null);
    setDrillLabel('');
    setDrillIssueKeyQuery('');
    setExpandedParents(new Set());
    setDrillTickets([]);
    setDrillError('');
  };

  // Helper: check if a ticket matches geralSquadFilter (by squad ID → squad name resolution)
  const ticketMatchesGeralSquadFilter = useCallback((t) => {
    if (geralSquadFilter.size === 0) return true;
    // squadFilter stores squad IDs; resolve ticket squad names → IDs
    const squadNames = resolveSquadsArrayFromTicket(t, systems, squads);
    return squadNames.some((name) => {
      const sq = squads.find((s) => (s.name || s.nome || '') === name);
      return sq && geralSquadFilter.has(sq.id);
    });
  }, [geralSquadFilter, systems, squads]);

  // Handler: clicking an escopo card → multi-select filter + open drill table (only on single selection)
  const handleGeralEscopoCardClick = useCallback((key) => {
    setGeralActiveEscopo(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);

      // Update geralEscopoFilter based on selection
      if (next.size === 0) {
        setGeralEscopoFilter(new Set(['PROBLEMAS', 'DEMANDA FAST', 'DEMANDA', 'INCIDENTE', 'SOLICITACAO']));
      } else {
        setGeralEscopoFilter(new Set(next));
      }

      // Open drill table only when exactly one escopo is selected
      if (next.size === 1) {
        const selectedKey = [...next][0];
        const tickets = (Array.isArray(ticketsCache) ? ticketsCache : []).filter(t => {
          const esc = String(t.escopo || '').toUpperCase();
          if (esc !== selectedKey) return false;
          const sRaw = t.status ? String(t.status).trim() : '';
          if (geralStatusFilter.size === 0 && GERAL_STATUS_EXCLUIDOS.has(sRaw)) return false;
          if (geralStatusFilter.size > 0 && !geralStatusFilter.has(sRaw)) return false;
          if (geralDateFrom) { const c = t.createdAt ? String(t.createdAt).slice(0, 10) : null; if (!c || c < geralDateFrom) return false; }
          if (geralDateTo)   { const c = t.createdAt ? String(t.createdAt).slice(0, 10) : null; if (!c || c > geralDateTo)   return false; }
          if (geralIssueTypeFilter.size > 0) {
            const it = t.issueType ? String(t.issueType).trim() : '';
            if (!geralIssueTypeFilter.has(it)) return false;
          }
          if (geralFilaFilter.size > 0) {
            const filaMapCard = STATUS_FILA_BY_ESCOPO[selectedKey] || new Map();
            const fila = filaMapCard.get(sRaw) || '';
            if (!geralFilaFilter.has(fila)) return false;
          }
          if (geralGrupoSuporteFilter.size > 0) {
            const gs = t.grupoSuporte ? String(t.grupoSuporte).trim() : '';
            if (!geralGrupoSuporteFilter.has(gs)) return false;
          }
          if (geralGrupoSolucionadorFilter.size > 0) {
            const gs1 = t.grupoSolucionador ? String(t.grupoSolucionador).trim() : '';
            const gs2 = t.grupoSuporte ? String(t.grupoSuporte).trim() : '';
            if (!geralGrupoSolucionadorFilter.has(gs1) && !geralGrupoSolucionadorFilter.has(gs2)) return false;
          }
          if (geralSquadFilter.size > 0) {
            const squadNames = resolveTicketSquadNames(t, systems, squads);
            const matchSq = squadNames.some((name) => {
              const sq = squads.find((s) => (s.name || s.nome || '') === name);
              return sq && geralSquadFilter.has(sq.id);
            });
            if (!matchSq) return false;
          }
          return true;
        });
        setTimeout(() => openDrillDirect(tickets, selectedKey), 0);
      }

      return next;
    });
  }, [ticketsCache, geralStatusFilter, geralDateFrom, geralDateTo, geralIssueTypeFilter, geralFilaFilter, geralGrupoSuporteFilter, geralGrupoSolucionadorFilter, geralSquadFilter, systems, squads, openDrillDirect]);

  // NOTE: geralStatusFilter and geralGrupoSolucionadorFilter are NOT auto-populated from ticketsCache.
  // When empty (size=0), the filter logic falls back to excluding GERAL_STATUS_EXCLUIDOS (terminal statuses).
  // Auto-population was removed because it caused a race condition: sessionStorage-restored tickets
  // (partial, without DEMANDA) would populate the filter before the full global load completed,
  // permanently excluding DEMANDA active statuses from the GERAL view.

  useEffect(() => { return subscribeToWorkflowStatuses(setWorkflowStatuses); }, []);
  useEffect(() => { return subscribeToTicketClassificacoes(setTicketClassificacoesCatalog); }, []);

  // Dynamic map: status nome → responsavel (from workflow_statuses registry)
  const statusToFila = useMemo(() => {
    const map = new Map();
    workflowStatuses.forEach(ws => { if (ws.nome && ws.responsavel) map.set(ws.nome, ws.responsavel); });
    return map;
  }, [workflowStatuses]);

  // Status grouped by nivel for the grouped filter combobox
  const statusGroupsForFilter = useMemo(() => {
    if (workflowStatuses.length === 0) return [];
    const nivelMap = new Map();
    workflowStatuses.forEach(ws => {
      const nivel = ws.nivel || '(Sem nível)';
      if (!nivelMap.has(nivel)) nivelMap.set(nivel, []);
      nivelMap.get(nivel).push(ws.nome);
    });
    return [...nivelMap.entries()].map(([label, options]) => ({
      label, options: options.sort((a, b) => a.localeCompare(b, 'pt-BR')),
    }));
  }, [workflowStatuses]);

  // Fila options: unique responsavel values from workflow_statuses
  const filaOptionsFromWorkflow = useMemo(() => {
    if (workflowStatuses.length === 0) return [];
    const s = new Set(workflowStatuses.map(ws => ws.responsavel).filter(Boolean));
    return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [workflowStatuses]);

  // Classification → responsavel from ticket_classificacoes
  const classifToResponsavel = useMemo(() => {
    const map = new Map();
    ticketClassificacoesCatalog.forEach(c => { if (c.classificacao && c.responsavel) map.set(c.classificacao, c.responsavel); });
    return map;
  }, [ticketClassificacoesCatalog]);

  // Auto-bootstrap on mount so GERAL totals load immediately
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { ensureRadarBootstrap(); }, []);

  // 1) Ao entrar na tela Radar, restaurar cache de sessão por escopo silenciosamente
  useEffect(() => {
    if (!statsFingerprint) return;
    const escoposToTry = ['PROBLEMAS', 'DEMANDA', 'DEMANDA FAST', 'INCIDENTE', 'SOLICITACAO', 'CATALOGO', 'PRECIFICACAO DEMANDAS'];
    const restored = [];
    const restoredEscopos = new Set();
    for (const esc of escoposToTry) {
      try {
        const raw = sessionStorage.getItem(`operacao_radar_tickets_v5_${statsFingerprint}_${esc}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            restored.push(...parsed);
            restoredEscopos.add(esc);
          }
        }
      } catch {
        // ignore
      }
    }
    if (restored.length > 0) {
      setTicketsCache(restored);
      setLoadedEscopos(restoredEscopos);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsFingerprint]);

  // Auto-carrega tickets ao ativar qualquer aba de escopo (sem botão manual)
  useEffect(() => {
    const scopeTabs = ['PROBLEMAS', 'DEMANDA', 'DEMANDA FAST', 'INCIDENTE', 'SOLICITACAO', 'CATALOGO', 'PRECIFICACAO DEMANDAS'];
    if (!scopeTabs.includes(activeEscopoTab)) return;
    loadTicketsData(activeEscopoTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEscopoTab]);

  // Auto-carrega todos os escopos GERAL ao abrir a aba (apenas se ainda não carregados)
  useEffect(() => {
    if (activeEscopoTab !== 'GERAL') return;
    const KEY_GERAL = ['PROBLEMAS', 'DEMANDA', 'DEMANDA FAST', 'INCIDENTE', 'SOLICITACAO'];
    const allLoaded = KEY_GERAL.every(e => loadedEscopos.has(e));
    if (!allLoaded) loadTicketsData(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEscopoTab, loadedEscopos.size]);

  // Inicializa o filtro de status do GERAL com todos os status NÃO de nível CONCLUIDO (via workflow_statuses)
  useEffect(() => {
    if (geralStatusFilterInitialized.current) return;
    if (workflowStatuses.length === 0) return;
    if (geralStatusFilter.size > 0) { geralStatusFilterInitialized.current = true; return; }
    // Default: ALL statuses EXCEPT nivel CONCLUIDO
    const concluidoNomes = new Set(
      workflowStatuses
        .filter(ws => (ws.nivel || '').toUpperCase() === 'CONCLUIDO')
        .map(ws => ws.nome)
    );
    const defaultSet = new Set(
      workflowStatuses.map(ws => ws.nome).filter(n => !concluidoNomes.has(n))
    );
    if (defaultSet.size > 0) {
      setGeralStatusFilter(defaultSet);
      geralStatusFilterInitialized.current = true;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workflowStatuses]);

  // Auto-carrega TODOS os escopos quando OBSERVABILIDADE ou EFICIENCIA ficam ativos e o cache está incompleto
  useEffect(() => {
    if (activeEscopoTab !== 'OBSERVABILIDADE' && activeEscopoTab !== 'EFICIENCIA') return;
    const KEY_ESCOPOS = ['PROBLEMAS', 'DEMANDA', 'DEMANDA FAST', 'INCIDENTE', 'SOLICITACAO', 'CATALOGO'];
    const allLoaded = KEY_ESCOPOS.every((e) => loadedEscopos.has(e));
    if (!allLoaded) {
      loadTicketsData(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEscopoTab, loadedEscopos.size]);

  // Auto-abre o drill com todos os tickets quando a aba DEMANDA FAST está ativa e os dados já estão carregados
  useEffect(() => {
    if (activeEscopoTab !== 'DEMANDA FAST') return;
    if (!loadedEscopos.has('DEMANDA FAST')) return;
    if (drillEscopo !== null) return;
    openDrill('DEMANDA FAST', 'Demanda Fast');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEscopoTab, loadedEscopos.size, drillEscopo]);

  /**
   * Carrega tickets do Firestore sob demanda usando fetchTicketsForRoadmap otimizado:
   * - Carregamento PARALELO de todos os escopos (Promise.all)
   * - Mapa SLIM (~40 campos vs 60+) para reduzir payload
   * - Renderização PROGRESSIVA: ticketsCache atualizado após cada escopo terminar
   * @param {string|null} escopoKey - escopo específico ou null para todos
   */
  const ALL_RADAR_ESCOPOS = ['PROBLEMAS', 'DEMANDA', 'DEMANDA FAST', 'INCIDENTE', 'SOLICITACAO', 'CATALOGO', 'PRECIFICACAO DEMANDAS'];

  const loadTicketsData = useCallback(async (escopoKey) => {
    if (ticketsCacheLoading) return;
    if (escopoKey && loadedEscopos.has(escopoKey)) return;

    // Bootstrap under the hood (carrega statsRadar, filterOptions, etc.)
    await ensureRadarBootstrap();

    setTicketsCacheLoading(true);
    try {
      const escoposToLoad = escopoKey ? [escopoKey] : ALL_RADAR_ESCOPOS;

      await fetchTicketsForRoadmap({
        escopos: escoposToLoad,
        onBatch: (batch, batchEscopo) => {
          // Progressive cache update: remove stale for this escopo, append fresh
          setTicketsCache((prev) => {
            const existing = Array.isArray(prev) ? prev : [];
            const filtered = existing.filter(
              (t) => String(t.escopo || '').toUpperCase() !== batchEscopo
            );
            return [...filtered, ...batch];
          });

          setLoadedEscopos((prev) => {
            const next = new Set(prev);
            next.add(batchEscopo);
            return next;
          });

          // Persist per-escopo to sessionStorage
          if (statsFingerprint) {
            try {
              sessionStorage.setItem(
                `operacao_radar_tickets_v5_${statsFingerprint}_${batchEscopo}`,
                JSON.stringify(batch)
              );
            } catch {
              // ignore
            }
          }
        },
      });
    } finally {
      setTicketsCacheLoading(false);
    }
  }, [ticketsCacheLoading, loadedEscopos, ensureRadarBootstrap, statsFingerprint]);

  const loadProgressHistory = useCallback(async (tickets) => {
    if (progressHistoryLoading) return;
    setProgressHistoryLoading(true);
    try {
      const FIELDS = new Set(['percentualConclusao', 'percentualConclusaoTesteInterno']);
      // Baseline date: 10/10/2026 — marco inicial de observabilidade
      const BASELINE = new Date('2026-10-10T00:00:00');
      const map = new Map();
      await Promise.all(tickets.slice(0, 50).map(async (ticket) => {
        try {
          const snap = await getDocs(collection(db, 'tickets_global', ticket.id || ticket.issueKey, 'statusChangeLog'));
          const dev = [], teste = [];
          snap.forEach(docSnap => {
            const d = docSnap.data();
            if (!FIELDS.has(d.field)) return;
            const ts = d.changedAt?.toDate?.() || (d.changedAt ? new Date(d.changedAt) : null);
            if (!ts) return;
            const newVal = Number(d.newValue);
            const oldVal = Number(d.oldValue);
            if (!Number.isFinite(newVal)) return;
            const entry = { date: ts, value: newVal, oldValue: Number.isFinite(oldVal) && oldVal >= 0 ? oldVal : null };
            if (d.field === 'percentualConclusao') dev.push(entry);
            else teste.push(entry);
          });
          dev.sort((a, b) => a.date - b.date);
          teste.sort((a, b) => a.date - b.date);
          // Inject synthetic baseline from first entry's oldValue
          if (dev.length > 0 && dev[0].oldValue != null) {
            dev.unshift({ date: BASELINE, value: dev[0].oldValue, baseline: true });
          }
          if (teste.length > 0 && teste[0].oldValue != null) {
            teste.unshift({ date: BASELINE, value: teste[0].oldValue, baseline: true });
          }
          map.set(ticket.issueKey, { dev, teste });
        } catch { }
      }));
      setProgressHistoryMap(map);
    } finally {
      setProgressHistoryLoading(false);
    }
  }, [progressHistoryLoading]); // eslint-disable-line

  // 2) Ao filtrar, recomputa totais/lanes a partir do tickets em memória
  useEffect(() => {
    let cancelled = false;

    async function ensureTicketsAndCompute() {
      if (!statsFingerprint) return;
      if (!filterActive) {
        setComputedRadar(null);
        return;
      }

      if (!Array.isArray(ticketsCache)) return;

      const filtrosFingerprint = JSON.stringify({
        grupos: [...filters.grupos].sort(),
        squads: [...filters.squads].sort(),
        statuses: [...filters.statuses].sort(),
        createdAt: filters.createdAt,
        resolvedAt: filters.resolvedAt,
      });

      const radarCacheKey = `operacao_radar_filtered_${statsFingerprint}_${filtrosFingerprint}`;
      const cachedRadar = (() => {
        try {
          return sessionStorage.getItem(radarCacheKey);
        } catch {
          return null;
        }
      })();

      if (cachedRadar) {
        try {
          const parsed = JSON.parse(cachedRadar);
          if (parsed && Array.isArray(parsed?.escopos)) {
            setComputedRadar(parsed);
            return;
          }
        } catch {
          // ignore
        }
      }

      const filteredTickets = filterTickets(ticketsCache, filters, squadGrupoMap || new Map());
      const nextRadar = computeRadarEscopos(filteredTickets);

      if (!cancelled) {
        setComputedRadar(nextRadar);
        try {
          sessionStorage.setItem(radarCacheKey, JSON.stringify(nextRadar));
        } catch {
          // ignore
        }
      }
    }

    ensureTicketsAndCompute();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    filterActive,
    statsFingerprint,
    ticketsCache,
    filters.grupos.size,
    filters.squads.size,
    filters.statuses.size,
    filters.createdAt?.start,
    filters.createdAt?.end,
    filters.resolvedAt?.start,
    filters.resolvedAt?.end,
    squadGrupoMap,
  ]);

  const problemsTotal = useMemo(() => {
    return (radar.escopos || []).find((e) => e.key === 'PROBLEMAS')?.total || 0;
  }, [radar.escopos]);

  const demandasTotal = useMemo(() => {
    return (
      (radar.escopos || []).find((e) => e.key === 'DEMANDA FAST')?.total || 0
    ) + (
      (radar.escopos || []).find((e) => e.key === 'DEMANDA')?.total || 0
    );
  }, [radar.escopos]);

  const incidentesTotal = useMemo(() => {
    return (radar.escopos || []).find((e) => e.key === 'INCIDENTE')?.total || 0;
  }, [radar.escopos]);

  const solicitacoesTotal = useMemo(() => {
    return (radar.escopos || []).find((e) => e.key === 'SOLICITACAO')?.total || 0;
  }, [radar.escopos]);

  // These must live at component scope so the drill-table (rendered outside any tab IIFE) can use them
  const todayStr = new Date().toISOString().slice(0, 10);
  const _compD1 = new Date(); _compD1.setDate(_compD1.getDate() + 1);
  const _compD2 = new Date(); _compD2.setDate(_compD2.getDate() + 2);
  const plus1Str = _compD1.toISOString().slice(0, 10);
  const plus2Str = _compD2.toISOString().slice(0, 10);
  const TERMINAL_STATUSES = new Set(['Concluída', 'Cancelada', 'Congelada']);

  const geralCards = useMemo(() => {
    const escopos = radar.escopos || [];
    const findTotal = (key) => escopos.find((e) => e.key === key)?.total || 0;

    return [
      { key: 'PROBLEMAS', label: 'PROBLEMAS', total: findTotal('PROBLEMAS'), color: '#ff4d4f' },
      {
        key: 'DEMANDA FAST',
        label: 'DEMANDA FAST',
        total: findTotal('DEMANDA FAST'),
        color: '#ff9f43',
      },
      { key: 'DEMANDA', label: 'DEMANDA', total: findTotal('DEMANDA'), color: '#1f77b4' },
      { key: 'INCIDENTE', label: 'INCIDENTE', total: findTotal('INCIDENTE'), color: '#2ecc71' },
      {
        key: 'SOLICITACAO',
        label: 'SOLICITACAO',
        total: findTotal('SOLICITACAO'),
        color: '#00c2ff',
      },
    ];
  }, [radar.escopos]);

  return (
    <Box p="5" className="operacao-radar-panel">
      <Flex align="center" justify="between" wrap="wrap" gap="3" mb="2">
        <Flex align="center" gap="3">
          <Radar size={28} color="#22d3ee" />
          <Box className="operacao-radar-header">
            <Text as="h2" size="7" weight="bold" style={{ margin: 0 }}>
              Radar Operação AMS
            </Text>
            <Text as="p" size="3" color="gray">
              Totais consolidados em <code>operacao_stats/summary</code>. Detalhes por escopo são
              lidos do Firestore sob demanda.
            </Text>
          </Box>
        </Flex>
        <Flex align="center" gap="3">
          {lastSyncAt && (
            <Flex align="center" gap="2" style={{ padding: '5px 10px', borderRadius: 8, background: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.2)' }}>
              <Clock size={13} color="#38bdf8" />
              <Text size="1" color="gray">
                Última carga:{' '}
                <Text as="span" size="1" weight="bold" style={{ color: 'var(--gray-12)' }}>
                  {lastSyncAt instanceof Date && !Number.isNaN(lastSyncAt.getTime())
                    ? lastSyncAt.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
                    : '—'}
                </Text>
              </Text>
            </Flex>
          )}
          <button
            className="btn btn-ghost"
            onClick={() => setShowWorkflowModal(true)}
            type="button"
            title="Ver filas responsáveis por Status/Escopo"
          >
            🔀 Workflows
          </button>
          <button
            className="btn btn-ghost"
            onClick={refreshRadar}
            disabled={bootLoading}
            type="button"
          >
            <RefreshCw size={16} /> Atualizar
          </button>
        </Flex>
      </Flex>

      {error && (
        <Callout.Root color="red" mb="4">
          <Callout.Text>{error}</Callout.Text>
        </Callout.Root>
      )}

      {/* Slim non-blocking loading bar */}
      {(bootLoading || ticketsCacheLoading) && (
        <Box mb="2" style={{ position: 'sticky', top: 0, zIndex: 10 }}>
          <div style={{ height: 3, background: 'rgba(99,102,241,0.15)', borderRadius: 99, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: bootLoading ? `${bootProgress}%` : '60%', background: 'linear-gradient(90deg,#6366f1,#22d3ee)', borderRadius: 99, transition: 'width 0.3s ease' }} />
          </div>
          {bootLoading && (
            <Text size="1" color="gray" style={{ marginTop: 2, opacity: 0.6 }}>
              Carregando totais… {bootProgress}%
            </Text>
          )}
        </Box>
      )}

      {!bootLoading && hasData === false && statsFingerprint && (
        <Callout.Root color="amber" mb="4">
          <Callout.Text>
            Nenhum ticket em <code>tickets_global</code>. Execute a carga Jira em Configurações →
            Jira Operação (botão <strong>Iniciar Carga</strong>).
          </Callout.Text>
        </Callout.Root>
      )}

      {true && (
        <>
          <RadixTabs.Root
            value={activeEscopoTab}
            onValueChange={(next) => {
              setActiveEscopoTab(next);
              setDrillEscopo(null);
              setDrillLabel('');
              setDrillIssueKeyQuery('');
              setDrillIssueTypeFilter(null);
              setDrillStatusFilter(null);
              setDemandaStatusFilters(new Set());
              setSelectedSquadFilter(null);
              setSelectedPriorityFilter(null);
              setSelectedDueDateFilter(null);
              setDemandaVulnerabFilter(false);
              setSelectedNaturezaFilter(new Set());
              setProgressHistoryMap(null);
              setProgressHistoryLoading(false);
              setExpandedParents(new Set());
              setDrillTickets([]);
              setDrillError('');
              navigate(next === 'GERAL' ? '/' : `/radar/${tabValueToSlug(next)}`);
            }}
            mb="4"
          >
            <RadixTabs.List>
              {visibleTabs.map((tab) => (
                <RadixTabs.Trigger key={tab.value} value={tab.value}>
                  {tab.label}
                </RadixTabs.Trigger>
              ))}
            </RadixTabs.List>
          </RadixTabs.Root>

          {/* ── Filter bar: rendered ABOVE tab content for GERAL and OBSERVABILIDADE ── */}
          {(activeEscopoTab === 'GERAL' || activeEscopoTab === 'OBSERVABILIDADE') && (() => {
            const hasTickets2 = Array.isArray(ticketsCache) && ticketsCache.length > 0;
            const geralKeys2 = new Set(['PROBLEMAS', 'DEMANDA FAST', 'DEMANDA', 'INCIDENTE', 'SOLICITACAO']);
            const sCounts2 = new Map(); const itCounts2 = new Map();
            if (hasTickets2) {
              for (const t of ticketsCache) {
                if (!geralKeys2.has((t.escopo || '').toUpperCase())) continue;
                const s = t.status ? String(t.status).trim() : '';
                if (s) sCounts2.set(s, (sCounts2.get(s) || 0) + 1);
                const it = t.issueType ? String(t.issueType).trim() : '';
                if (it) itCounts2.set(it, (itCounts2.get(it) || 0) + 1);
              }
            }
            const gsc2 = new Map();
            if (hasTickets2) {
              for (const t of ticketsCache) {
                const escUp = (t.escopo || '').toUpperCase();
                if (!geralKeys2.has(escUp)) continue;
                const gs = t.grupoSolucionador ? String(t.grupoSolucionador).trim() : '';
                if (gs) gsc2.set(gs, (gsc2.get(gs) || 0) + 1);
                if (['PROBLEMAS','DEMANDA FAST','INCIDENTE','SOLICITACAO'].includes(escUp)) {
                  const gs2 = t.grupoSuporte ? String(t.grupoSuporte).trim() : '';
                  if (gs2 && gs2 !== gs) gsc2.set(gs2, (gsc2.get(gs2) || 0) + 1);
                }
              }
            }
            const grupoToContratoMap2 = {};
            for (const sys of systems) { if (sys.grupoSuporte && sys.contratoNome) grupoToContratoMap2[sys.grupoSuporte.trim()] = sys.contratoNome.trim(); }
            const allGS2 = [...gsc2.entries()].sort((a,b)=>b[1]-a[1]).map(([s])=>({ id: s, nome: s, contratoNome: grupoToContratoMap2[s]||'' })).sort((a,b)=>{ const ca=a.contratoNome||'\uFFFF',cb=b.contratoNome||'\uFFFF'; return ca!==cb?ca.localeCompare(cb,'pt-BR'):a.nome.localeCompare(b.nome,'pt-BR'); });
            const allSt2 = [...sCounts2.entries()].sort((a,b)=>b[1]-a[1]).map(([s])=>({ id: s, nome: s }));
            const allIt2 = [...itCounts2.entries()].sort((a,b)=>b[1]-a[1]).map(([s])=>({ id: s, nome: s }));
            const sqOpts2 = squads.map(s=>({ id: s.id, nome: s.name||s.nome||s.id }));
            const GERAL_ESCOPOS2 = [{ id:'PROBLEMAS',nome:'PROBLEMAS'},{ id:'DEMANDA FAST',nome:'DEMANDA FAST'},{ id:'DEMANDA',nome:'DEMANDA'},{ id:'INCIDENTE',nome:'INCIDENTE'},{ id:'SOLICITACAO',nome:'SOLICITACAO'}];
            const FILAS2 = filaOptionsFromWorkflow.length>0 ? filaOptionsFromWorkflow.map(f=>({ id: f, nome: f })) : [{ id:'NTT Data',nome:'NTT Data'},{ id:'CPFL',nome:'CPFL'},{ id:'CPFL Prevista',nome:'CPFL Prevista'}];
            const statusExcluded2 = geralStatusFilter.size===0;
            const DEFAULT_DATE_FROM2='2024-01-01'; const DEFAULT_DATE_TO2=new Date().toISOString().slice(0,10);
            const isDefault3 = geralDateFrom===DEFAULT_DATE_FROM2 && geralDateTo===DEFAULT_DATE_TO2;
            const filaIsDefault2 = geralFilaFilter.size===2&&geralFilaFilter.has('NTT Data')&&geralFilaFilter.has('CPFL');
            const hasAny2 = geralStatusFilter.size>0||geralIssueTypeFilter.size>0||geralEscopoFilter.size<5||!filaIsDefault2||geralGrupoSolucionadorFilter.size>0||geralSquadFilter.size>0||!isDefault3;
            return (
              <Flex align="center" gap="8px" mb="3" style={{ flexWrap: 'wrap' }}>
                <Flex align="center" gap="6px" style={{ padding:'9px 16px',borderRadius:10,border:'1px solid rgba(255,255,255,0.15)',background:'rgba(255,255,255,0.07)',minHeight:38,flexShrink:0 }}>
                  <span style={{ fontSize:13,flexShrink:0 }}>📅</span>
                  <label style={{ fontSize:12,color:'rgba(255,255,255,0.5)',flexShrink:0 }}>De</label>
                  <input type="date" value={geralDateFrom} onChange={e=>setGeralDateFrom(e.target.value)} style={{ fontSize:12,border:'none',background:'transparent',color:'var(--gray-12)',outline:'none',cursor:'pointer',colorScheme:'dark',minWidth:0 }}/>
                  <label style={{ fontSize:12,color:'rgba(255,255,255,0.5)',flexShrink:0 }}>Até</label>
                  <input type="date" value={geralDateTo} onChange={e=>setGeralDateTo(e.target.value)} style={{ fontSize:12,border:'none',background:'transparent',color:'var(--gray-12)',outline:'none',cursor:'pointer',colorScheme:'dark',minWidth:0 }}/>
                </Flex>
                <Box style={{ position:'relative',flexShrink:0 }}>
                  <OperacaoMultiCombobox label="Escopo" placeholder={geralEscopoFilter.size===5?'Todos':`${geralEscopoFilter.size} sel.`} options={GERAL_ESCOPOS2} selected={geralEscopoFilter} onChange={setGeralEscopoFilter} formatOption={item=>item.nome}/>
                </Box>
                <Box style={{ position:'relative',flexShrink:0 }}>
                  {statusGroupsForFilter.length>0?(
                    <GroupedMultiSelectFilter groups={statusGroupsForFilter} selected={geralStatusFilter} onChange={setGeralStatusFilter} placeholder={statusExcluded2?`Status (excl. ${GERAL_STATUS_EXCLUIDOS.size})`:`${geralStatusFilter.size} status sel.`} maxWidth={220}/>
                  ):(
                    <OperacaoMultiCombobox label="Status" placeholder={statusExcluded2?`Excl. ${GERAL_STATUS_EXCLUIDOS.size}`:`${geralStatusFilter.size} sel.`} options={allSt2} selected={geralStatusFilter} onChange={setGeralStatusFilter} formatOption={item=>item.nome}/>
                  )}
                  {statusExcluded2&&<span style={{ position:'absolute',top:-5,right:-5,fontSize:9,fontWeight:800,background:'#f59e0b',color:'#000',borderRadius:99,padding:'1px 4px',pointerEvents:'none',lineHeight:1.3,zIndex:1 }}>{GERAL_STATUS_EXCLUIDOS.size}</span>}
                </Box>
                {allIt2.length>0&&<Box style={{ position:'relative',flexShrink:0 }}><OperacaoMultiCombobox label="Tipo" placeholder={geralIssueTypeFilter.size===0?'Todos':`${geralIssueTypeFilter.size} sel.`} options={allIt2} selected={geralIssueTypeFilter} onChange={setGeralIssueTypeFilter} formatOption={item=>item.nome}/></Box>}
                <Box style={{ position:'relative',flexShrink:0 }}><OperacaoMultiCombobox label="Fila" placeholder={geralFilaFilter.size===0?'Todas':`${geralFilaFilter.size} sel.`} options={FILAS2} selected={geralFilaFilter} onChange={setGeralFilaFilter} formatOption={item=>item.nome}/></Box>
                {allGS2.length>0&&<GrupoSolucionadorPicker label="Grupo Solucionador" options={allGS2} selected={geralGrupoSolucionadorFilter} onChange={setGeralGrupoSolucionadorFilter}/>}
                {sqOpts2.length>0&&<Box style={{ position:'relative',flexShrink:0 }}><OperacaoMultiCombobox label="Squad" placeholder={geralSquadFilter.size===0?'Todas':`${geralSquadFilter.size} sel.`} options={sqOpts2} selected={geralSquadFilter} onChange={setGeralSquadFilter} formatOption={item=>item.nome}/></Box>}
                {hasAny2&&<button type="button" onClick={()=>{ setGeralStatusFilter(new Set()); setGeralIssueTypeFilter(new Set()); setGeralEscopoFilter(new Set(['PROBLEMAS','DEMANDA FAST','DEMANDA','INCIDENTE','SOLICITACAO'])); setGeralFilaFilter(new Set(['NTT Data','CPFL'])); setGeralGrupoSolucionadorFilter(new Set()); setGeralSquadFilter(new Set()); setGeralDateFrom('2024-01-01'); setGeralDateTo(new Date().toISOString().slice(0,10)); setGeralActiveEscopo(new Set()); }} style={{ fontSize:13,fontWeight:500,padding:'9px 16px',borderRadius:10,border:'1px solid rgba(255,255,255,0.15)',background:'rgba(255,255,255,0.07)',color:'rgba(255,255,255,0.7)',cursor:'pointer',flexShrink:0,minHeight:38 }}>✕ Limpar</button>}
                <Flex align="center" gap="6px" style={{ flexShrink:0,padding:'4px 10px',borderRadius:8,background:ticketsCacheLoading?'rgba(99,102,241,0.08)':'rgba(74,222,128,0.07)',border:`1px solid ${ticketsCacheLoading?'rgba(99,102,241,0.2)':'rgba(74,222,128,0.2)'}`}}>
                  {ticketsCacheLoading?(<><Loader2 size={12} color="#818cf8" className="spin"/><span style={{ fontSize:11,color:'#a5b4fc',fontWeight:600 }}>{['PROBLEMAS','DEMANDA','DEMANDA FAST','INCIDENTE','SOLICITACAO'].filter(e=>loadedEscopos.has(e)).length}/5 escopos carregando…</span></>):(<span style={{ fontSize:11,color:'#4ade80',fontWeight:600 }}>✓ {(Array.isArray(ticketsCache)?ticketsCache.filter(t=>['PROBLEMAS','DEMANDA','DEMANDA FAST','INCIDENTE','SOLICITACAO'].includes((t.escopo||'').toUpperCase())).length:0).toLocaleString('pt-BR')} tickets prontos</span>)}
                </Flex>
              </Flex>
            );
          })()}

          <Flex gap="4" align="start">
            <Box style={{ flex: 1, minWidth: 320 }}>
              {activeEscopoTab === 'GERAL' ? (
                <>
                  {/* Single unified filter bar: date + all comboboxes */}
                  {(() => {
                    const COLORS = ['#38bdf8','#4ade80','#f97316','#a78bfa','#fb923c','#34d399','#60a5fa','#f472b6','#facc15','#2dd4bf','#818cf8','#c084fc','#e879f9','#86efac','#fbbf24','#99f6e4','#bae6fd','#bbf7d0','#fde68a','#ddd6fe','#fca5a5','#6ee7b7','#67e8f9','#a5b4fc','#f9a8d4'];
                                    const hashColor = (s) => { if (s === '(sem squad)') return 'rgba(140,140,140,0.4)'; let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0xffff; return COLORS[h % COLORS.length]; };
                    const GERAL_ESCOPOS = [
                      { id: 'PROBLEMAS', nome: 'PROBLEMAS' },
                      { id: 'DEMANDA FAST', nome: 'DEMANDA FAST' },
                      { id: 'DEMANDA', nome: 'DEMANDA' },
                      { id: 'INCIDENTE', nome: 'INCIDENTE' },
                      { id: 'SOLICITACAO', nome: 'SOLICITACAO' },
                    ];
                    // Collect options from loaded tickets
                    const hasTickets = Array.isArray(ticketsCache) && ticketsCache.length > 0;
                    const geralKeys = new Set(GERAL_ESCOPOS.map(e => e.id.toUpperCase()));
                    const statusCounts = new Map();
                    const issueTypeCounts = new Map();
                    if (hasTickets) {
                      for (const t of ticketsCache) {
                        if (!geralKeys.has(String(t.escopo || '').toUpperCase())) continue;
                        const s = t.status ? String(t.status).trim() : '';
                        if (s) statusCounts.set(s, (statusCounts.get(s) || 0) + 1);
                        const it = t.issueType ? String(t.issueType).trim() : '';
                        if (it) issueTypeCounts.set(it, (issueTypeCounts.get(it) || 0) + 1);
                      }
                    }
                    const grupoSuporteCounts = new Map();
                    if (hasTickets) {
                      for (const t of ticketsCache) {
                        if (!geralKeys.has(String(t.escopo || '').toUpperCase())) continue;
                        const gs = t.grupoSuporte ? String(t.grupoSuporte).trim() : '';
                        if (gs) grupoSuporteCounts.set(gs, (grupoSuporteCounts.get(gs) || 0) + 1);
                      }
                    }
                    const allGrupoSuporte = [...grupoSuporteCounts.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => ({ id: s, nome: s }));
                    const grupoSolucionadorCounts = new Map();
                    // Escopos where both grupoSolucionador and grupoSuporte are populated
                    const ESCOPOS_GRUPO = new Set(['PROBLEMAS', 'DEMANDA FAST', 'INCIDENTE', 'SOLICITACAO']);
                    if (hasTickets) {
                      for (const t of ticketsCache) {
                        const escUp = String(t.escopo || '').toUpperCase();
                        if (!geralKeys.has(escUp)) continue;
                        const gs = t.grupoSolucionador ? String(t.grupoSolucionador).trim() : '';
                        if (gs) grupoSolucionadorCounts.set(gs, (grupoSolucionadorCounts.get(gs) || 0) + 1);
                        // Also count grupoSuporte for applicable escopos (avoids duplicates if same value)
                        if (ESCOPOS_GRUPO.has(escUp)) {
                          const gs2 = t.grupoSuporte ? String(t.grupoSuporte).trim() : '';
                          if (gs2 && gs2 !== gs) grupoSolucionadorCounts.set(gs2, (grupoSolucionadorCounts.get(gs2) || 0) + 1);
                        }
                      }
                    }
                    // Build grupo → contrato map from systems collection
                    const grupoToContratoMap = {};
                    for (const sys of systems) {
                      if (sys.grupoSuporte && sys.contratoNome) {
                        grupoToContratoMap[sys.grupoSuporte.trim()] = sys.contratoNome.trim();
                      }
                    }
                    // Enrich allGrupoSolucionador with contratoNome and sort by contrato → nome
                    const allGrupoSolucionador = [...grupoSolucionadorCounts.entries()]
                      .sort((a, b) => b[1] - a[1])
                      .map(([s]) => ({ id: s, nome: s, contratoNome: grupoToContratoMap[s] || '' }))
                      .sort((a, b) => {
                        const ca = a.contratoNome || '\uFFFF';
                        const cb = b.contratoNome || '\uFFFF';
                        if (ca !== cb) return ca.localeCompare(cb, 'pt-BR');
                        return a.nome.localeCompare(b.nome, 'pt-BR');
                      });
                    // Squad options (from squads list already loaded at component level)
                    const squadOptions = squads.map((s) => ({ id: s.id, nome: s.name || s.nome || s.id }));
                    const allStatuses = [...statusCounts.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => ({ id: s, nome: s }));
                    const allIssueTypes = [...issueTypeCounts.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => ({ id: s, nome: s }));

                    // Build filtered ticket list
                    // statusToFila: dynamic map from workflow_statuses (available in closure)
                    const getTicketFila = (t) => {
                      const s = t.status ? String(t.status).trim() : '';
                      // Priority: use dynamic map from workflow_statuses
                      if (statusToFila.size > 0) return statusToFila.get(s) || '';
                      // Fallback: static map
                      const esc = String(t.escopo || '').toUpperCase();
                      return (STATUS_FILA_BY_ESCOPO[esc] || new Map()).get(s) || '';
                    };
                    const filteredTickets = hasTickets ? ticketsCache.filter(t => {
                      const esc = String(t.escopo || '').toUpperCase();
                      if (!geralEscopoFilter.has(esc === 'SOLICITACAO' ? 'SOLICITACAO' : esc)) return false;
                      // Always exclude terminal/closed statuses (unless user explicitly selects them via status combobox)
                      const sRaw = t.status ? String(t.status).trim() : '';
                      // If workflowStatuses not yet loaded, skip filtering (show all)
                      // Once initialized from workflowStatuses, only the selected statuses pass
                      if (geralDateFrom || geralDateTo) {
                        const created = t.createdAt ? String(t.createdAt).slice(0, 10) : null;
                        if (!created) return false;
                        if (geralDateFrom && created < geralDateFrom) return false;
                        if (geralDateTo && created > geralDateTo) return false;
                      }
                      if (geralStatusFilter.size > 0) {
                        const s = t.status ? String(t.status).trim() : '';
                        if (!geralStatusFilter.has(s)) return false;
                      }
                      if (geralIssueTypeFilter.size > 0) {
                        const it = t.issueType ? String(t.issueType).trim() : '';
                        if (!geralIssueTypeFilter.has(it)) return false;
                      }
                      if (geralFilaFilter.size > 0) {
                        const fila = getTicketFila(t);
                        if (!geralFilaFilter.has(fila)) return false;
                      }
                      // GRUPO SOLUCIONADOR: skip for DEMANDA escopo
                      if (geralGrupoSolucionadorFilter.size > 0 && esc !== 'DEMANDA') {
                        const gs1 = t.grupoSolucionador ? String(t.grupoSolucionador).trim() : '';
                        const gs2 = t.grupoSuporte ? String(t.grupoSuporte).trim() : '';
                        if (!geralGrupoSolucionadorFilter.has(gs1) && !geralGrupoSolucionadorFilter.has(gs2)) return false;
                      }
                      if (geralSquadFilter.size > 0) {
                        const squadNames = resolveTicketSquadNames(t, systems, squads);
                        const matchSq = squadNames.some((name) => {
                          const sq = squads.find((s) => (s.name || s.nome || '') === name);
                          return sq && geralSquadFilter.has(sq.id);
                        });
                        if (!matchSq) return false;
                      }
                      return true;
                    }) : [];

                    // Aggregate status counts for unified bar
                    const unifiedStatusMap = {};
                    for (const t of filteredTickets) {
                      const s = t.status ? String(t.status).trim() : '(sem status)';
                      unifiedStatusMap[s] = (unifiedStatusMap[s] || 0) + 1;
                    }
                    const unifiedSorted = Object.entries(unifiedStatusMap).sort((a, b) => b[1] - a[1]);
                    const unifiedTotal = unifiedSorted.reduce((s, [, c]) => s + c, 0) || 1;

                    // Dynamic fila options from workflow_statuses; fallback to static
                    const FILAS_OPTIONS = filaOptionsFromWorkflow.length > 0
                      ? filaOptionsFromWorkflow.map(f => ({ id: f, nome: f }))
                      : [{ id: 'NTT Data', nome: 'NTT Data' }, { id: 'CPFL', nome: 'CPFL' }, { id: 'CPFL Prevista', nome: 'CPFL Prevista' }];
                    // Status placeholder: show exclusion indicator when no manual filter
                    const statusExcluded = geralStatusFilter.size === 0;
                    const statusPlaceholder = statusExcluded
                      ? `Excl. ${GERAL_STATUS_EXCLUIDOS.size} fechados`
                      : `${geralStatusFilter.size} selecionado(s)`;
                    const statusPlaceholderColor = statusExcluded ? '#f59e0b' : undefined;

                    const DEFAULT_DATE_FROM = '2024-01-01';
                    const DEFAULT_DATE_TO = new Date().toISOString().slice(0, 10);
                    const isDefault2 = geralDateFrom === DEFAULT_DATE_FROM && geralDateTo === DEFAULT_DATE_TO;

                    const filaIsDefault = geralFilaFilter.size === 2 && geralFilaFilter.has('NTT Data') && geralFilaFilter.has('CPFL');
                    const hasAnyFilter = geralStatusFilter.size > 0 || geralIssueTypeFilter.size > 0 ||
                      geralEscopoFilter.size < 5 || !filaIsDefault || geralGrupoSuporteFilter.size > 0 || geralGrupoSolucionadorFilter.size > 0 || geralSquadFilter.size > 0 || !isDefault2;

                    return (
                      <>
                        {/* Gráfico de barras verticais: Tickets Criados por Período */}
                        <OperacaoTicketsByPeriodChart
                          filteredTickets={filteredTickets}
                          radarEscopos={radar.escopos}
                          ticketsLoading={ticketsCacheLoading}
                          onLoadTickets={() => loadTicketsData(null)}
                          geralDateFrom={geralDateFrom}
                          geralDateTo={geralDateTo}
                          onDrillDirect={openDrillDirect}
                          onCardClick={handleGeralEscopoCardClick}
                          activeEscopoKeys={geralActiveEscopo}
                        />

                        {/* Donut chart: Com quem está a bola (by fila) */}
                        {(() => {
                          const FILA_COLORS = {
                            'NTT Data':     '#3b82f6',
                            'CPFL':         '#f97316',
                            'CPFL Prevista':'#f59e0b',
                            'Sem fila':     'rgba(255,255,255,0.15)',
                          };
                          // eslint-disable-next-line no-unused-vars
                          const filaCounts = {};
                          for (const t of filteredTickets) {
                            const fila = getTicketFila(t) || 'Sem fila';
                            filaCounts[fila] = (filaCounts[fila] || 0) + 1;
                          }
                          const totalFila = Object.values(filaCounts).reduce((a, b) => a + b, 0);
                          const filaEntries = Object.entries(filaCounts).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
                          const R = 70; const SW = 26; const CX = 100; const CY = 100;
                          const CIRC = 2 * Math.PI * R;
                          let accumulated = 0;
                          const segments = filaEntries.map(([fila, count]) => {
                            const dash = (count / (totalFila || 1)) * CIRC;
                            const seg = { fila, count, dash, offset: CIRC / 4 - accumulated };
                            accumulated += dash;
                            return seg;
                          });
                          if (totalFila === 0) return null;
                          return (
                            <Box mt="4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
                              <Flex align="center" justify="between" style={{ padding: '14px 20px', cursor: 'pointer', borderBottom: geralChartCollapsed.donut ? 'none' : '1px solid rgba(255,255,255,0.06)' }} onClick={() => toggleGeralChart('donut')}>
                                <div>
                                  <Text style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-12)', display: 'block' }}>Distribuição por Fila Responsável</Text>
                                  <Text size="1" color="gray">Do total filtrado, quanto está com cada fila responsável</Text>
                                </div>
                                <span style={{ fontSize: 18, color: 'var(--gray-9)', marginLeft: 12 }}>{geralChartCollapsed.donut ? '▶' : '▼'}</span>
                              </Flex>
                              {!geralChartCollapsed.donut && <Box style={{ padding: 20 }}>
                              <Flex align="center" gap="6" wrap="wrap">
                                {/* SVG Donut + Legend below */}
                                <Flex direction="column" align="center" style={{ flex: '0 0 260px', minWidth: 220 }}>
                                <Box style={{ position: 'relative', width: 220, height: 220, flexShrink: 0 }}>
                                  <svg width="220" height="220" viewBox="0 0 200 200">
                                    <circle cx={CX} cy={CY} r={R} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={SW} />
                                    {segments.map(({ fila, dash, offset }) => (
                                      <circle key={fila} cx={CX} cy={CY} r={R} fill="none"
                                        stroke={FILA_COLORS[fila] || '#888'}
                                        strokeWidth={SW}
                                        strokeDasharray={`${dash} ${CIRC - dash}`}
                                        strokeDashoffset={offset}
                                        strokeLinecap="butt"
                                        style={{ cursor: 'pointer', transition: 'stroke-opacity 0.2s' }}
                                        onClick={() => openDrillDirect(
                                          filteredTickets.filter(t => {
                                            const esc2 = String(t.escopo || '').toUpperCase();
                                            const s2 = t.status ? String(t.status).trim() : '';
                                            const fm2 = STATUS_FILA_BY_ESCOPO[esc2] || new Map();
                                            return (fm2.get(s2) || 'Sem fila') === fila;
                                          }),
                                          `Fila: ${fila}`
                                        )}
                                      />
                                    ))}
                                  </svg>
                                  <Box style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                                    <button
                                      type="button"
                                      disabled={drillLoading}
                                      onClick={() => openDrillDirect(filteredTickets, 'Total filtrado')}
                                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}
                                      title="Ver todos os tickets filtrados"
                                    >
                                      <span style={{ fontSize: 28, fontWeight: 900, color: 'var(--gray-12)', lineHeight: 1 }}>{formatNumber(totalFila)}</span>
                                      <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>filtrados</span>
                                    </button>
                                  </Box>
                                </Box>
                                {/* Legend below donut */}
                                <Box style={{ width: '100%', marginTop: 4 }}>
                                  {filaEntries.map(([fila, count]) => {
                                    const pct = ((count / (totalFila || 1)) * 100).toFixed(1);
                                    const color = FILA_COLORS[fila] || '#888';
                                    return (
                                      <button key={fila} type="button" disabled={drillLoading}
                                        onClick={() => openDrillDirect(
                                          filteredTickets.filter(t => {
                                            const esc2 = String(t.escopo || '').toUpperCase();
                                            const s2 = t.status ? String(t.status).trim() : '';
                                            const fm2 = STATUS_FILA_BY_ESCOPO[esc2] || new Map();
                                            return (fm2.get(s2) || 'Sem fila') === fila;
                                          }),
                                          `Fila: ${fila}`
                                        )}
                                        style={{ width: '100%', background: 'none', border: 'none', padding: '5px 0', cursor: 'pointer', textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                                        <Flex align="center" gap="2" justify="between">
                                          <Flex align="center" gap="2">
                                            <span style={{ width: 10, height: 10, borderRadius: 2, background: color, flexShrink: 0, display: 'inline-block' }} />
                                            <span style={{ fontSize: 11, color: 'var(--gray-11)', fontWeight: 500 }}>{fila}</span>
                                          </Flex>
                                          <Flex align="center" gap="2">
                                            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-12)' }}>{formatNumber(count)}</span>
                                            <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', minWidth: 36, textAlign: 'right' }}>{pct}%</span>
                                          </Flex>
                                        </Flex>
                                      </button>
                                    );
                                  })}
                                </Box>
                                </Flex>
                                {/* Squad horizontal bar chart: each row = squad, bar segmented by responsavel */}
                                {(() => {
                                  const RESP_COLORS = { 'NTT Data': '#3b82f6', 'CPFL': '#f97316', 'CPFL Prevista': '#f59e0b' };
                                  const RESP_ORDER = ['NTT Data', 'CPFL', 'CPFL Prevista'];
                                  const squadRespData = {};
                                  for (const t of filteredTickets) {
                                    const sqNames = resolveTicketSquadNames(t, systems, squads);
                                    const sqName = sqNames.length > 0 ? sqNames[0] : '(sem squad)';
                                    const fila = getTicketFila(t) || 'Sem fila';
                                    if (!squadRespData[sqName]) squadRespData[sqName] = {};
                                    squadRespData[sqName][fila] = (squadRespData[sqName][fila] || 0) + 1;
                                  }
                                  const squadEntries = Object.entries(squadRespData)
                                    .map(([sq, respCounts]) => ({ sq, total: Object.values(respCounts).reduce((a,b)=>a+b,0), respCounts }))
                                    .filter(e => e.total > 0 && e.sq !== '(sem squad)')
                                    .sort((a,b) => b.total - a.total)
                                    .slice(0, 10);
                                  if (squadEntries.length === 0) return null;
                                  const maxTotal = squadEntries[0].total || 1;
                                  return (
                                    <Box style={{ flex: '1 1 240px', minWidth: 200 }}>
                                      <Text size="1" color="gray" style={{ display: 'block', marginBottom: 8, fontWeight: 600, letterSpacing: '0.06em' }}>POR SQUAD · RESPONSÁVEL</Text>
                                      <Box style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                                        {squadEntries.map(({ sq, total, respCounts }) => {
                                          const barW = (total / maxTotal) * 100;
                                          return (
                                            <button key={sq} type="button" disabled={drillLoading}
                                              onClick={() => openDrillDirect(filteredTickets.filter(t => (resolveTicketSquadNames(t, systems, squads)[0] || '(sem squad)') === sq), `Squad: ${sq}`)}
                                              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                                              <Flex align="center" gap="2">
                                                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', minWidth: 60, flexShrink: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={sq}>{sq.length > 8 ? sq.slice(0, 7) + '…' : sq}</span>
                                                <Box style={{ flex: 1, height: 10, borderRadius: 99, background: 'rgba(255,255,255,0.07)', overflow: 'hidden', display: 'flex' }}>
                                                  {RESP_ORDER.map(resp => {
                                                    const c = respCounts[resp] || 0;
                                                    if (!c) return null;
                                                    return <Box key={resp} style={{ height: '100%', width: `${(c / total) * barW}%`, background: RESP_COLORS[resp] || '#888', flexShrink: 0 }} title={`${resp}: ${c}`} />;
                                                  })}
                                                </Box>
                                                <span style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.65)', minWidth: 32, textAlign: 'right', flexShrink: 0 }}>{total}</span>
                                              </Flex>
                                            </button>
                                          );
                                        })}
                                      </Box>
                                      {/* Legend */}
                                      <Flex gap="3" mt="2" style={{ flexWrap: 'wrap' }}>
                                        {RESP_ORDER.filter(r => squadEntries.some(e => e.respCounts[r])).map(resp => {
                                          const total = squadEntries.reduce((s, e) => s + (e.respCounts[resp] || 0), 0);
                                          return (
                                            <Flex key={resp} align="center" gap="1">
                                              <span style={{ width: 8, height: 8, borderRadius: 2, background: RESP_COLORS[resp], display: 'inline-block', flexShrink: 0 }} />
                                              <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>{resp}</span>
                                              <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', marginLeft: 2 }}>{total}</span>
                                            </Flex>
                                          );
                                        })}
                                      </Flex>
                                    </Box>
                                  );
                                })()}
                                {/* Aging distribution chart with responsavel segmentation */}
                                {(() => {
                                  const AGE_BUCKETS = [
                                    { label: '≤7d', max: 7, color: '#4ade80' },
                                    { label: '8-30d', max: 30, color: '#a3e635' },
                                    { label: '31-90d', max: 90, color: '#facc15' },
                                    { label: '91-180d', max: 180, color: '#f97316' },
                                    { label: '181-365d', max: 365, color: '#ef4444' },
                                    { label: '>1 ano', max: Infinity, color: '#a855f7' },
                                  ];
                                  const RESP_COLORS = { 'NTT Data': '#3b82f6', 'CPFL': '#f97316', 'CPFL Prevista': '#f59e0b' };
                                  const RESP_ORDER = ['NTT Data', 'CPFL', 'CPFL Prevista'];
                                  const now = Date.now();
                                  const ageCounts = AGE_BUCKETS.map(() => 0);
                                  const ageByResp = AGE_BUCKETS.map(() => ({ 'NTT Data': 0, 'CPFL': 0, 'CPFL Prevista': 0, 'Sem fila': 0 }));
                                  for (const t of filteredTickets) {
                                    const c = t.createdAt ? new Date(t.createdAt).getTime() : null;
                                    if (!c || isNaN(c)) continue;
                                    const ageDays = Math.floor((now - c) / 86400000);
                                    const fila = getTicketFila(t) || 'Sem fila';
                                    for (let i = 0; i < AGE_BUCKETS.length; i++) {
                                      const prevMax = i === 0 ? 0 : AGE_BUCKETS[i-1].max;
                                      if (ageDays <= AGE_BUCKETS[i].max && ageDays > prevMax) {
                                        ageCounts[i]++;
                                        if (ageByResp[i][fila] !== undefined) ageByResp[i][fila]++;
                                        else ageByResp[i]['Sem fila'] = (ageByResp[i]['Sem fila'] || 0) + 1;
                                        break;
                                      }
                                    }
                                  }
                                  const maxAge = Math.max(...ageCounts, 1);
                                  return (
                                    <Box style={{ flex: '1 1 280px', minWidth: 240 }}>
                                      <Text size="1" color="gray" style={{ display: 'block', marginBottom: 8, fontWeight: 600, letterSpacing: '0.06em' }}>AGING · RESPONSÁVEL</Text>
                                      <Box style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                                        {AGE_BUCKETS.map(({ label, color }, i) => {
                                          const total = ageCounts[i];
                                          if (total === 0) return (
                                            <Flex key={label} align="center" gap="2">
                                              <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.3)', minWidth: 52, flexShrink: 0 }}>{label}</span>
                                              <Box style={{ flex: 1, height: 12, borderRadius: 3, background: 'rgba(255,255,255,0.04)' }} />
                                              <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', minWidth: 20, textAlign: 'right', flexShrink: 0 }}>0</span>
                                            </Flex>
                                          );
                                          const barPct = (total / maxAge) * 100;
                                          return (
                                              <Flex key={label} align="center" gap="2">
                                                <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.55)', minWidth: 52, flexShrink: 0 }}>{label}</span>
                                                <Box style={{ flex: 1, height: 10, borderRadius: 3, background: 'rgba(255,255,255,0.07)', overflow: 'hidden', display: 'flex' }}>
                                                  {RESP_ORDER.map(resp => {
                                                    const c2 = ageByResp[i][resp] || 0;
                                                    if (!c2) return null;
                                                    const w = (c2 / total) * barPct;
                                                    return <Box key={resp} style={{ height: '100%', width: `${w}%`, background: RESP_COLORS[resp], flexShrink: 0, opacity: 0.85 }} title={`${resp}: ${c2}`} />;
                                                  })}
                                                </Box>
                                                <span style={{ fontSize: 10, fontWeight: 700, color: color, minWidth: 24, textAlign: 'right', flexShrink: 0 }}>{total}</span>
                                                {RESP_ORDER.filter(r => ageByResp[i][r] > 0).map(resp => (
                                                  <Flex key={resp} align="center" gap="1">
                                                    <span style={{ width: 6, height: 6, borderRadius: 1, background: RESP_COLORS[resp], display: 'inline-block', flexShrink: 0 }} />
                                                    <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.4)' }}>{ageByResp[i][resp]}</span>
                                                  </Flex>
                                                ))}
                                              </Flex>
                                          );
                                        })}
                                      </Box>
                                      {/* Legend */}
                                      <Flex gap="2" mt="2" style={{ flexWrap: 'wrap' }}>
                                        {RESP_ORDER.map(resp => (
                                          <Flex key={resp} align="center" gap="1">
                                            <span style={{ width: 7, height: 7, borderRadius: 1, background: RESP_COLORS[resp], display: 'inline-block', flexShrink: 0 }} />
                                            <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.4)' }}>{resp.replace('NTT Data', 'NTT').replace('CPFL Prevista', 'CPFLprev')}</span>
                                          </Flex>
                                        ))}
                                      </Flex>
                                    </Box>
                                  );
                                })()}
                              </Flex>
                              </Box>}
                            </Box>
                          );
                        })()}

                        {/* Chart: Barras por Escopo segmentadas por Squad */}
                        {(() => {
                          const ESCOPO_LABELS2 = { 'INCIDENTE': 'Incidente', 'PROBLEMAS': 'Problemas', 'DEMANDA': 'Demanda', 'DEMANDA FAST': 'Demanda Fast', 'SOLICITACAO': 'Solicitação' };
                          // Build: for each escopo → squad → count
                          const escopoSquadData = {};
                          const squadColorMap = {};
                          for (const t of filteredTickets) {
                            const esc = String(t.escopo || '').toUpperCase();
                            if (!ESCOPO_LABELS2[esc]) continue;
                            const sqNames = resolveTicketSquadNames(t, systems, squads);
                            const squadName = sqNames.length > 0 ? sqNames[0] : '(sem squad)';
                            if (!escopoSquadData[esc]) escopoSquadData[esc] = {};
                            escopoSquadData[esc][squadName] = (escopoSquadData[esc][squadName] || 0) + 1;
                            if (!squadColorMap[squadName]) squadColorMap[squadName] = hashColor(squadName);
                          }
                          const escopoSquadEntries = Object.entries(escopoSquadData)
                            .map(([esc, squadCounts]) => ({ esc, total: Object.values(squadCounts).reduce((a, b) => a + b, 0), squadCounts }))
                            .filter(e => e.total > 0)
                            .sort((a, b) => b.total - a.total);
                          if (escopoSquadEntries.length === 0) return null;
                          const maxEscopoSquadTotal = escopoSquadEntries[0].total || 1;
                          // Top squads across all escopos for legend
                          const squadTotals = {};
                          for (const { squadCounts } of escopoSquadEntries) {
                            for (const [sq, c] of Object.entries(squadCounts)) {
                              squadTotals[sq] = (squadTotals[sq] || 0) + c;
                            }
                          }
                          const topSquads = Object.entries(squadTotals).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([sq]) => sq);
                          return (
                            <Box mt="4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
                              <Flex align="center" justify="between" style={{ padding: '14px 20px', cursor: 'pointer', borderBottom: geralChartCollapsed.squad ? 'none' : '1px solid rgba(255,255,255,0.06)' }} onClick={() => toggleGeralChart('squad')}>
                                <Flex align="center" gap="3">
                                  <Text style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-12)' }}>Por Escopo · Squad</Text>
                                  <Flex align="center" gap="2" style={{ flexWrap: 'wrap' }}>
                                    {topSquads.map(sq => (
                                      <Flex key={sq} align="center" gap="1">
                                        <span style={{ width: 8, height: 8, borderRadius: 2, background: squadColorMap[sq] || '#888', flexShrink: 0, display: 'inline-block' }} />
                                        <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }}>{sq}</span>
                                      </Flex>
                                    ))}
                                  </Flex>
                                </Flex>
                                <span style={{ fontSize: 18, color: 'var(--gray-9)' }}>{geralChartCollapsed.squad ? '▶' : '▼'}</span>
                              </Flex>
                              {!geralChartCollapsed.squad && <Box style={{ padding: 20 }}>
                              <Box style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                {escopoSquadEntries.map(({ esc, total, squadCounts }) => {
                                  const barW = (total / maxEscopoSquadTotal) * 100;
                                  const squadEntries = Object.entries(squadCounts).sort((a, b) => b[1] - a[1]);
                                  return (
                                    <button key={esc} type="button" disabled={drillLoading}
                                      onClick={() => openDrillDirect(filteredTickets.filter(t => String(t.escopo || '').toUpperCase() === esc), `Escopo: ${ESCOPO_LABELS2[esc]}`)}
                                      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                                      <Flex align="center" gap="3">
                                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-12)', minWidth: 44, textAlign: 'right', flexShrink: 0 }}>{formatNumber(total)}</span>
                                        <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)', minWidth: 100, flexShrink: 0 }}>{ESCOPO_LABELS2[esc]}</span>
                                        <Box style={{ flex: 1, height: 10, borderRadius: 99, background: 'rgba(255,255,255,0.07)', overflow: 'hidden', display: 'flex' }}>
                                          {squadEntries.map(([sq, count]) => {
                                            if (!count) return null;
                                            const segW = (count / total) * barW;
                                            return <Box key={sq} style={{ height: '100%', width: `${segW}%`, background: squadColorMap[sq] || '#888', flexShrink: 0 }} title={`${sq}: ${count}`} />;
                                          })}
                                        </Box>
                                      </Flex>
                                    </button>
                                  );
                                })}
                              </Box>
                              {/* Top squads legend */}
                              <Box mt="3" style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 12 }}>
                                <Text size="1" color="gray" style={{ marginBottom: 8, display: 'block' }}>Top squads (todos os escopos)</Text>
                                <Flex gap="2" style={{ flexWrap: 'wrap' }}>
                                  {Object.entries(squadTotals).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([sq, cnt]) => (
                                    <button key={sq} type="button" disabled={drillLoading}
                                      onClick={() => openDrillDirect(
                                        filteredTickets.filter(t => { const names = resolveTicketSquadNames(t, systems, squads); return names.length > 0 ? names[0] === sq : sq === '(sem squad)'; }),
                                        `Squad: ${sq}`
                                      )}
                                      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                                      <Flex align="center" gap="1" style={{ padding: '3px 8px', borderRadius: 6, border: `1px solid ${squadColorMap[sq] || '#888'}44`, background: `${squadColorMap[sq] || '#888'}11` }}>
                                        <span style={{ width: 8, height: 8, borderRadius: 2, background: squadColorMap[sq] || '#888', display: 'inline-block', flexShrink: 0 }} />
                                        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', fontWeight: 600 }}>{sq}</span>
                                        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', marginLeft: 2 }}>{cnt}</span>
                                      </Flex>
                                    </button>
                                  ))}
                                </Flex>
                              </Box>
                              </Box>}
                            </Box>
                          );
                        })()}

                        {/* Chart 1: Barras por Escopo segmentadas por Fila */}
                        {(() => {
                          const FILA_COLORS = { 'NTT Data': '#3b82f6', 'CPFL': '#f97316', 'CPFL Prevista': '#f59e0b' };
                          const FILA_ORDER = ['NTT Data', 'CPFL', 'CPFL Prevista'];
                          const ESCOPO_LABELS = { 'INCIDENTE': 'Incidente', 'PROBLEMAS': 'Problemas', 'DEMANDA': 'Demanda', 'DEMANDA FAST': 'Demanda Fast', 'SOLICITACAO': 'Solicitação' };
                          // Build: for each escopo, count per fila (using dynamic statusToFila)
                          const escopoData = {};
                          for (const t of filteredTickets) {
                            const esc = String(t.escopo || '').toUpperCase();
                            if (!ESCOPO_LABELS[esc]) continue;
                            const fila = getTicketFila(t) || 'Sem fila';
                            if (!escopoData[esc]) escopoData[esc] = {};
                            escopoData[esc][fila] = (escopoData[esc][fila] || 0) + 1;
                          }
                          const escopoEntries = Object.entries(escopoData)
                            .map(([esc, filaCounts]) => ({ esc, total: Object.values(filaCounts).reduce((a, b) => a + b, 0), filaCounts }))
                            .filter(e => e.total > 0)
                            .sort((a, b) => b.total - a.total);
                          if (escopoEntries.length === 0) return null;
                          const maxEscopoTotal = escopoEntries[0].total || 1;
                          return (
                            <Box mt="4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
                              <Flex align="center" justify="between" style={{ padding: '14px 20px', cursor: 'pointer', borderBottom: geralChartCollapsed.escopo ? 'none' : '1px solid rgba(255,255,255,0.06)' }} onClick={() => toggleGeralChart('escopo')}>
                                <Flex align="center" gap="3">
                                  <Text style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-12)' }}>Por Escopo</Text>
                                  <Flex align="center" gap="3">
                                    {FILA_ORDER.map(f => (
                                      <Flex key={f} align="center" gap="1">
                                        <span style={{ width: 8, height: 8, borderRadius: 2, background: FILA_COLORS[f], flexShrink: 0, display: 'inline-block' }} />
                                        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>{f}</span>
                                      </Flex>
                                    ))}
                                  </Flex>
                                </Flex>
                                <span style={{ fontSize: 18, color: 'var(--gray-9)' }}>{geralChartCollapsed.escopo ? '▶' : '▼'}</span>
                              </Flex>
                              {!geralChartCollapsed.escopo && <Box style={{ padding: 20 }}>
                              <Box style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                {escopoEntries.map(({ esc, total, filaCounts }) => {
                                  const barW = (total / maxEscopoTotal) * 100;
                                  return (
                                    <button key={esc} type="button" disabled={drillLoading}
                                      onClick={() => openDrillDirect(filteredTickets.filter(t => String(t.escopo || '').toUpperCase() === esc), `Escopo: ${ESCOPO_LABELS[esc]}`)}
                                      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                                      <Flex align="center" gap="3">
                                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-12)', minWidth: 44, textAlign: 'right', flexShrink: 0 }}>{formatNumber(total)}</span>
                                        <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)', minWidth: 100, flexShrink: 0 }}>{ESCOPO_LABELS[esc]}</span>
                                        <Box style={{ flex: 1, height: 10, borderRadius: 99, background: 'rgba(255,255,255,0.07)', overflow: 'hidden', display: 'flex' }}>
                                          {FILA_ORDER.map(fila => {
                                            const count = filaCounts[fila] || 0;
                                            if (!count) return null;
                                            const segW = (count / total) * barW;
                                            return <Box key={fila} style={{ height: '100%', width: `${segW}%`, background: FILA_COLORS[fila], flexShrink: 0 }} />;
                                          })}
                                        </Box>
                                      </Flex>
                                    </button>
                                  );
                                })}
                              </Box>
                              </Box>}
                            </Box>
                          );
                        })()}

                        {/* Chart: Por Classificação */}
                        {(() => {
                          // Build: for each classificacao → count
                          const classifCounts = {};
                          for (const t of filteredTickets) {
                            const c = t.classificacao || t.classificacaoNome || '';
                            const label = typeof c === 'object' ? (c.classificacao || c.nome || '') : String(c || '');
                            if (!label || label === 'undefined' || label === 'null' || label === '') continue;
                            classifCounts[label] = (classifCounts[label] || 0) + 1;
                          }
                          const classifEntries = Object.entries(classifCounts).sort((a, b) => b[1] - a[1]);
                          if (classifEntries.length === 0) return null;
                          const maxClassif = classifEntries[0][1] || 1;
                          const totalClassif = classifEntries.reduce((s, [, c]) => s + c, 0);
                          return (
                            <Box mt="4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
                              <Flex align="center" justify="between" style={{ padding: '14px 20px', cursor: 'pointer', borderBottom: geralChartCollapsed.classif ? 'none' : '1px solid rgba(255,255,255,0.06)' }} onClick={() => toggleGeralChart('classif')}>
                                <div>
                                  <Text style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-12)', display: 'block' }}>Por Classificação</Text>
                                  <Text size="1" color="gray">{totalClassif} tickets classificados em {classifEntries.length} categoria(s)</Text>
                                </div>
                                <span style={{ fontSize: 18, color: 'var(--gray-9)', marginLeft: 12 }}>{geralChartCollapsed.classif ? '▶' : '▼'}</span>
                              </Flex>
                              {!geralChartCollapsed.classif && <Box style={{ padding: 20 }}>
                              <Box style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {classifEntries.slice(0, 20).map(([label, count]) => {
                                  const barW = (count / maxClassif) * 100;
                                  const pct = ((count / (totalClassif || 1)) * 100).toFixed(1);
                                  return (
                                    <button key={label} type="button" disabled={drillLoading}
                                      onClick={() => openDrillDirect(
                                        filteredTickets.filter(t => {
                                          const c = t.classificacao || t.classificacaoNome || '';
                                          const l = typeof c === 'object' ? (c.classificacao || c.nome || '') : String(c || '');
                                          return l === label;
                                        }),
                                        `Classificação: ${label}`
                                      )}
                                      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                                      <Flex align="center" gap="3">
                                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-12)', minWidth: 44, textAlign: 'right', flexShrink: 0 }}>{count}</span>
                                        <Flex align="center" gap="2" style={{ minWidth: 240, flexShrink: 0, overflow: 'hidden' }}>
                                          <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={label}>{label}</span>
                                          {classifToResponsavel.get(label) && (
                                            <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 5px', borderRadius: 5, background: classifToResponsavel.get(label) === 'NTT Data' ? 'rgba(56,189,248,0.15)' : 'rgba(34,197,94,0.15)', color: classifToResponsavel.get(label) === 'NTT Data' ? '#38bdf8' : '#22c55e', border: `1px solid ${classifToResponsavel.get(label) === 'NTT Data' ? 'rgba(56,189,248,0.4)' : 'rgba(34,197,94,0.4)'}`, whiteSpace: 'nowrap', flexShrink: 0 }}>
                                              {classifToResponsavel.get(label)}
                                            </span>
                                          )}
                                        </Flex>
                                        <Box style={{ flex: 1, height: 8, borderRadius: 99, background: 'rgba(255,255,255,0.07)', overflow: 'hidden', display: 'flex', alignItems: 'center' }}>
                                          <Box style={{ height: '100%', width: `${barW}%`, background: 'linear-gradient(90deg, #a78bfa, #818cf8)', borderRadius: 99, transition: 'width 0.5s ease', opacity: 0.85 }} />
                                        </Box>
                                        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', minWidth: 38, textAlign: 'right', flexShrink: 0 }}>{pct}%</span>
                                      </Flex>
                                    </button>
                                  );
                                })}
                                {classifEntries.length > 20 && (
                                  <Text size="1" color="gray" style={{ marginTop: 4 }}>+{classifEntries.length - 20} outras classificações</Text>
                                )}
                              </Box>
                              </Box>}
                            </Box>
                          );
                        })()}

                        {/* Chart: Por Status — raias por fila, mesma escala global */}
                        {(() => {
                          const FILA_DEFS2 = [
                            { fila: 'NTT Data',      color: '#3b82f6', border: 'rgba(59,130,246,0.4)', bg: 'rgba(59,130,246,0.06)', label: 'Aguardando ação do time da operação' },
                            { fila: 'CPFL',          color: '#f97316', border: 'rgba(249,115,22,0.4)', bg: 'rgba(249,115,22,0.06)', label: 'Aguardando ação do cliente' },
                            { fila: 'CPFL Prevista', color: '#f59e0b', border: 'rgba(245,158,11,0.4)', bg: 'rgba(245,158,11,0.06)', label: 'Na fila de pré-análise CPFL' },
                          ];
                          // Build: for each fila → map of status → count (using dynamic statusToFila)
                          const filaStatusData = {};
                          let globalMax = 0;
                          for (const t of filteredTickets) {
                            const s = t.status ? String(t.status).trim() : '(sem status)';
                            const fila = getTicketFila(t) || 'Sem fila';
                            if (!filaStatusData[fila]) filaStatusData[fila] = {};
                            filaStatusData[fila][s] = (filaStatusData[fila][s] || 0) + 1;
                            if (filaStatusData[fila][s] > globalMax) globalMax = filaStatusData[fila][s];
                          }
                          if (globalMax === 0) return null;
                          const totalAll2 = filteredTickets.length || 1;
                          return (
                            <Box mt="4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
                              <Flex align="center" justify="between" style={{ padding: '14px 20px', cursor: 'pointer', borderBottom: geralChartCollapsed.status ? 'none' : '1px solid rgba(255,255,255,0.06)' }} onClick={() => toggleGeralChart('status')}>
                                <div>
                                  <Text style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-12)', display: 'block' }}>Por Status</Text>
                                  <Text size="1" color="gray">Todas as barras usam a mesma escala, o tamanho é proporcional ao volume</Text>
                                </div>
                                <span style={{ fontSize: 18, color: 'var(--gray-9)', marginLeft: 12 }}>{geralChartCollapsed.status ? '▶' : '▼'}</span>
                              </Flex>
                              {!geralChartCollapsed.status && <Box style={{ padding: '0 20px 20px' }}>
                              <Box style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 16 }}>
                                {FILA_DEFS2.map(({ fila, color, border, bg, label }) => {
                                  const statusMap = filaStatusData[fila] || {};
                                  const statusEntries2 = Object.entries(statusMap).sort((a, b) => b[1] - a[1]);
                                  if (statusEntries2.length === 0) return null;
                                  const filaTotal2 = statusEntries2.reduce((acc, [, c]) => acc + c, 0);
                                  const pctTotal2 = ((filaTotal2 / totalAll2) * 100).toFixed(0);
                                  return (
                                    <Box key={fila} style={{ borderLeftWidth: 3, borderLeftStyle: 'solid', borderLeftColor: color, background: bg, borderRadius: '0 10px 10px 0', padding: '14px 20px' }}>
                                      {/* Header */}
                                      <Flex align="center" justify="between" mb="3">
                                        <Flex align="center" gap="2">
                                          <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 5, background: `${color}20`, color, border: `1px solid ${border}` }}>{fila}</span>
                                          <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>{label}</span>
                                        </Flex>
                                        <button type="button" disabled={drillLoading}
                                          onClick={() => openDrillDirect(
                                            filteredTickets.filter(t => (getTicketFila(t) || '') === fila),
                                            `Fila: ${fila}`
                                          )}
                                          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'right' }}>
                                          <span style={{ fontSize: 20, fontWeight: 900, color: 'var(--gray-12)' }}>{formatNumber(filaTotal2)}</span>
                                          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', marginLeft: 6 }}>tickets · {pctTotal2}% do total</span>
                                        </button>
                                      </Flex>
                                      {/* Status bars using global scale */}
                                      <Box style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                        {statusEntries2.map(([status, count]) => {
                                          const barW = (count / globalMax) * 100;
                                          return (
                                            <button key={status} type="button" disabled={drillLoading}
                                              onClick={() => openDrillDirect(
                                                filteredTickets.filter(t => (getTicketFila(t) || '') === fila && (t.status || '').trim() === status),
                                                `${fila} · ${status}`
                                              )}
                                              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                                              <Flex align="center" gap="3">
                                                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-12)', minWidth: 44, textAlign: 'right', flexShrink: 0 }}>{formatNumber(count)}</span>
                                                <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)', minWidth: 220, flexShrink: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={status}>{status}</span>
                                                <Box style={{ flex: 1, height: 10, borderRadius: 99, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                                                  <Box style={{ height: '100%', width: `${barW}%`, background: color, borderRadius: 99, transition: 'width 0.5s ease', opacity: 0.9 }} />
                                                </Box>
                                              </Flex>
                                            </button>
                                          );
                                        })}
                                      </Box>
                                    </Box>
                                  );
                                })}
                              </Box>
                              </Box>}
                            </Box>
                          );
                        })()}
                      </>
                    );
                  })()}
                </>
              ) : activeEscopoTab === 'EFICIENCIA' ? (
                ticketsCache === null ? (
                  <TabLoadBanner
                    tabLabel="Eficiência (todos os escopos)"
                    onLoad={() => loadTicketsData(null)}
                    loading={ticketsCacheLoading}
                  />
                ) : (
                  (() => {
                    const filteredTicketsAll = filterTickets(ticketsCache, filters, squadGrupoMap || new Map());
                    return <OperacaoEfficiencyChart tickets={filteredTicketsAll} />;
                  })()
                )
              ) : activeEscopoTab === 'OBSERVABILIDADE' ? (
                (() => {
                  const KEY_ESCOPOS_OBS = ['PROBLEMAS', 'DEMANDA', 'DEMANDA FAST', 'INCIDENTE', 'SOLICITACAO', 'CATALOGO'];
                  const allLoadedObs = KEY_ESCOPOS_OBS.every((e) => loadedEscopos.has(e));
                  if (!allLoadedObs || ticketsCache === null) {
                    return (
                      <TabLoadBanner
                        tabLabel="Observabilidade (todos os escopos)"
                        onLoad={() => loadTicketsData(null)}
                        loading={ticketsCacheLoading}
                      />
                    );
                  }
                  // obsActiveTickets: same full filter as GERAL (with status+date) → consistent "Abertos Hoje"
                  const _obsBase = (t) => {
                    const esc = String(t.escopo || '').toUpperCase();
                    if (!geralEscopoFilter.has(esc)) return false;
                    if (geralGrupoSolucionadorFilter.size > 0 && esc !== 'DEMANDA') {
                      const gs1 = t.grupoSolucionador ? String(t.grupoSolucionador).trim() : '';
                      const gs2 = t.grupoSuporte ? String(t.grupoSuporte).trim() : '';
                      if (!geralGrupoSolucionadorFilter.has(gs1) && !geralGrupoSolucionadorFilter.has(gs2)) return false;
                    }
                    if (geralSquadFilter.size > 0) {
                      const sqNames = resolveTicketSquadNames(t, systems, squads);
                      const matchSq = sqNames.some(name => { const sq = squads.find(s => (s.name||s.nome||'')===name); return sq && geralSquadFilter.has(sq.id); });
                      if (!matchSq) return false;
                    }
                    return true;
                  };
                  // Active (backlog) tickets = same filters as GERAL (status+date included)
                  const obsActiveTickets = Array.isArray(ticketsCache) ? ticketsCache.filter(t => {
                    if (!_obsBase(t)) return false;
                    const created = t.createdAt ? String(t.createdAt).slice(0, 10) : null;
                    if (!created) return false;
                    if (geralDateFrom && created < geralDateFrom) return false;
                    if (geralDateTo && created > geralDateTo) return false;
                    if (geralStatusFilter.size > 0) {
                      if (!geralStatusFilter.has(String(t.status || '').trim())) return false;
                    }
                    return true;
                  }) : [];
                  // All tickets (escopo+squad+grupo, no status/date filter) = for concluded/cancelled cohort bars
                  const obsAllTickets = Array.isArray(ticketsCache) ? ticketsCache.filter(_obsBase) : [];
                  return (
                    <OperacaoObservabilidade
                      tickets={obsActiveTickets}
                      allTickets={obsAllTickets}
                      onDrillTickets={openDrillDirect}
                      systems={systems}
                      squads={squads}
                      workflowStatuses={workflowStatuses}
                    />
                  );
                })()
              ) : (
                (() => {
                  const escopoLoaded = loadedEscopos.has(activeEscopoTab);
                  if (!escopoLoaded) {
                    // Auto-loading is in progress — show inline spinner
                    return (
                      <Flex align="center" justify="center" gap="3" style={{ padding: 48 }}>
                        <Loader2 size={22} color="#38bdf8" className="spin" />
                        <Text size="2" color="gray">Carregando dados da aba {visibleTabs.find((t) => t.value === activeEscopoTab)?.label || activeEscopoTab}…</Text>
                      </Flex>
                    );
                  }
                  const tabCard = geralCards.find((c) => c.key === activeEscopoTab) || {
                    key: activeEscopoTab,
                    label: activeEscopoTab,
                    total: 0,
                    color: '#22d3ee',
                  };
                  const escopoTickets = Array.isArray(ticketsCache)
                    ? filterTickets(
                        ticketsCache.filter(
                          (t) => String(t.escopo || '').toUpperCase() === String(activeEscopoTab).toUpperCase()
                        ),
                        filters,
                        squadGrupoMap || new Map()
                      )
                    : [];
                  // ── DEMANDA: visão enriquecida por fluxo de status ──────────────────
                  if (activeEscopoTab === 'DEMANDA' || activeEscopoTab === 'DEMANDA FAST') {
                    // todayStr / plus1Str / plus2Str are defined at component scope above

                    // Compute due-date filtered base tickets
                    const dueDateFilteredEscopoTickets = (() => {
                      if (!selectedDueDateFilter) return escopoTickets;
                      const todayStrDD = new Date().toISOString().slice(0, 10);
                      const d1DD = new Date(); d1DD.setDate(d1DD.getDate() + 1);
                      const d2DD = new Date(); d2DD.setDate(d2DD.getDate() + 2);
                      const plus1StrDD = d1DD.toISOString().slice(0, 10);
                      const plus2StrDD = d2DD.toISOString().slice(0, 10);
                      const DATE_FIELDS_DD = ['dataFimDesenvolvimento', 'dataFimTesteInterno', 'dataFimTesteQa', 'dataFimHomologacao', 'dataConclusao'];
                      const getDates = (t) => DATE_FIELDS_DD.map((f) => t[f] ? String(t[f]).slice(0, 10) : null).filter(Boolean);
                      if (selectedDueDateFilter === 'today') {
                        return escopoTickets.filter((t) => getDates(t).includes(todayStrDD));
                      }
                      return escopoTickets.filter((t) => {
                        const dates = getDates(t);
                        return dates.includes(plus1StrDD) || dates.includes(plus2StrDD);
                      });
                    })();

                    // Compute squad-filtered tickets when a squad is selected from the chart
                    const squadFilteredTickets = (() => {
                      if (!selectedSquadFilter) return dueDateFilteredEscopoTickets;
                      const { name: sqName, mode: sqMode } = selectedSquadFilter;
                      if (sqMode === 'none') {
                        return dueDateFilteredEscopoTickets.filter((t) => getTicketSquads(t, systems, squads).length === 0);
                      }
                      if (sqMode === 'exclusive') {
                        return dueDateFilteredEscopoTickets.filter((t) => {
                          const arr = getTicketSquads(t, systems, squads);
                          return arr.length === 1 && arr[0] === sqName;
                        });
                      }
                      if (sqMode === 'cross') {
                        return dueDateFilteredEscopoTickets.filter((t) => {
                          const arr = getTicketSquads(t, systems, squads);
                          return arr.length > 1 && arr.includes(sqName);
                        });
                      }
                      // mode === 'all'
                      return dueDateFilteredEscopoTickets.filter((t) => getTicketSquads(t, systems, squads).includes(sqName));
                    })();

                    // Priority filter applied on top of squad filter
                    const prioFilteredTickets = selectedPriorityFilter
                      ? squadFilteredTickets.filter((t) => {
                          const pLabel = t.prioridadeInterna != null
                            ? String(t.prioridadeInterna)
                            : (t.priority || 'Sem prioridade');
                          return pLabel === selectedPriorityFilter;
                        })
                      : squadFilteredTickets;

                    // Vuln + Natureza filters
                    const vulnNaturezaFilteredTickets = (() => {
                      let base = prioFilteredTickets;
                      if (demandaVulnerabFilter) base = base.filter((t) => t.demandaVulnerabilidade === 'Sim');
                      if (selectedNaturezaFilter.size > 0) {
                        base = base.filter((t) => selectedNaturezaFilter.has(t.naturezaIniciativa || t.naturezaOperacao || ''));
                      }
                      return base;
                    })();

                    // Natureza options from escopo tickets
                    const naturezaOptions = [...new Set(escopoTickets.map((t) => t.naturezaIniciativa || t.naturezaOperacao).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

                    // When in "impedidas mode", visibleTickets = only impedidas within active status filters
                    const visibleTickets = (() => {
                      if (filteringImpedidas && demandaStatusFilters.size > 0) {
                        return vulnNaturezaFilteredTickets.filter(
                          (t) => t.impedimento === true && demandaStatusFilters.has(String(t.status || '').trim())
                        );
                      }
                      if (demandaStatusFilters.size > 0) {
                        return vulnNaturezaFilteredTickets.filter((t) => demandaStatusFilters.has(String(t.status || '').trim()));
                      }
                      return vulnNaturezaFilteredTickets;
                    })();
                    const totalDemandas = visibleTickets.length;
                    const totalImpedidas = filteringImpedidas
                      ? totalDemandas
                      : visibleTickets.filter((t) => t.impedimento === true).length;
                    // When in impedidas mode, status card counts show only impedidas per status
                    const statusCounts = {};
                    const baseForCounts = filteringImpedidas
                      ? prioFilteredTickets.filter((t) => t.impedimento === true)
                      : prioFilteredTickets;
                    for (const t of baseForCounts) {
                      const s = t.status ? String(t.status).trim() : '';
                      if (s) statusCounts[s] = (statusCounts[s] || 0) + 1;
                    }

                    const handleToggleDemandaStatus = (status) => {
                      // Clicking a card always exits impedidas mode
                      setFilteringImpedidas(false);
                      const next = new Set(demandaStatusFilters);
                      if (next.has(status)) {
                        next.delete(status);
                      } else {
                        next.add(status);
                      }
                      setDemandaStatusFilters(next);
                      if (next.size === 0) {
                        openDrillDirect(squadFilteredTickets, selectedSquadFilter
                          ? `Squad: ${selectedSquadFilter.name === '-' ? '(sem squad)' : selectedSquadFilter.name}`
                          : 'Demandas');
                        return;
                      }
                      const filtered = squadFilteredTickets.filter((t) =>
                        next.has(String(t.status || '').trim())
                      );
                      const squadLabel = selectedSquadFilter
                        ? `Squad: ${selectedSquadFilter.name === '-' ? '(sem squad)' : selectedSquadFilter.name} · `
                        : '';
                      const label = `${squadLabel}Demandas · ${[...next].join(' + ')}`;
                      openDrillDirect(filtered, label);
                    };

                        const StatusCard = ({ status, responsible }) => {
                      const count = statusCounts[status] || 0;
                      const rs = RESPONSIBLE_STYLE[responsible] || RESPONSIBLE_STYLE['NTT Data'];
                      const isActive = demandaStatusFilters.has(status);
                      const hasFilter = demandaStatusFilters.size > 0;
                      // Dimmed when a filter is active but this card is not selected
                      const isDimmed = hasFilter && !isActive;
                      return (
                        <button
                          type="button"
                          onClick={() => handleToggleDemandaStatus(status)}
                          disabled={drillLoading}
                          style={{
                            background: isActive
                              ? 'rgba(56,213,169,0.08)'
                              : isDimmed
                              ? 'rgba(255,255,255,0.01)'
                              : 'rgba(255,255,255,0.02)',
                            border: isActive
                              ? '1px solid rgba(56,213,169,0.7)'
                              : isDimmed
                              ? '1px solid rgba(255,255,255,0.04)'
                              : count > 0
                              ? '1px solid rgba(56,213,169,0.3)'
                              : '1px solid rgba(255,255,255,0.07)',
                            borderRadius: 10,
                            padding: '10px 14px',
                            width: 120,
                            flex: '0 0 120px',
                            textAlign: 'left',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4,
                            boxShadow: isActive ? '0 0 0 2px rgba(56,213,169,0.18)' : 'none',
                            opacity: isDimmed ? 0.3 : 1,
                            transition: 'border 0.15s, box-shadow 0.15s, opacity 0.15s',
                          }}
                          title={`Filtrar: ${status}`}
                        >
                          <span style={{
                            fontSize: 28,
                            fontWeight: 900,
                            lineHeight: 1,
                            color: count > 0 ? '#f0f0f0' : 'rgba(255,255,255,0.25)',
                          }}>
                            {count}
                          </span>
                          <span style={{
                            fontSize: 11,
                            lineHeight: 1.3,
                            color: count > 0 ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.28)',
                            whiteSpace: 'normal',
                          }}>
                            {status}
                          </span>
                          <span style={{
                            marginTop: 4,
                            display: 'inline-block',
                            padding: '2px 7px',
                            borderRadius: 4,
                            fontSize: 10,
                            fontWeight: 700,
                            background: rs.bg,
                            color: rs.color,
                            border: `1px solid ${rs.border}`,
                            width: 'fit-content',
                          }}>
                            {responsible}
                          </span>
                        </button>
                      );
                    };

                    return (
                      <Box mt="1">
                        {/* ── Filtros: Squad / Vulnerabilidade / Natureza Iniciativa ── */}
                        <Box mb="3" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '10px 14px' }}>
                          {/* Row 1: Squad pills + Vulnerabilidade + Natureza combobox */}
                          <Flex wrap="wrap" align="center" gap="2">
                            <span style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', flexShrink: 0 }}>SQUAD</span>
                            {squads.slice().sort((a, b) => (a.name || '').localeCompare(b.name || '')).map((sq) => {
                              const sqKey = sq.sigla || sq.name || sq.nome || sq.id;
                              const isActive = selectedSquadFilter?.name === sqKey && selectedSquadFilter?.mode === 'all';
                              return (
                                <button key={sq.id} type="button"
                                  onClick={() => {
                                    if (isActive) {
                                      setSelectedSquadFilter(null);
                                      setDemandaStatusFilters(new Set());
                                      setFilteringImpedidas(false);
                                    } else {
                                      setSelectedSquadFilter({ name: sqKey, mode: 'all' });
                                      setDemandaStatusFilters(new Set());
                                      setFilteringImpedidas(false);
                                    }
                                  }}
                                  style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 10, cursor: 'pointer', userSelect: 'none', border: isActive ? '1px solid rgba(99,102,241,0.7)' : '1px solid rgba(255,255,255,0.12)', background: isActive ? 'rgba(99,102,241,0.2)' : 'rgba(255,255,255,0.04)', color: isActive ? '#a5b4fc' : 'rgba(255,255,255,0.55)', transition: 'all 0.12s' }}
                                >
                                  {sq.sigla || sq.name || sq.nome}
                                </button>
                              );
                            })}
                            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer', userSelect: 'none', padding: '3px 8px', borderRadius: 6, border: demandaVulnerabFilter ? '1px solid rgba(239,68,68,0.5)' : '1px solid rgba(255,255,255,0.12)', background: demandaVulnerabFilter ? 'rgba(239,68,68,0.1)' : 'transparent', color: demandaVulnerabFilter ? '#f87171' : 'rgba(255,255,255,0.55)', transition: 'all 0.12s', flexShrink: 0 }}>
                              <input type="checkbox" checked={demandaVulnerabFilter} onChange={(e) => setDemandaVulnerabFilter(e.target.checked)} style={{ accentColor: '#ef4444', width: 12, height: 12 }} />
                              🔒 Vulnerabilidade
                            </label>
                            {naturezaOptions.length > 0 && (
                              <Box style={{ flexShrink: 0, minWidth: 0 }}>
                                <OperacaoMultiCombobox
                                  label=""
                                  placeholder="Natureza Iniciativa"
                                  options={naturezaOptions.map((n) => ({ id: n, nome: n }))}
                                  selected={selectedNaturezaFilter}
                                  onChange={setSelectedNaturezaFilter}
                                  formatOption={(item) => item.nome}
                                />
                              </Box>
                            )}
                            {(selectedSquadFilter || demandaVulnerabFilter || selectedNaturezaFilter.size > 0) && (
                              <button type="button" onClick={() => { setSelectedSquadFilter(null); setDemandaVulnerabFilter(false); setSelectedNaturezaFilter(new Set()); setDemandaStatusFilters(new Set()); setFilteringImpedidas(false); }} style={{ fontSize: 10, padding: '3px 8px', background: 'none', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, cursor: 'pointer', color: 'rgba(255,255,255,0.35)', marginLeft: 'auto', flexShrink: 0 }}>Limpar</button>
                            )}
                          </Flex>
                        </Box>
                        {/* ── Cabeçalho: total + impedidas ── */}
                        <Box mb="4" style={{ paddingBottom: 16, borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                          <Text style={{ fontSize: 11, letterSpacing: '0.1em', color: 'rgba(255,255,255,0.3)', fontWeight: 700, display: 'block', marginBottom: 8 }}>
                            VISÃO GERAL
                          </Text>
                          <Flex align="center" gap="4" wrap="wrap">
                            <button
                              type="button"
                              onClick={() => {
                                if (selectedSquadFilter || demandaStatusFilters.size > 0) {
                                  openDrillDirect(visibleTickets, drillLabel || 'Demandas');
                                } else {
                                  openDrill('DEMANDA', 'Demandas');
                                }
                              }}
                              disabled={drillLoading}
                              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', lineHeight: 1 }}
                            >
                              <span style={{ fontSize: 52, fontWeight: 900, color: '#38bdf8', lineHeight: 1 }}>
                                {formatNumber(totalDemandas)}
                              </span>
                            </button>
                            <Box>
                              <Text weight="bold" style={{ fontSize: 13, color: 'var(--gray-11)', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', marginBottom: 6 }}>
                                {activeEscopoTab === 'DEMANDA FAST' ? 'DEMANDA FAST NO ROADMAP' : 'DEMANDAS NO ROADMAP'}
                              </Text>
                              {totalImpedidas > 0 && (
                                  <button
                                  type="button"
                                  onClick={() => {
                                    const statusesWithImpedidas = new Set(
                                      squadFilteredTickets
                                        .filter((t) => t.impedimento === true)
                                        .map((t) => String(t.status || '').trim())
                                        .filter(Boolean)
                                    );
                                    setDemandaStatusFilters(statusesWithImpedidas);
                                    setFilteringImpedidas(true);
                                    const imp = squadFilteredTickets.filter(
                                      (t) => t.impedimento === true
                                    );
                                    const squadLabel = selectedSquadFilter
                                      ? `Squad: ${selectedSquadFilter.name === '-' ? '(sem squad)' : selectedSquadFilter.name} · `
                                      : '';
                                    openDrillDirect(imp, `${squadLabel}Impedidas · ${[...statusesWithImpedidas].join(' + ')}`);
                                  }}
                                  disabled={drillLoading}
                                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                                >
                                  <Flex align="center" gap="1" style={{ background: 'rgba(234,179,8,0.12)', border: '1px solid rgba(234,179,8,0.35)', borderRadius: 6, padding: '3px 10px', width: 'fit-content' }}>
                                    <Text size="1">🚧</Text>
                                    <Text size="1" weight="bold" style={{ color: '#eab308' }}>{formatNumber(totalImpedidas)} impedida(s)</Text>
                                  </Flex>
                                </button>
                              )}
                            </Box>
                            {(selectedSquadFilter || demandaStatusFilters.size > 0 || selectedDueDateFilter || selectedPriorityFilter) && (
                              <Flex gap="1" wrap="wrap" align="center" style={{ marginLeft: 4 }}>
                                {selectedDueDateFilter && (
                                  <span
                                    style={{
                                      display: 'inline-flex', alignItems: 'center', gap: 4,
                                      background: selectedDueDateFilter === 'today' ? 'rgba(239,68,68,0.12)' : 'rgba(234,179,8,0.12)',
                                      border: `1px solid ${selectedDueDateFilter === 'today' ? 'rgba(239,68,68,0.5)' : 'rgba(234,179,8,0.5)'}`,
                                      borderRadius: 6, padding: '3px 8px',
                                      fontSize: 11, color: selectedDueDateFilter === 'today' ? '#f97316' : '#fbbf24',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    📅 {selectedDueDateFilter === 'today' ? 'Vence Hoje' : 'Vence em 2 dias'}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedDueDateFilter(null);
                                        setDemandaStatusFilters(new Set());
                                        setFilteringImpedidas(false);
                                        openDrillDirect(
                                          selectedSquadFilter ? squadFilteredTickets : escopoTickets,
                                          selectedSquadFilter
                                            ? `Squad: ${selectedSquadFilter.name === '-' ? '(sem squad)' : selectedSquadFilter.name}`
                                            : 'Demandas'
                                        );
                                      }}
                                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 0, lineHeight: 1, fontSize: 13, marginLeft: 1 }}
                                      title="Remover filtro de data"
                                    >
                                      ×
                                    </button>
                                  </span>
                                )}
                                {selectedPriorityFilter && (
                                  <span
                                    style={{
                                      display: 'inline-flex', alignItems: 'center', gap: 4,
                                      background: 'rgba(251,146,60,0.12)',
                                      border: '1px solid rgba(251,146,60,0.5)',
                                      borderRadius: 6, padding: '3px 8px',
                                      fontSize: 11, color: '#fb923c',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    🎯 Prioridade: {selectedPriorityFilter}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedPriorityFilter(null);
                                        setDrillEscopo(null); setDrillTickets([]); setDrillLabel(''); setDrillError('');
                                      }}
                                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 0, lineHeight: 1, fontSize: 13, marginLeft: 1 }}
                                      title="Remover filtro de prioridade"
                                    >
                                      ×
                                    </button>
                                  </span>
                                )}
                                {selectedSquadFilter && (
                                  <span
                                    style={{
                                      display: 'inline-flex', alignItems: 'center', gap: 4,
                                      background: 'rgba(168,85,247,0.12)',
                                      border: '1px solid rgba(168,85,247,0.5)',
                                      borderRadius: 6, padding: '3px 8px',
                                      fontSize: 11, color: '#c084fc',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    Squad: {selectedSquadFilter.name === '-' ? '(sem squad)' : selectedSquadFilter.name}
                                    {selectedSquadFilter.mode !== 'all' && selectedSquadFilter.mode !== 'none' && (
                                      <span style={{ opacity: 0.65, fontSize: 10 }}>
                                        {' '}({selectedSquadFilter.mode === 'exclusive' ? 'exclusiva' : 'cross'})
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedSquadFilter(null);
                                        setDemandaStatusFilters(new Set());
                                        setFilteringImpedidas(false);
                                        setDrillEscopo(null);
                                        setDrillTickets([]);
                                        setDrillLabel('');
                                        setDrillError('');
                                      }}
                                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 0, lineHeight: 1, fontSize: 13, marginLeft: 1 }}
                                      title="Remover filtro de squad"
                                    >
                                      ×
                                    </button>
                                  </span>
                                )}
                                {[...demandaStatusFilters].map((s) => (
                                  <span
                                    key={s}
                                    style={{
                                      display: 'inline-flex', alignItems: 'center', gap: 4,
                                      background: 'rgba(56,213,169,0.10)',
                                      border: '1px solid rgba(56,213,169,0.45)',
                                      borderRadius: 6, padding: '3px 8px',
                                      fontSize: 11, color: '#5eead4',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {s}
                                    <button
                                      type="button"
                                      onClick={() => handleToggleDemandaStatus(s)}
                                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 0, lineHeight: 1, fontSize: 13, marginLeft: 1 }}
                                      title={`Remover filtro: ${s}`}
                                    >
                                      ×
                                    </button>
                                  </span>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDemandaStatusFilters(new Set());
                                    setSelectedDueDateFilter(null);
                                    setFilteringImpedidas(false);
                                    if (selectedSquadFilter) {
                                      openDrillDirect(
                                        squadFilteredTickets,
                                        `Squad: ${selectedSquadFilter.name === '-' ? '(sem squad)' : selectedSquadFilter.name}`
                                      );
                                    } else {
                                      setDrillEscopo(null);
                                      setDrillTickets([]);
                                      setDrillLabel('');
                                      setDrillError('');
                                    }
                                  }}
                                  style={{
                                    background: 'none', border: '1px solid rgba(255,255,255,0.12)',
                                    borderRadius: 6, padding: '3px 8px', fontSize: 11,
                                    color: 'rgba(255,255,255,0.4)', cursor: 'pointer',
                                    whiteSpace: 'nowrap',
                                  }}
                                  title="Limpar todos os filtros"
                                >
                                  Limpar tudo
                                </button>
                              </Flex>
                            )}
                          </Flex>
                        </Box>

                        {/* ── Gráficos Agrupadores ── */}
                        {(() => {

                          const isTerminal = (t) => TERMINAL_STATUSES.has(String(t.status || '').trim());
                          const devDate = (t) => t.dataFimDesenvolvimento ? String(t.dataFimDesenvolvimento).slice(0, 10) : null;
                          const testeDate = (t) => t.dataFimTesteInterno ? String(t.dataFimTesteInterno).slice(0, 10) : null;
                          const devNotDone = (t) => t.percentualConclusao == null || Number(t.percentualConclusao) < 100;
                          const testeNotDone = (t) => t.percentualConclusaoTesteInterno == null || Number(t.percentualConclusaoTesteInterno) < 100;
                          // DEV counters: dataFimDesenvolvimento + % conclusão < 100
                          const vencidos = visibleTickets.filter((t) => !isTerminal(t) && devNotDone(t) && devDate(t) && devDate(t) < todayStr).length;
                          const venceHoje = visibleTickets.filter((t) => !isTerminal(t) && devNotDone(t) && devDate(t) === todayStr).length;
                          const vence2dias = visibleTickets.filter((t) => !isTerminal(t) && devNotDone(t) && (devDate(t) === plus1Str || devDate(t) === plus2Str)).length;
                          // TESTE counters: dataFimTesteInterno + % conclusão teste < 100
                          const vencidosTeste = visibleTickets.filter((t) => !isTerminal(t) && testeNotDone(t) && testeDate(t) && testeDate(t) < todayStr).length;
                          const venceHojeTeste = visibleTickets.filter((t) => !isTerminal(t) && testeNotDone(t) && testeDate(t) === todayStr).length;
                          const vence2diasTeste = visibleTickets.filter((t) => !isTerminal(t) && testeNotDone(t) && (testeDate(t) === plus1Str || testeDate(t) === plus2Str)).length;

                          return (
                            <Box mb="4" style={{ paddingBottom: 16, borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                              {/* ── Due-date counters row ── */}
                              <Flex gap="2" wrap="wrap">
                                {/* Vencidos */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const isActive = selectedDueDateFilter === 'overdue';
                                    if (isActive) {
                                      setSelectedDueDateFilter(null);
                                      setDemandaStatusFilters(new Set());
                                      setFilteringImpedidas(false);
                                      openDrillDirect(
                                        selectedSquadFilter ? squadFilteredTickets : escopoTickets,
                                        selectedSquadFilter ? `Squad: ${selectedSquadFilter.name === '-' ? '(sem squad)' : selectedSquadFilter.name}` : 'Demandas'
                                      );
                                    } else {
                                      setSelectedDueDateFilter('overdue');
                                      setDemandaStatusFilters(new Set());
                                      setFilteringImpedidas(false);
                                      const basePoolO = selectedSquadFilter ? squadFilteredTickets : escopoTickets;
                                      const filteredO = basePoolO.filter((t) => !isTerminal(t) && devNotDone(t) && devDate(t) && devDate(t) < todayStr);
                                      const squadLabelO = selectedSquadFilter ? `Squad: ${selectedSquadFilter.name === '-' ? '(sem squad)' : selectedSquadFilter.name} · ` : '';
                                      openDrillDirect(filteredO, `${squadLabelO}Vencidos`);
                                    }
                                  }}
                                  style={{
                                    background: selectedDueDateFilter === 'overdue' ? 'rgba(239,68,68,0.20)' : 'rgba(239,68,68,0.10)',
                                    border: selectedDueDateFilter === 'overdue' ? '1px solid rgba(239,68,68,0.8)' : '1px solid rgba(239,68,68,0.35)',
                                    borderRadius: 10, padding: '10px 14px', textAlign: 'left', width: 120, flex: '0 0 120px',
                                    cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 4,
                                    boxShadow: selectedDueDateFilter === 'overdue' ? '0 0 0 2px rgba(239,68,68,0.18)' : 'none',
                                    transition: 'border 0.15s, box-shadow 0.15s, background 0.15s',
                                  }}
                                >
                                  <span style={{ fontSize: 28, fontWeight: 900, color: '#ef4444', lineHeight: 1 }}>{vencidos}</span>
                                  <span style={{ fontSize: 11, lineHeight: 1.3, color: 'rgba(239,68,68,0.7)', whiteSpace: 'normal' }}>Vencidos</span>
                                </button>
                                {/* Vence Hoje */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const isActive = selectedDueDateFilter === 'today';
                                    if (isActive) {
                                      setSelectedDueDateFilter(null);
                                      setDemandaStatusFilters(new Set());
                                      setFilteringImpedidas(false);
                                      openDrillDirect(
                                        selectedSquadFilter ? squadFilteredTickets : escopoTickets,
                                        selectedSquadFilter ? `Squad: ${selectedSquadFilter.name === '-' ? '(sem squad)' : selectedSquadFilter.name}` : 'Demandas'
                                      );
                                    } else {
                                      setSelectedDueDateFilter('today');
                                      setDemandaStatusFilters(new Set());
                                      setFilteringImpedidas(false);
                                      const basePool = selectedSquadFilter ? squadFilteredTickets : escopoTickets;
                                      const filtered = basePool.filter((t) => !isTerminal(t) && devNotDone(t) && devDate(t) === todayStr);
                                      const squadLabel = selectedSquadFilter ? `Squad: ${selectedSquadFilter.name === '-' ? '(sem squad)' : selectedSquadFilter.name} · ` : '';
                                      openDrillDirect(filtered, `${squadLabel}Vence Hoje`);
                                    }
                                  }}
                                  style={{
                                    background: selectedDueDateFilter === 'today' ? 'rgba(249,115,22,0.20)' : 'rgba(249,115,22,0.10)',
                                    border: selectedDueDateFilter === 'today' ? '1px solid rgba(249,115,22,0.8)' : '1px solid rgba(249,115,22,0.35)',
                                    borderRadius: 10, padding: '10px 14px', textAlign: 'left', width: 120, flex: '0 0 120px',
                                    cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 4,
                                    boxShadow: selectedDueDateFilter === 'today' ? '0 0 0 2px rgba(249,115,22,0.18)' : 'none',
                                    transition: 'border 0.15s, box-shadow 0.15s, background 0.15s',
                                  }}
                                >
                                  <span style={{ fontSize: 28, fontWeight: 900, color: '#f97316', lineHeight: 1 }}>{venceHoje}</span>
                                  <span style={{ fontSize: 11, lineHeight: 1.3, color: 'rgba(249,115,22,0.7)', whiteSpace: 'normal' }}>Vence Hoje</span>
                                </button>
                                {/* Vence em 2 dias */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const isActive = selectedDueDateFilter === '2days';
                                    if (isActive) {
                                      setSelectedDueDateFilter(null);
                                      setDemandaStatusFilters(new Set());
                                      setFilteringImpedidas(false);
                                      openDrillDirect(
                                        selectedSquadFilter ? squadFilteredTickets : escopoTickets,
                                        selectedSquadFilter ? `Squad: ${selectedSquadFilter.name === '-' ? '(sem squad)' : selectedSquadFilter.name}` : 'Demandas'
                                      );
                                    } else {
                                      setSelectedDueDateFilter('2days');
                                      setDemandaStatusFilters(new Set());
                                      setFilteringImpedidas(false);
                                      const basePool2 = selectedSquadFilter ? squadFilteredTickets : escopoTickets;
                                      const filtered2 = basePool2.filter((t) => !isTerminal(t) && devNotDone(t) && (devDate(t) === plus1Str || devDate(t) === plus2Str));
                                      const squadLabel2 = selectedSquadFilter ? `Squad: ${selectedSquadFilter.name === '-' ? '(sem squad)' : selectedSquadFilter.name} · ` : '';
                                      openDrillDirect(filtered2, `${squadLabel2}Vence em 2 dias`);
                                    }
                                  }}
                                  style={{
                                    background: selectedDueDateFilter === '2days' ? 'rgba(234,179,8,0.20)' : 'rgba(234,179,8,0.10)',
                                    border: selectedDueDateFilter === '2days' ? '1px solid rgba(234,179,8,0.8)' : '1px solid rgba(234,179,8,0.35)',
                                    borderRadius: 10, padding: '10px 14px', textAlign: 'left', width: 120, flex: '0 0 120px',
                                    cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 4,
                                    boxShadow: selectedDueDateFilter === '2days' ? '0 0 0 2px rgba(234,179,8,0.18)' : 'none',
                                    transition: 'border 0.15s, box-shadow 0.15s, background 0.15s',
                                  }}
                                >
                                  <span style={{ fontSize: 28, fontWeight: 900, color: '#fbbf24', lineHeight: 1 }}>{vence2dias}</span>
                                  <span style={{ fontSize: 11, lineHeight: 1.3, color: 'rgba(251,191,36,0.7)', whiteSpace: 'normal' }}>Vence em 2 dias</span>
                                </button>
                                {/* Teste: Vencidos */}
                                {vencidosTeste > 0 && (
                                  <button type="button"
                                    onClick={() => {
                                      const pool = selectedSquadFilter ? squadFilteredTickets : escopoTickets;
                                      const f = pool.filter((t) => !isTerminal(t) && testeNotDone(t) && testeDate(t) && testeDate(t) < todayStr);
                                      openDrillDirect(f, (selectedSquadFilter ? `Squad: ${selectedSquadFilter.name} · ` : '') + 'Teste Vencido');
                                    }}
                                    style={{ background:'rgba(239,68,68,0.08)', border:'1px solid rgba(239,68,68,0.35)', borderRadius:10, padding:'10px 14px', textAlign:'left', width:120, flex:'0 0 120px', cursor:'pointer', display:'flex', flexDirection:'column', gap:4 }}>
                                    <span style={{ fontSize: 28, fontWeight: 900, color: '#ef4444', lineHeight: 1 }}>{vencidosTeste}</span>
                                    <span style={{ fontSize: 11, lineHeight: 1.3, color: 'rgba(239,68,68,0.7)', whiteSpace: 'normal' }}>Teste Vencido</span>
                                  </button>
                                )}
                                {/* Teste: Vence Hoje */}
                                {venceHojeTeste > 0 && (
                                  <button type="button"
                                    onClick={() => {
                                      const pool = selectedSquadFilter ? squadFilteredTickets : escopoTickets;
                                      const f = pool.filter((t) => !isTerminal(t) && testeNotDone(t) && testeDate(t) === todayStr);
                                      openDrillDirect(f, (selectedSquadFilter ? `Squad: ${selectedSquadFilter.name} · ` : '') + 'Teste Vence Hoje');
                                    }}
                                    style={{ background:'rgba(249,115,22,0.08)', border:'1px solid rgba(249,115,22,0.35)', borderRadius:10, padding:'10px 14px', textAlign:'left', width:120, flex:'0 0 120px', cursor:'pointer', display:'flex', flexDirection:'column', gap:4 }}>
                                    <span style={{ fontSize: 28, fontWeight: 900, color: '#f97316', lineHeight: 1 }}>{venceHojeTeste}</span>
                                    <span style={{ fontSize: 11, lineHeight: 1.3, color: 'rgba(249,115,22,0.7)', whiteSpace: 'normal' }}>Teste Vence Hoje</span>
                                  </button>
                                )}
                                {/* Teste: Vence em 2 dias */}
                                {vence2diasTeste > 0 && (
                                  <button type="button"
                                    onClick={() => {
                                      const pool = selectedSquadFilter ? squadFilteredTickets : escopoTickets;
                                      const f = pool.filter((t) => !isTerminal(t) && testeNotDone(t) && (testeDate(t) === plus1Str || testeDate(t) === plus2Str));
                                      openDrillDirect(f, (selectedSquadFilter ? `Squad: ${selectedSquadFilter.name} · ` : '') + 'Teste Vence em 2 dias');
                                    }}
                                    style={{ background:'rgba(234,179,8,0.08)', border:'1px solid rgba(234,179,8,0.35)', borderRadius:10, padding:'10px 14px', textAlign:'left', width:120, flex:'0 0 120px', cursor:'pointer', display:'flex', flexDirection:'column', gap:4 }}>
                                    <span style={{ fontSize: 28, fontWeight: 900, color: '#fbbf24', lineHeight: 1 }}>{vence2diasTeste}</span>
                                    <span style={{ fontSize: 11, lineHeight: 1.3, color: 'rgba(251,191,36,0.7)', whiteSpace: 'normal' }}>Teste Vence 2 dias</span>
                                  </button>
                                )}
                              </Flex>
                            </Box>
                          );
                        })()}

                        {/* ── Status por Fluxo de Trabalho ── */}
                        <Box>
                          <Text style={{ fontSize: 11, letterSpacing: '0.1em', color: 'rgba(255,255,255,0.3)', fontWeight: 700, display: 'block', marginBottom: 12 }}>
                            STATUS POR FLUXO DE TRABALHO
                          </Text>
                          {activeEscopoTab === 'DEMANDA FAST' ? (
                            /* ── Demanda Fast: fluxo único com os 19 status ── */
                            <Flex gap="2" wrap="wrap" mb="3">
                              {DEMANDA_FAST_STATUS_FLOW.map(({ status, responsible }) => (
                                <StatusCard key={status} status={status} responsible={responsible} />
                              ))}
                            </Flex>
                          ) : (
                            /* ── Demanda: dois grupos recolhíveis ── */
                            <>
                              {/* Row 0 — fila CPFL Previsto (pré-análise) */}
                              <button
                                type="button"
                                onClick={() => setPrevistoExpanded((v) => !v)}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}
                              >
                                {previstoExpanded ? <ChevronDown size={14} color="rgba(34,197,94,0.7)" /> : <ChevronRight size={14} color="rgba(34,197,94,0.7)" />}
                                <Text style={{ fontSize: 10, letterSpacing: '0.08em', color: 'rgba(34,197,94,0.6)', fontWeight: 700, textTransform: 'uppercase' }}>
                                  Fila CPFL Previsto
                                </Text>
                              </button>
                              {previstoExpanded && (
                                <Flex gap="2" wrap="wrap" mb="4" style={{ paddingBottom: 14, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                                  {DEMANDA_STATUS_FLOW_PREVISTO.map(({ status, responsible }) => (
                                    <StatusCard key={status} status={status} responsible={responsible} />
                                  ))}
                                </Flex>
                              )}
                              {!previstoExpanded && <Box mb="4" style={{ paddingBottom: 14, borderBottom: '1px solid rgba(255,255,255,0.06)' }} />}
                              {/* Row 1 — fluxo principal */}
                              <button
                                type="button"
                                onClick={() => setPrincipalExpanded((v) => !v)}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}
                              >
                                {principalExpanded ? <ChevronDown size={14} color="rgba(56,189,248,0.7)" /> : <ChevronRight size={14} color="rgba(56,189,248,0.7)" />}
                                <Text style={{ fontSize: 10, letterSpacing: '0.08em', color: 'rgba(56,189,248,0.6)', fontWeight: 700, textTransform: 'uppercase' }}>
                                  Fluxo Principal
                                </Text>
                              </button>
                              {principalExpanded && (
                                <Flex gap="2" wrap="wrap" mb="3">
                                  {DEMANDA_STATUS_FLOW_ROW1.map(({ status, responsible }) => (
                                    <StatusCard key={status} status={status} responsible={responsible} />
                                  ))}
                                </Flex>
                              )}
                            </>
                          )}
                        </Box>
                      </Box>
                    );
                  }

                  // ── Demais escopos: resumo simples (sem gráficos) ──────────────
                  return (
                    <Box mt="1" className="operacao-radar-summary">
                      <Flex className="operacao-radar-summary-row" align="center" gap="3" wrap="wrap">
                        <button
                          type="button"
                          className="operacao-radar-summary-value"
                          title={`Ver tickets de ${tabCard.label}`}
                          onClick={() => openDrill(tabCard.key, tabCard.label)}
                          disabled={drillLoading}
                          style={{ color: tabCard.color }}
                        >
                          {formatNumber(tabCard.total)}
                        </button>
                      </Flex>
                      <Text className="operacao-radar-summary-label">Tickets em {tabCard.label}</Text>
                      {escopoTickets.length > 0 && (() => {
                        const typeCounts = {};
                        let totalImpedidos = 0;
                        for (const t of escopoTickets) {
                          const type = t.issueType || 'Sem tipo';
                          typeCounts[type] = (typeCounts[type] || 0) + 1;
                          if (t.impedimento === true) totalImpedidos += 1;
                        }
                        const sortedTypes = Object.entries(typeCounts).sort((a, b) => b[1] - a[1]);
                        return (
                          <>
                            <Flex gap="2" wrap="wrap" mt="2">
                              {sortedTypes.map(([type, count]) => (
                                <button
                                  key={type}
                                  type="button"
                                  onClick={() => openDrill(tabCard.key, `${tabCard.label} · ${type}`, type)}
                                  disabled={drillLoading}
                                  style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(255,255,255,0.04)', borderRadius: 6, padding: '3px 8px', border: '1px solid rgba(255,255,255,0.08)', cursor: 'pointer' }}
                                  title={`Filtrar por ${type}`}
                                >
                                  <Text size="1" weight="bold" style={{ color: tabCard.color }}>{formatNumber(count)}</Text>
                                  <Text size="1" color="gray">{type}</Text>
                                </button>
                              ))}
                            </Flex>
                            {totalImpedidos > 0 && (
                              <Flex align="center" gap="1" mt="1" style={{ background: 'rgba(234,179,8,0.08)', borderRadius: 6, padding: '3px 10px', border: '1px solid rgba(234,179,8,0.3)', width: 'fit-content' }}>
                                <Text size="1">🚧</Text>
                                <Text size="1" weight="bold" style={{ color: '#eab308' }}>{formatNumber(totalImpedidos)}</Text>
                                <Text size="1" color="gray">impedimento(s)</Text>
                              </Flex>
                            )}
                          </>
                        );
                      })()}
                    </Box>
                  );
                })()
              )}

              {drillEscopo !== null && (
                <Box className="operacao-radar-tickets-panel">
                  <Flex className="operacao-radar-tickets-header" align="center" justify="between" wrap="wrap" gap="3">
                    <Box>
                      <Text size="4" weight="bold">
                        Tickets · {drillLabel || getEscopoRadarMeta(drillEscopo).label}
                        {drillIssueTypeFilter && (
                          <Text as="span" size="2" color="gray" ml="2">
                            [{drillIssueTypeFilter}]
                          </Text>
                        )}
                      </Text>
                      <Text size="2" color="gray">
                        {drillLoading
                          ? 'Consultando tickets no Firestore…'
                          : (() => {
                              const totalImpedimentos = drillTickets.filter((t) => t.impedimento === true).length;
                              const base = `${formatNumber(drillHierarchy.totalTickets)} ticket(s)${drillRows.length < drillHierarchy.totalTickets ? ` · ${formatNumber(drillRows.length)} exibido(s)` : ''}`;
                              return totalImpedimentos > 0
                                ? `${base} · 🚧 ${formatNumber(totalImpedimentos)} impedimento(s)`
                                : base;
                            })()}
                      </Text>
                    </Box>
                    <Flex align="end" gap="2">
                    {(activeEscopoTab === 'DEMANDA' || activeEscopoTab === 'DEMANDA FAST') && (
                      <button type="button" className="btn btn-ghost"
                        title="Histórico de % Conclusão"
                        disabled={progressHistoryLoading || drillRows.length === 0}
                        onClick={() => progressHistoryMap !== null ? setProgressHistoryMap(null) : loadProgressHistory(drillRows)}
                        style={{ whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6, ...(progressHistoryMap !== null ? { background: 'rgba(129,140,248,0.15)', border: '1px solid rgba(129,140,248,0.5)', color: '#818cf8' } : {}) }}>
                        {progressHistoryLoading ? <Loader2 size={14} className="spin" /> : '📊'}
                        {progressHistoryMap !== null ? 'Fechar histórico %' : 'Histórico %'}
                      </button>
                    )}
                    <Box className="operacao-radar-drill-filter">
                      <Text size="1" weight="bold" color="gray" mb="1" style={{ letterSpacing: '0.06em' }}>
                        ISSUE_KEY
                      </Text>
                      <TextField.Root
                        size="2"
                        placeholder="Filtrar por chave (ex: PROB-483)"
                        value={drillIssueKeyQuery}
                        onChange={(event) => setDrillIssueKeyQuery(event.target.value)}
                        style={{ minWidth: 240 }}
                        disabled={drillLoading}
                      >
                        <TextField.Slot>
                          <Search size={14} />
                        </TextField.Slot>
                      </TextField.Root>
                    </Box>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      title="Exportar para Excel (CSV)"
                      disabled={drillLoading || drillRows.length === 0}
                      onClick={() => {
                        const safeName = (drillLabel || 'radar')
                          .replace(/[^a-zA-Z0-9_\- ]/g, '')
                          .trim()
                          .replace(/\s+/g, '-')
                          .toLowerCase();
                        // Export ALL tickets (expand full hierarchy) — not just the visible drillRows
                        const allParentKeys = new Set(drillHierarchy.childrenByParent.keys());
                        const allExportRows = flattenDrillHierarchy(drillHierarchy, allParentKeys, Infinity);
                        exportRowsToExcel(allExportRows, `${safeName}-${new Date().toISOString().slice(0, 10)}.xlsx`);
                      }}
                      style={{ whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6 }}
                    >
                      <Download size={15} /> Exportar Excel
                    </button>
                    </Flex>
                  </Flex>

                  {drillError && (
                    <Callout.Root color="red" mb="3">
                      <Callout.Text>{drillError}</Callout.Text>
                    </Callout.Root>
                  )}

                  {drillLoading ? (
                    <Box mt="3">
                      <Progress />
                    </Box>
                  ) : drillHierarchy.totalTickets === 0 ? (
                    <Text size="2" color="gray">
                      {drillIssueKeyQuery.trim()
                        ? `Nenhum ticket com issue_key contendo "${drillIssueKeyQuery.trim()}".`
                        : 'Nenhum ticket encontrado para esta seleção.'}
                    </Text>
                  ) : progressHistoryMap !== null ? null : (
                    <Box className="operacao-radar-tickets-table-wrap">
                      <table className="operacao-radar-tickets-table">
                        {activeEscopoTab === 'GERAL' ? (
                          <>
                            <colgroup>
                              <col className="col-num" />
                              <col className="col-acoes" />
                              <col className="col-key" />
                              <col className="col-status" />
                              <col className="col-type" />
                              <col className="col-summary" />
                              <col className="col-squad" />
                              <col className="col-prio" />
                              <col style={{ width: 100 }} />
                              <col style={{ width: 80 }} />
                            </colgroup>
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>AÇÕES</th>
                                <th>ISSUE_KEY</th>
                                <th>STATUS</th>
                                <th>ISSUETYPE</th>
                                <th>SUMMARY</th>
                                <th>SQUAD</th>
                                <th>PRIORIDADE</th>
                                <th>CRIAÇÃO</th>
                                <th>AGING</th>
                              </tr>
                            </thead>
                          </>
                        ) : (
                          <>
                            <colgroup>
                              <col className="col-num" />
                              <col className="col-acoes" />
                              <col className="col-key" />
                              <col className="col-status" />
                              <col className="col-type" />
                              <col className="col-summary" />
                              <col className="col-squad" />
                              <col className="col-prio" />
                              <col className="col-imp" />
                              <col className="col-estim" />
                              <col className="col-estim" />
                              <col style={{ width: 90 }} />
                              <col style={{ width: 90 }} />
                              <col className="col-date" />
                              <col className="col-date" />
                              <col className="col-date" />
                            </colgroup>
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>AÇÕES</th>
                                <th>ISSUE_KEY</th>
                                <th>STATUS</th>
                                <th>ISSUETYPE</th>
                                <th>SUMMARY</th>
                                <th>SQUAD</th>
                                <th>PRIORIDADE</th>
                                <th>IMPEDIMENTO</th>
                                <th>EST. MACRO</th>
                                <th>EST. TOTAL</th>
                                <th>% DEV</th>
                                <th>% TESTE INT</th>
                                <th>DESENVOLVIMENTO</th>
                                <th>TESTE INTERNO</th>
                                <th>PRODUÇÃO</th>
                              </tr>
                            </thead>
                          </>
                        )}
                        <tbody>
                          {drillRows.map((ticket, idx) => {
                            const _cMs = ticket.createdAt ? new Date(ticket.createdAt).getTime() : null;
                            const _age = (_cMs && !isNaN(_cMs)) ? Math.floor((Date.now() - _cMs) / 86400000) : null;
                            const _ageC = _age == null ? 'rgba(255,255,255,0.4)' : _age > 90 ? '#f87171' : _age > 30 ? '#f97316' : _age > 7 ? '#fbbf24' : 'rgba(255,255,255,0.6)';
                            return (
                            <tr
                              key={ticket.issueKey}
                              className={ticket.depth > 0 ? 'operacao-radar-tickets-row-child' : undefined}
                            >
                              <td className="operacao-radar-tickets-num">{idx + 1}</td>
                              <td className="operacao-radar-tickets-acoes">
                                <button
                                  type="button"
                                  className="operacao-radar-tickets-action-btn action-view"
                                  title="Ver detalhes"
                                  disabled={modalLoadingKey === ticket.issueKey}
                                  onClick={() => openDemandaModal(ticket, 'view')}
                                >
                                  {modalLoadingKey === ticket.issueKey ? <Loader2 size={14} className="spin" /> : <Eye size={14} />}
                                </button>
                                <button
                                  type="button"
                                  className="operacao-radar-tickets-action-btn action-edit"
                                  title="Editar ticket"
                                  disabled={modalLoadingKey === ticket.issueKey}
                                  onClick={() => openDemandaModal(ticket, 'edit')}
                                >
                                  <Pencil size={14} />
                                </button>
                              </td>
                              <td
                                className="operacao-radar-tickets-key-cell"
                                style={{ paddingLeft: `${0.75 + ticket.depth * 1.35}rem` }}
                              >
                                <div className="operacao-radar-tickets-key-inner">
                                  {ticket.hasChildren ? (
                                    <button
                                      type="button"
                                      className="operacao-radar-tickets-expand"
                                      title={
                                        ticket.isExpanded
                                          ? 'Recolher tickets filhos'
                                          : `Expandir ${formatNumber(ticket.childCount)} ticket(s) filho(s)`
                                      }
                                      aria-expanded={ticket.isExpanded}
                                      onClick={() => toggleParentExpand(ticket.issueKey)}
                                    >
                                      {ticket.isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                    </button>
                                  ) : (
                                    <span className="operacao-radar-tickets-expand placeholder" aria-hidden="true" />
                                  )}
                                  {ticket.issueUrl ? (
                                    <a
                                      className="operacao-radar-tickets-key"
                                      href={ticket.issueUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                    >
                                      {ticket.issueKey}
                                    </a>
                                  ) : (
                                    ticket.issueKey
                                  )}
                                  {ticket.hasChildren && !ticket.isExpanded && (
                                    <span className="operacao-radar-tickets-child-count">
                                      {formatNumber(ticket.childCount)} filho(s)
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td>{ticket.status || '—'}</td>
                              <td>{ticket.issueType || '—'}</td>
                              <td className="operacao-radar-tickets-summary">{ticket.summary || '—'}</td>
                              <td>
                                {(() => {
                                  const sq = squadByIssueKey.get(ticket.issueKey);
                                  return sq ? (
                                    <span style={{
                                      display: 'inline-block',
                                      background: 'rgba(16,185,129,0.13)',
                                      border: '1px solid rgba(16,185,129,0.35)',
                                      borderRadius: 5,
                                      padding: '2px 8px',
                                      fontSize: 12,
                                      fontWeight: 600,
                                      color: '#6ee7b7',
                                      whiteSpace: 'nowrap',
                                    }}>{sq}</span>
                                  ) : (stripNumericPrefix(ticket.grupoSuporte) || '—');
                                })()}
                              </td>
                              <td>
                                {(() => {
                                  if (ticket.prioridadeInterna != null) {
                                    const meta = PRIORIDADE_INTERNA_OPTIONS.find((p) => p.value === String(ticket.prioridadeInterna));
                                    return meta ? (
                                      <span style={{
                                        display: 'inline-block',
                                        background: `${meta.color}22`,
                                        border: `1px solid ${meta.color}66`,
                                        borderRadius: 5,
                                        padding: '2px 8px',
                                        fontSize: 12,
                                        fontWeight: 700,
                                        color: meta.color,
                                        whiteSpace: 'nowrap',
                                      }}>{meta.label}</span>
                                    ) : String(ticket.prioridadeInterna);
                                  }
                                  return ticket.priority || '—';
                                })()}
                              </td>
                              {activeEscopoTab === 'GERAL' ? (
                                <>
                                  <td style={{ padding: '4px 8px', fontSize: 12, color: 'rgba(255,255,255,0.55)' }}>{fmtDate(ticket.createdAt)}</td>
                                  <td style={{ padding: '4px 8px', textAlign: 'center' }}>{_age != null ? <span style={{ fontSize: 12, fontWeight: 700, color: _ageC }}>{_age}d</span> : '—'}</td>
                                </>
                              ) : (<>
                              <td style={{ textAlign: 'center', color: ticket.impedimento === true ? '#eab308' : 'rgba(255,255,255,0.3)', fontWeight: 700 }}>
                                {ticket.impedimento === true ? '🚧' : '—'}
                              </td>
                              <td style={{ textAlign: 'right', paddingRight: 8 }}>
                                {ticket.estimativaMacroJira != null && ticket.estimativaMacroJira !== '' ? String(ticket.estimativaMacroJira) : '—'}
                              </td>
                              <td style={{ textAlign: 'right', paddingRight: 8 }}>
                                {ticket.estimativaTotal != null && ticket.estimativaTotal !== '' ? Number(ticket.estimativaTotal).toLocaleString('pt-BR') : '—'}
                              </td>
                              <td style={{ padding: '4px 6px' }}>
                                {ticket.percentualConclusao != null && ticket.percentualConclusao !== '' ? (() => {
                                  const pct = Math.min(100, Math.max(0, Number(ticket.percentualConclusao)));
                                  return (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                      <div style={{ width: 44, height: 5, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden', flexShrink: 0 }}>
                                        <div style={{ height: '100%', width: `${pct}%`, borderRadius: 99, background: pct >= 100 ? '#4ade80' : pct >= 75 ? '#22d3ee' : pct >= 40 ? '#fbbf24' : '#f87171' }} />
                                      </div>
                                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--gray-11)', whiteSpace: 'nowrap' }}>{pct}%</span>
                                    </div>
                                  );
                                })() : '—'}
                              </td>
                              <td style={{ padding: '4px 6px' }}>
                                {ticket.percentualConclusaoTesteInterno != null && ticket.percentualConclusaoTesteInterno !== '' ? (() => {
                                  const pct = Math.min(100, Math.max(0, Number(ticket.percentualConclusaoTesteInterno)));
                                  return (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                      <div style={{ width: 44, height: 5, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden', flexShrink: 0 }}>
                                        <div style={{ height: '100%', width: `${pct}%`, borderRadius: 99, background: pct >= 100 ? '#4ade80' : pct >= 75 ? '#22d3ee' : pct >= 40 ? '#fbbf24' : '#f87171' }} />
                                      </div>
                                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--gray-11)', whiteSpace: 'nowrap' }}>{pct}%</span>
                                    </div>
                                  );
                                })() : '—'}
                              </td>
                              <td style={(() => {
                                if (TERMINAL_STATUSES.has(String(ticket.status || '').trim())) return {};
                                const v = ticket.dataFimDesenvolvimento ? String(ticket.dataFimDesenvolvimento).slice(0,10) : null;
                                if (!v) return {};
                                if (v < todayStr) return { color: '#f87171', fontWeight: 700, background: 'rgba(239,68,68,0.10)' };
                                if (v === todayStr) return { color: '#f97316', fontWeight: 700, background: 'rgba(249,115,22,0.10)' };
                                if (v === plus1Str || v === plus2Str) return { color: '#fbbf24', fontWeight: 700, background: 'rgba(251,191,36,0.10)' };
                                return {};
                              })()}>{fmtDate(ticket.dataFimDesenvolvimento)}</td>
                              <td style={(() => {
                                if (TERMINAL_STATUSES.has(String(ticket.status || '').trim())) return {};
                                const v = ticket.dataFimTesteInterno ? String(ticket.dataFimTesteInterno).slice(0,10) : null;
                                if (!v) return {};
                                if (v < todayStr) return { color: '#f87171', fontWeight: 700, background: 'rgba(239,68,68,0.10)' };
                                if (v === todayStr) return { color: '#f97316', fontWeight: 700, background: 'rgba(249,115,22,0.10)' };
                                if (v === plus1Str || v === plus2Str) return { color: '#fbbf24', fontWeight: 700, background: 'rgba(251,191,36,0.10)' };
                                return {};
                              })()}>{fmtDate(ticket.dataFimTesteInterno)}</td>
                              <td style={(() => {
                                if (TERMINAL_STATUSES.has(String(ticket.status || '').trim())) return {};
                                const v = ticket.dataConclusao ? String(ticket.dataConclusao).slice(0,10) : null;
                                if (!v) return {};
                                if (v < todayStr) return { color: '#f87171', fontWeight: 700, background: 'rgba(239,68,68,0.10)' };
                                if (v === todayStr) return { color: '#f97316', fontWeight: 700, background: 'rgba(249,115,22,0.10)' };
                                if (v === plus1Str || v === plus2Str) return { color: '#fbbf24', fontWeight: 700, background: 'rgba(251,191,36,0.10)' };
                                return {};
                              })()}>{fmtDate(ticket.dataConclusao)}</td>
                              </>)}
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </Box>
                  )}
                  {progressHistoryMap !== null && (activeEscopoTab === 'DEMANDA' || activeEscopoTab === 'DEMANDA FAST') && (
                    <OperacaoProgressHistoryTable
                      historyMap={progressHistoryMap}
                      rows={drillRows}
                      squadMap={squadByIssueKey}
                      modalLoadingKey={modalLoadingKey}
                      onView={(t) => openDemandaModal(t, 'view')}
                      onEdit={(t) => openDemandaModal(t, 'edit')}
                    />
                  )}
                </Box>
              )}
            </Box>

            {/* RIGHT: removido (fica apenas 1 coluna com tiles) */}
          </Flex>
        </>
      )}

      {/* ── Demanda Details Modal (View) ── */}
      {demandaModalTicket && (
        <DemandaDetailsModal
          ticket={demandaModalTicket}
          mode="view"
          onClose={() => setDemandaModalTicket(null)}
          onSave={handleSaveTicketField}
        />
      )}

      {/* ── Demanda Details Modal (Edit) ── */}
      {editModalTicket && (
        <DemandaDetailsModal
          ticket={editModalTicket}
          mode="edit"
          onClose={() => setEditModalTicket(null)}
          onSave={handleSaveTicketField}
        />
      )}

      {/* ── Workflow Modal ── */}
      {showWorkflowModal && (
        <WorkflowModal onClose={() => setShowWorkflowModal(false)} />
      )}
    </Box>
  );
};

export default OperacaoHome;
