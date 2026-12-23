import {
  addDoc,
  collection,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { ESCOPO_SEED } from '../utils/jqlCargaClient';
import { getFunctions, httpsCallable } from 'firebase/functions';

const TICKETS_GLOBAL = 'tickets_global';
const GRUPO_ATENDIMENTO = 'grupo_atendimento';
const STATS_DOC = doc(db, 'operacao_stats', 'summary');
const PAGE_SIZE = 500;
const DRILL_LIMIT = 2000;

/** Prioridades internas SGT — valor string do campo prioridadeInterna */
export const PRIORIDADE_INTERNA_OPTIONS = [
  { value: 'Crise',       label: 'Crise',       description: 'Crise',       color: '#ef4444' },
  { value: 'Alto',        label: 'Alto',        description: 'Alto',        color: '#f97316' },
  { value: 'Medio',       label: 'Médio',       description: 'Médio',       color: '#eab308' },
  { value: 'Baixo',       label: 'Baixo',       description: 'Baixo',       color: '#3b82f6' },
  { value: 'Muito baixo', label: 'Muito baixo', description: 'Muito baixo', color: '#93c5fd' },
];

export function getPrioridadeInternaMeta(value) {
  return PRIORIDADE_INTERNA_OPTIONS.find((p) => p.value === String(value)) || null;
}

export const ESCOPO_RADAR_ORDER = [
  { key: 'PROBLEMAS', label: 'PROBLEMAS', color: '#f87171' },
  { key: 'DEMANDA FAST', label: 'DEMANDA FAST', color: '#fb923c' },
  { key: 'DEMANDA', label: 'DEMANDA', color: '#facc15' },
  { key: 'INCIDENTE', label: 'INCIDENTE', color: '#4ade80' },
  { key: 'SOLICITACAO', label: 'SOLICITAÇÃO', color: '#22d3ee' },
  { key: 'CATALOGO', label: 'CATÁLOGO', color: '#a78bfa' },
];

export function normalizeEscopoKey(raw) {
  const value = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
  if (!value) return '';
  if (value.startsWith('SOLICIT')) return 'SOLICITACAO';
  if (value.startsWith('CATAL')) return 'CATALOGO';
  return value;
}

export function getEscopoRadarMeta(key) {
  return ESCOPO_RADAR_ORDER.find((e) => e.key === key) || { key, label: key, color: '#22d3ee' };
}

export function computeAgingDays(createdAt) {
  if (!createdAt) return null;
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return null;
  const now = new Date();
  const startUtc = Date.UTC(created.getUTCFullYear(), created.getUTCMonth(), created.getUTCDate());
  const endUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.max(0, Math.floor((endUtc - startUtc) / 86400000));
}

export function resolveLinkedWorkItems(ticket) {
  const stored = ticket.linkedWorkItems || ticket.linkedTicketKeys || [];
  return [...new Set(stored.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en'));
}

export function formatLinkedWorkItemsLabel(ticket) {
  const keys = resolveLinkedWorkItems(ticket);
  return keys.length ? keys.join(', ') : '—';
}

function ticketGrupoNames(ticket) {
  return [ticket.grupoSuporte, ticket.grupoSolucionador].filter(Boolean);
}

export function buildSquadGrupoMap(squads, grupoNames) {
  const map = new Map();
  for (const squad of squads) {
    const sigla = String(squad.sigla || '').trim().toUpperCase();
    const nome = String(squad.name || squad.nome || '').trim().toUpperCase();
    const tokens = [sigla, ...nome.split(/\s+/).filter((t) => t.length >= 3)];
    const matches = grupoNames.filter((grupo) => {
      const g = grupo.toUpperCase();
      return tokens.some((token) => token && g.includes(token));
    });
    map.set(squad.id, matches);
  }
  return map;
}

export function buildRadarFilters(tickets, squads) {
  const grupoSet = new Map();
  const statusSet = new Map();

  for (const ticket of tickets) {
    for (const g of ticketGrupoNames(ticket)) {
      if (!grupoSet.has(g)) grupoSet.set(g, 0);
      grupoSet.set(g, grupoSet.get(g) + 1);
    }
    if (ticket.status) {
      if (!statusSet.has(ticket.status)) statusSet.set(ticket.status, 0);
      statusSet.set(ticket.status, statusSet.get(ticket.status) + 1);
    }
  }

  const grupos = [...grupoSet.entries()]
    .map(([nome, total]) => ({ id: nome, nome, total }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  const statuses = [...statusSet.entries()]
    .map(([nome, total]) => ({ id: nome, nome, total }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));

  const squadOptions = (squads || []).map((s) => ({
    id: s.id,
    nome: s.name || s.nome || s.sigla || s.id,
    sigla: s.sigla || '',
    total: 0,
  }));

  const squadGrupoMap = buildSquadGrupoMap(squads, grupos.map((g) => g.nome));
  for (const squad of squadOptions) {
    const linked = squadGrupoMap.get(squad.id) || [];
    squad.total = tickets.filter((t) =>
      ticketGrupoNames(t).some((g) => linked.includes(g))
    ).length;
  }

  return { grupos, squads: squadOptions, statuses, squadGrupoMap };
}

export function createRadarFilterState() {
  return {
    grupos: new Set(),
    squads: new Set(),
    statuses: new Set(),
    createdAt: { start: '', end: '' },
    resolvedAt: { start: '', end: '' },
  };
}

function matchesDateRange(value, range) {
  if (!range?.start && !range?.end) return true;
  if (!value) return false;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return false;

  if (range.start) {
    const startTime = new Date(`${range.start}T00:00:00`).getTime();
    if (!Number.isNaN(startTime) && time < startTime) return false;
  }
  if (range.end) {
    const endTime = new Date(`${range.end}T23:59:59.999`).getTime();
    if (!Number.isNaN(endTime) && time > endTime) return false;
  }
  return true;
}

function matchesGrupoFilter(ticket, selectedGrupos) {
  if (!selectedGrupos?.size) return true;
  const names = ticketGrupoNames(ticket);
  return names.some((n) => selectedGrupos.has(n));
}

function matchesSquadFilter(ticket, selectedSquads, squadGrupoMap) {
  if (!selectedSquads?.size) return true;
  const allowed = new Set();
  for (const squadId of selectedSquads) {
    for (const g of squadGrupoMap.get(squadId) || []) allowed.add(g);
  }
  if (!allowed.size) return false;
  return ticketGrupoNames(ticket).some((g) => allowed.has(g));
}

function matchesStatusFilter(ticket, selectedStatuses) {
  if (!selectedStatuses?.size) return true;
  return selectedStatuses.has(ticket.status);
}

export function filterTickets(tickets, filters, squadGrupoMap) {
  return tickets.filter(
    (t) =>
      matchesGrupoFilter(t, filters.grupos) &&
      matchesSquadFilter(t, filters.squads, squadGrupoMap) &&
      matchesStatusFilter(t, filters.statuses) &&
      matchesDateRange(t.createdAt, filters.createdAt) &&
      matchesDateRange(t.resolvedAt, filters.resolvedAt)
  );
}

export function computeRadarEscopos(tickets) {
  const counts = {};
  const issueTypesByEscopo = {};
  for (const item of ESCOPO_RADAR_ORDER) {
    counts[item.key] = 0;
    issueTypesByEscopo[item.key] = new Map();
  }

  for (const ticket of tickets) {
    const key = normalizeEscopoKey(ticket.escopo);
    if (!key) continue;
    if (counts[key] == null) {
      counts[key] = 0;
      issueTypesByEscopo[key] = new Map();
    }
    counts[key] += 1;

    const issueType = String(ticket.issueType || 'Sem tipo').trim() || 'Sem tipo';
    const typeMap = issueTypesByEscopo[key];
    typeMap.set(issueType, (typeMap.get(issueType) || 0) + 1);
  }

  const escopos = ESCOPO_RADAR_ORDER.filter((item) => counts[item.key] > 0).map((item) => {
    const issueTypes = [...(issueTypesByEscopo[item.key] || new Map()).entries()]
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'));

    return {
      key: item.key,
      label: item.label,
      color: item.color,
      total: counts[item.key],
      issueTypes,
    };
  });

  return {
    total: tickets.length,
    escopos,
  };
}

export function escopoStatsStorageKey(raw) {
  const key = normalizeEscopoKey(raw);
  return key ? key.replace(/\s+/g, '_') : '';
}

export function flattenByEscopoStats(raw) {
  const counts = {};

  const visit = (node, parts) => {
    if (node == null) return;

    if (typeof node === 'number') {
      const key = normalizeEscopoKey(parts.join(' '));
      if (key) counts[key] = (counts[key] || 0) + node;
      return;
    }

    if (typeof node !== 'object' || Array.isArray(node)) return;

    for (const [part, value] of Object.entries(node)) {
      const label = String(part).replace(/_/g, ' ');
      const numeric = Number(value);
      if (Number.isFinite(numeric) && typeof value !== 'object') {
        const key = normalizeEscopoKey([...parts, label].filter(Boolean).join(' '));
        if (key) counts[key] = (counts[key] || 0) + numeric;
      } else if (value && typeof value === 'object') {
        visit(value, [...parts, label]);
      }
    }
  };

  visit(raw, []);
  return counts;
}

export function parseEscopoCountsFromStats(stats) {
  if (!stats) return {};

  const counts = { ...flattenByEscopoStats(stats.byEscopo || {}) };

  for (const [field, value] of Object.entries(stats)) {
    if (!field.startsWith('byEscopo.')) continue;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) continue;
    const key = normalizeEscopoKey(field.slice('byEscopo.'.length).replace(/_/g, ' '));
    if (key) counts[key] = (counts[key] || 0) + numeric;
  }

  return counts;
}

export function normalizeIssueTypeCounts(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => ({
        name: String(item?.name || item?.issueType || 'Sem tipo').trim() || 'Sem tipo',
        total: Number(item?.total) || 0,
      }))
      .filter((item) => item.total > 0)
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'));
  }

  if (!raw || typeof raw !== 'object') return [];

  return Object.entries(raw)
    .map(([name, total]) => ({
      name: String(name).trim() || 'Sem tipo',
      total: Number(total) || 0,
    }))
    .filter((item) => item.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'));
}

export function parseIssueTypesByEscopoFromStats(stats) {
  const result = {};
  const raw = stats?.byIssueTypeByEscopo;
  if (!raw || typeof raw !== 'object') return result;

  for (const [escopoRaw, types] of Object.entries(raw)) {
    const key = normalizeEscopoKey(String(escopoRaw).replace(/_/g, ' '));
    if (!key) continue;
    result[key] = normalizeIssueTypeCounts(types);
  }

  return result;
}

export function attachIssueTypesToEscopos(escopos = [], issueTypesByEscopo = {}) {
  return escopos.map((item) => {
    const fromItem = normalizeIssueTypeCounts(item.issueTypes);
    const fromStats = issueTypesByEscopo[item.key] || [];
    return {
      ...item,
      issueTypes: fromItem.length ? fromItem : fromStats,
    };
  });
}

export function buildRadarEscoposFromCounts(countsByKey = {}, issueTypesByEscopo = {}) {
  return ESCOPO_RADAR_ORDER.filter((item) => Number(countsByKey[item.key]) > 0).map((item) => ({
    key: item.key,
    label: item.label,
    color: item.color,
    total: Number(countsByKey[item.key]),
    issueTypes: issueTypesByEscopo[item.key] || [],
  }));
}

export function buildRadarByEscopoFromStorageMap(byEscopo = {}, byIssueTypeByEscopo = {}) {
  const counts = flattenByEscopoStats(byEscopo);
  const issueTypesByEscopo = parseIssueTypesByEscopoFromStats({ byIssueTypeByEscopo });
  return buildRadarEscoposFromCounts(counts, issueTypesByEscopo);
}

export function buildRadarFromStats(stats) {
  if (!stats) return null;

  const issueTypesByEscopo = parseIssueTypesByEscopoFromStats(stats);

  if (Array.isArray(stats.radarByEscopo) && stats.radarByEscopo.length) {
    const escopos = attachIssueTypesToEscopos(
      stats.radarByEscopo
        .map((item) => {
          const meta = getEscopoRadarMeta(item.key || item.label);
          return {
            key: meta.key,
            label: item.label || meta.label,
            color: item.color || meta.color,
            total: Number(item.total) || 0,
            issueTypes: item.issueTypes,
          };
        })
        .filter((item) => item.total > 0),
      issueTypesByEscopo
    );

    const total =
      Number(stats.totalTicketsExact) ||
      Number(stats.totalTickets) ||
      escopos.reduce((acc, item) => acc + item.total, 0) ||
      0;

    if (!total && !escopos.length) return null;
    return { total, escopos };
  }

  const counts = parseEscopoCountsFromStats(stats);
  const escopos = buildRadarEscoposFromCounts(counts, issueTypesByEscopo);

  const summedEscopos = escopos.reduce((acc, item) => acc + item.total, 0);
  const total =
    Number(stats.totalTicketsExact) ||
    Number(stats.totalTickets) ||
    summedEscopos ||
    0;

  if (!total && !escopos.length) return null;

  return { total, escopos };
}

/** Fallback barato: 6 count queries indexadas (~dezenas de reads), sem varrer tickets_global. */
export async function fetchEscopoCountsFromFirestore() {
  const entries = await Promise.all(
    ESCOPO_RADAR_ORDER.map(async ({ key }) => {
      const snap = await getCountFromServer(
        query(collection(db, TICKETS_GLOBAL), where('escopo', '==', key))
      );
      return [key, snap.data().count];
    })
  );

  return Object.fromEntries(entries);
}

export async function buildRadarFromStatsWithFallback(stats) {
  let statsRadar = buildRadarFromStats(stats);
  const issueTypesByEscopo = parseIssueTypesByEscopoFromStats(stats);
  const totalHint =
    Number(stats?.totalTicketsExact) ||
    Number(stats?.totalTickets) ||
    statsRadar?.total ||
    0;

  if (totalHint > 0 && !statsRadar?.escopos?.length) {
    const counts = await fetchEscopoCountsFromFirestore();
    const escopos = buildRadarEscoposFromCounts(counts, issueTypesByEscopo);
    const summed = escopos.reduce((acc, item) => acc + item.total, 0);
    statsRadar = {
      total: totalHint || summed,
      escopos,
    };
  } else if (statsRadar?.escopos?.length) {
    statsRadar = {
      ...statsRadar,
      escopos: attachIssueTypesToEscopos(statsRadar.escopos, issueTypesByEscopo),
    };
  }

  return statsRadar;
}

function buildStatusOptionsFromStats(stats) {
  const byStatus = stats?.byStatus || {};
  return Object.entries(byStatus)
    .map(([nome, total]) => ({ id: nome, nome, total: Number(total) || 0 }))
    .filter((item) => item.total > 0)
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
}

async function fetchGrupoOptionsForRadar() {
  const snap = await getDocs(collection(db, GRUPO_ATENDIMENTO));
  return snap.docs
    .map((d) => {
      const nome = d.data().nome || d.id;
      return { id: nome, nome, total: 0 };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export async function fetchRadarBootstrap() {
  // Primeiro: tentar buscar bootstrap via backend (evita varrer tickets_global no browser)
  try {
    const functions = getFunctions();
    const callable = httpsCallable(functions, 'getOperacaoRadarBootstrap');
    const resp = await callable({});
    const payload = resp?.data || resp;

    // reconstrói Map para compatibilidade com o front
    const squadGrupoMapSerializable = payload?.squadGrupoMap || {};
    const squadGrupoMap = new Map(Object.entries(squadGrupoMapSerializable));

    return {
      stats: payload?.stats || null,
      statsRadar: payload?.statsRadar || null,
      squads: Array.isArray(payload?.squads) ? payload.squads : [],
      filterOptions: payload?.filterOptions || { grupos: [], squads: [], statuses: [] },
      squadGrupoMap,
    };
  } catch (e) {
    // Fallback: mantém o comportamento antigo (caso a callable falhe)
    const [statsSnap, squads, grupos] = await Promise.all([
      getDoc(STATS_DOC),
      fetchSquadsForRadar(),
      fetchGrupoOptionsForRadar(),
    ]);

    const stats = statsSnap.exists() ? statsSnap.data() : null;
    const statsRadar = await buildRadarFromStatsWithFallback(stats);

    let statuses = buildStatusOptionsFromStats(stats);

    if (!Array.isArray(statuses) || statuses.length === 0) {
      const tickets = await fetchTicketsGlobalForRadar();
      const statusSet = new Map();
      for (const t of tickets) {
        const s = t.status ? String(t.status).trim() : '';
        if (!s) continue;
        statusSet.set(s, (statusSet.get(s) || 0) + 1);
      }

      statuses = [...statusSet.entries()]
        .map(([nome, total]) => ({ id: nome, nome, total }))
        .filter((item) => item.total > 0)
        .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
    }

    const squadOptions = squads.map((s) => ({
      id: s.id,
      nome: s.name || s.nome || s.sigla || s.id,
      sigla: s.sigla || '',
      total: 0,
    }));

    return {
      stats,
      statsRadar,
      squads,
      filterOptions: {
        grupos,
        squads: squadOptions,
        statuses,
      },
      squadGrupoMap: buildSquadGrupoMap(squads, grupos.map((g) => g.nome)),
    };
  }
}

export function mapDrillTicket(t) {
  return {
    issueKey: t.issueKey,
    issueUrl: t.issueUrl,
    summary: t.summary,
    status: t.status,
    priority: t.priority,
    issueType: t.issueType,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    grupoSuporte: t.grupoSuporte,
    grupoSolucionador: t.grupoSolucionador || '',
    parentKey: t.parentKey || null,
    epicKey: t.epicKey || null,
    linkedWorkItems: Array.isArray(t.linkedWorkItems)
      ? t.linkedWorkItems
      : Array.isArray(t.linkedTicketKeys)
        ? t.linkedTicketKeys
        : [],
    linkedTicketKeys: Array.isArray(t.linkedTicketKeys)
      ? t.linkedTicketKeys
      : Array.isArray(t.linkedWorkItems)
        ? t.linkedWorkItems
        : [],
    agingDays: t.agingDays ?? computeAgingDays(t.createdAt),
    escopo: normalizeEscopoKey(t.escopo),
    responsavelAtual: t.responsavelAtual || '',
    dataPrevisao: t.dataPrevisao || null,
    observacaoAdicional: t.observacaoAdicional || '',
    estimativaMacro: t.estimativaMacro ?? null,
    estimativaMacroJira: t.estimativaMacroJira ?? t.estimativaMacro ?? null,
    estimativaTotal: t.estimativaTotal ?? null,
    prioridadeInterna: t.prioridadeInterna ?? null,
    impedimento: t.impedimento === true,
    motivoImpedimento: t.motivoImpedimento || '',
    classificacao: t.classificacao || null,
    ciclo: t.ciclo || null,
    cicloId: t.cicloId || null,
    ciclos: Array.isArray(t.ciclos) ? t.ciclos : [],
    statusHistory: Array.isArray(t.statusHistory) ? t.statusHistory : [],
    squadPrincipal: t.squadPrincipal || null,
    dataFimDesenvolvimento: t.dataFimDesenvolvimento || null,
    dataFimTesteInterno: t.dataFimTesteInterno || null,
    dataFimTesteQa: t.dataFimTesteQa || null,
    dataFimHomologacao: t.dataFimHomologacao || null,
    dataConclusao: t.dataConclusao || null,
    planejamentoHorasDemandaFast: t.planejamentoHorasDemandaFast ?? null,
    percentualConclusao: t.percentualConclusao ?? null,
    percentualConclusaoTesteInterno: t.percentualConclusaoTesteInterno ?? null,
  };
}

function sortTicketsByUpdatedAt(a, b) {
  return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
}

export function buildDrillTicketHierarchy(tickets) {
  const mapped = tickets.map(mapDrillTicket);
  const byKey = new Map(mapped.map((ticket) => [ticket.issueKey, ticket]));
  const childrenByParent = new Map();
  const roots = [];

  for (const ticket of mapped) {
    const parentKey = ticket.parentKey;
    if (parentKey && parentKey !== ticket.issueKey && byKey.has(parentKey)) {
      if (!childrenByParent.has(parentKey)) childrenByParent.set(parentKey, []);
      childrenByParent.get(parentKey).push(ticket);
    } else {
      roots.push(ticket);
    }
  }

  roots.sort(sortTicketsByUpdatedAt);
  for (const children of childrenByParent.values()) {
    children.sort(sortTicketsByUpdatedAt);
  }

  return { roots, childrenByParent, totalTickets: mapped.length };
}

export function flattenDrillHierarchy(hierarchy, expandedKeys, limit = DRILL_LIMIT) {
  const { roots, childrenByParent } = hierarchy;
  const expanded = expandedKeys instanceof Set ? expandedKeys : new Set(expandedKeys || []);
  const rows = [];
  let count = 0;

  const visit = (ticket, depth) => {
    if (count >= limit) return;
    const children = childrenByParent.get(ticket.issueKey) || [];
    rows.push({
      ...ticket,
      depth,
      hasChildren: children.length > 0,
      childCount: children.length,
      isExpanded: expanded.has(ticket.issueKey),
      agingDays: computeAgingDays(ticket.createdAt) ?? ticket.agingDays,
      linkedTicketsLabel: formatLinkedWorkItemsLabel(ticket),
      linkedWorkItems: resolveLinkedWorkItems(ticket),
    });
    count += 1;
    if (expanded.has(ticket.issueKey)) {
      for (const child of children) {
        visit(child, depth + 1);
        if (count >= limit) break;
      }
    }
  };

  for (const root of roots) {
    visit(root, 0);
    if (count >= limit) break;
  }

  return rows;
}

export function prepareDrillHierarchy(tickets, escopoKey, issueKeyQuery) {
  let list = tickets;
  if (escopoKey) {
    list = list.filter((t) => normalizeEscopoKey(t.escopo) === escopoKey);
  }
  list = filterDrillTicketsByIssueKey(list, issueKeyQuery);
  return buildDrillTicketHierarchy(list);
}

export function getDrillTickets(tickets, escopoKey) {
  let list = tickets;
  if (escopoKey) {
    list = tickets.filter((t) => normalizeEscopoKey(t.escopo) === escopoKey);
  }
  return list
    .sort(sortTicketsByUpdatedAt)
    .slice(0, DRILL_LIMIT)
    .map(mapDrillTicket);
}

export function filterDrillTicketsByIssueKey(tickets, query) {
  const q = String(query || '').trim().toUpperCase();
  if (!q) return tickets;
  return tickets.filter((t) => String(t.issueKey || '').toUpperCase().includes(q));
}

/**
 * Mapa SLIM — apenas os campos necessários para filtros e exibição na lista.
 * Reduz drasticamente o payload em memória (~30 campos vs 60+).
 * Campos detalhados (description, datas SGT, plano de teste, IA obs, etc.)
 * são carregados sob demanda via fetchTicketById quando o modal de detalhes abre.
 */
function mapSlimTicketDoc(d) {
  const data = d.data();
  return {
    id: d.id,
    issueKey: data.issueKey || d.id,
    summary: data.summary || '',
    status: data.status || '',
    escopo: data.escopo || '',
    issueType: data.issueType || '',
    parentKey: data.parentKey || null,
    epicKey: data.epicKey || null,
    // Hierarchy / filter
    grupoSuporte: data.grupoSuporte || '',
    grupoSolucionador: data.grupoSolucionador || '',
    squadPrincipal: data.squadPrincipal || null,
    squad: data.squad || '',
    sistemasImpactados: data.sistemasImpactados || '',
    naturezaIniciativa: data.naturezaIniciativa || data.naturezaOperacao || '',
    naturezaOperacao: data.naturezaOperacao || data.naturezaIniciativa || '',
    // Status fields
    prioridadeInterna: data.prioridadeInterna ?? null,
    percentualConclusao: data.percentualConclusao ?? null,
    percentualConclusaoTesteInterno: data.percentualConclusaoTesteInterno ?? null,
    impedimento: data.impedimento === true,
    demandaVulnerabilidade: data.demandaVulnerabilidade || null,
    classificacao: data.classificacao || null,
    pacote: data.pacote || null,
    // Responsáveis
    responsavelDesenvolvimento: data.responsavelDesenvolvimento || null,
    responsavelTesteInterno: data.responsavelTesteInterno || null,
    // Ciclos
    ciclos: Array.isArray(data.ciclos) ? data.ciclos : [],
    cicloId: data.cicloId || null,
    // Datas
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null,
    dataFimTesteInterno: data.dataFimTesteInterno || null,
    dataFimDesenvolvimento: data.dataFimDesenvolvimento || null,
    dataFimHomologacao: data.dataFimHomologacao || null,
    dataConclusao: data.dataConclusao || null,
    dataFimTesteQa: data.dataFimTesteQa || null,
    // Display
    estimativaInterna: data.estimativaInterna ?? null,
    ticketsVinculados: data.ticketsVinculados || '',
    agingDays: data.agingDays ?? computeAgingDays(data.createdAt),
    fila: data.fila || '',
    severidade: data.severidade || null,
    issueUrl: data.issueUrl || '',
    // IA (modo IA na tela)
    adocaoIa: data.adocaoIa === true,
    iaStatusAdocao: data.iaStatusAdocao || null,
    iaAnaliseIA: data.iaAnaliseIA || null,
    iaAnaliseHumana: data.iaAnaliseHumana || null,
    iaDeployQa: data.iaDeployQa || null,
    iaDeployPrd: data.iaDeployPrd || null,
    iaEsforcoComIA: data.iaEsforcoComIA ?? null,
    // Extra fields needed for drill-table display in Radar Operação
    estimativaMacroJira: data.estimativaMacroJira ?? data.estimativaMacro ?? null,
    estimativaTotal: data.estimativaTotal ?? null,
    motivoImpedimento: data.motivoImpedimento || '',
    observacaoAdicional: data.observacaoAdicional || '',
    // Linked work items (for badge)
    linkedWorkItems: Array.isArray(data.linkedWorkItems) ? data.linkedWorkItems : [],
    // Slim flag so the detail modal knows it needs to enrich
    _slim: true,
  };
}

function mapFirestoreTicketDoc(d) {
const data = d.data();
  return {
    id: d.id,
    issueKey: data.issueKey || d.id,
    issueUrl: data.issueUrl,
    summary: data.summary,
    status: data.status,
    priority: data.priority,
    issueType: data.issueType,
    parentKey: data.parentKey || null,
    epicKey: data.epicKey || null,
    linkedWorkItems: Array.isArray(data.linkedWorkItems)
      ? data.linkedWorkItems
      : Array.isArray(data.linkedTicketKeys)
        ? data.linkedTicketKeys
        : [],
    linkedTicketKeys: Array.isArray(data.linkedTicketKeys)
      ? data.linkedTicketKeys
      : Array.isArray(data.linkedWorkItems)
        ? data.linkedWorkItems
        : [],
    agingDays: data.agingDays ?? computeAgingDays(data.createdAt),
    escopo: data.escopo,
    grupoSuporte: data.grupoSuporte,
    grupoSolucionador: data.grupoSolucionador,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    resolvedAt: data.resolvedAt || null,
    reopenCount: Number(data.reopenCount) || 0,
    status: data.status,
    responsavelAtual: data.responsavelAtual || '',
    dataPrevisao: data.dataPrevisao || null,
    observacaoAdicional: data.observacaoAdicional || '',
    estimativaMacro: (data.estimativaMacro !== null && data.estimativaMacro !== undefined && data.estimativaMacro !== '')
      ? data.estimativaMacro
      : (data.estimativaMacroJira ?? null),
    estimativaMacroJira: data.estimativaMacroJira ?? data.estimativaMacro ?? null,
    estimativaTotal: data.estimativaTotal ?? null,
    sistemasImpactados: data.sistemasImpactados || '',
    dataFimDesenvolvimento: data.dataFimDesenvolvimento || null,
    dataFimTesteInterno: data.dataFimTesteInterno || null,
    dataFimTesteQa: data.dataFimTesteQa || null,
    dataFimHomologacao: data.dataFimHomologacao || null,
    dataConclusao: data.dataConclusao || null,
    dataAprovacaoEfsr: data.dataAprovacaoEfsr || data.jiraDatesFlow?.aprovacao2 || null,
    dataInicioAtendimentoPlanejada: data.dataInicioAtendimentoPlanejada || null,
    dataInicioAtendimento: data.dataInicioAtendimento || data.jiraDatesFlow?.inicioDemanda || null,
    dataAprovacaoQaPlanejada: data.dataAprovacaoQaPlanejada || data.jiraDatesFlow?.dataEntrega || null,
    dataInicioHomologacaoPlanejada: data.dataInicioHomologacaoPlanejada || null,
    dataInicioHomologacao: data.dataInicioHomologacao || data.dataInicioHomologacaoEfetiva || null,
    dataInicioHomologacaoEfetiva: data.dataInicioHomologacaoEfetiva || null,
    dataFimHomologacaoPlanejada: data.dataFimHomologacaoPlanejada || null,
    dataFimHomologacaoEfetiva: data.dataFimHomologacaoEfetiva || data.jiraDatesFlow?.aprovacaoHomologacao || null,
    dataEntregaRca: data.dataEntregaRca || null,
    dataEntregaProducaoPrevista: data.dataEntregaProducaoPrevista || null,
    estimativaHoras: data.estimativaHoras ?? null,
    dataFimPlanejado: data.dataFimPlanejado || null,
    demandaFast: data.demandaFast || null,
    demandaVulnerabilidade: data.demandaVulnerabilidade || null,
    issueLinksDetailed: Array.isArray(data.issueLinksDetailed) ? data.issueLinksDetailed : [],
    prioridadeInterna: data.prioridadeInterna ?? null,
    impedimento: data.impedimento === true,
    statusHistory: Array.isArray(data.statusHistory) ? data.statusHistory : [],
    squadPrincipal: data.squadPrincipal || null,
    estimativaInterna: data.estimativaInterna ?? null,
    ciclo: data.ciclo || null,
    cicloId: data.cicloId || null,
    ciclos: Array.isArray(data.ciclos) ? data.ciclos : [],
    responsavelDesenvolvimento: data.responsavelDesenvolvimento || null,
    responsavelTesteInterno: data.responsavelTesteInterno || null,
    severidade: data.severidade || null,
    naturezaOperacao: data.naturezaOperacao || data.naturezaIniciativa || '',
    observacao: data.observacao || '',
    description: data.description || '',
    percentualConclusao: data.percentualConclusao ?? null,
    percentualConclusaoTesteInterno: data.percentualConclusaoTesteInterno ?? null,
    ticketsVinculados: data.ticketsVinculados || '',
    pacote: data.pacote || null,
    adocaoIa: data.adocaoIa === true,
    iaStatusAdocao: data.iaStatusAdocao || null,
    iaAnaliseIA: data.iaAnaliseIA || null,
    iaAnaliseIAObs: data.iaAnaliseIAObs || '',
    iaAnaliseHumana: data.iaAnaliseHumana || null,
    iaAnaliseHumanaObs: data.iaAnaliseHumanaObs || '',
    iaDeployQa: data.iaDeployQa || null,
    iaDeployQaObs: data.iaDeployQaObs || '',
    iaDeployPrd: data.iaDeployPrd || null,
    iaDeployPrdObs: data.iaDeployPrdObs || '',
    iaEsforcoComIA: data.iaEsforcoComIA ?? null,
    motivoImpedimento: data.motivoImpedimento || '',
    fila: data.fila || '',
    planejamentoHorasDemandaFast: data.planejamentoHorasDemandaFast ?? null,
    sistemasAfetados: Array.isArray(data.sistemasAfetados) ? data.sistemasAfetados : [],
    // Plano de Teste (campos SGT)
    ptAprovados:    data.ptAprovados    ?? 0,
    ptReprovados:   data.ptReprovados   ?? 0,
    ptBloqueados:   data.ptBloqueados   ?? 0,
    ptAtencao:      data.ptAtencao      ?? 0,
    ptNaoAplicavel: data.ptNaoAplicavel  ?? 0,
    ptNaoExecutado: data.ptNaoExecutado  ?? 0,
    // ── Campos SGT — classificação interna do ticket ──
    classificacao: data.classificacao || null,
    percentualConclusaoHomologacao: data.percentualConclusaoHomologacao ?? null,
    naturezaIniciativa: data.naturezaIniciativa || data.naturezaOperacao || '',
  };
}

/**
 * Atualiza os campos gerenciados internamente pelo SGT em um ticket de `tickets_global`.
 * Esses campos NÃO vêm do Jira — são preenchidos manualmente pela equipe dentro do Radar Operação.
 *
 * @param {string} issueKey
 * @param {{responsavelAtual?: string, dataPrevisao?: string|null, observacaoAdicional?: string, estimativaMacro?: number|null}} patch
 */
export async function updateTicketRadarFields(issueKey, patch) {
  if (!issueKey) throw new Error('issueKey é obrigatório.');

  const payload = {};
  if ('responsavelAtual' in patch) payload.responsavelAtual = patch.responsavelAtual || '';
  if ('dataPrevisao' in patch) payload.dataPrevisao = patch.dataPrevisao || null;
  if ('observacaoAdicional' in patch) payload.observacaoAdicional = patch.observacaoAdicional || '';
  if ('observacao' in patch) payload.observacao = patch.observacao || '';
  if ('naturezaOperacao' in patch) payload.naturezaOperacao = patch.naturezaOperacao || '';
  // sistemasImpactados → sincronizado do Jira, não editável via UI
  if ('summary' in patch) payload.summary = patch.summary || '';
  if ('estimativaMacro' in patch) {
    const numeric = patch.estimativaMacro === '' || patch.estimativaMacro == null
      ? null : Number(patch.estimativaMacro);
    payload.estimativaMacro = Number.isFinite(numeric) ? numeric : null;
  }
  if ('estimativaTotal' in patch) {
    const numeric = patch.estimativaTotal === '' || patch.estimativaTotal == null
      ? null : Number(patch.estimativaTotal);
    payload.estimativaTotal = Number.isFinite(numeric) ? numeric : null;
  }
  if ('prioridadeInterna' in patch) {
    const val = patch.prioridadeInterna === '' || patch.prioridadeInterna == null
      ? null : String(patch.prioridadeInterna);
    const allowed = (PRIORIDADE_INTERNA_OPTIONS || []).map((p) => String(p.value));
    payload.prioridadeInterna = val !== null && allowed.includes(val) ? val : null;
  }
  if ('impedimento' in patch) payload.impedimento = Boolean(patch.impedimento);
  if ('squadPrincipal' in patch) payload.squadPrincipal = patch.squadPrincipal || null;
  if ('estimativaInterna' in patch) {
    const numeric = patch.estimativaInterna === '' || patch.estimativaInterna == null
      ? null : Number(patch.estimativaInterna);
    payload.estimativaInterna = Number.isFinite(numeric) ? numeric : null;
  }
  if ('ciclo' in patch) payload.ciclo = patch.ciclo || null;
  if ('responsavelDesenvolvimento' in patch) payload.responsavelDesenvolvimento = patch.responsavelDesenvolvimento || null;
  if ('responsavelTesteInterno' in patch) payload.responsavelTesteInterno = patch.responsavelTesteInterno || null;
  if ('demandaVulnerabilidade' in patch) payload.demandaVulnerabilidade = patch.demandaVulnerabilidade || null;

  // ── Plano de Teste ──
  const PT_FIELDS = ['ptAprovados','ptReprovados','ptBloqueados','ptAtencao','ptNaoAplicavel','ptNaoExecutado'];
  for (const f of PT_FIELDS) {
    if (f in patch) {
      const n = patch[f] === '' || patch[f] == null ? 0 : Math.max(0, Math.floor(Number(patch[f])));
      payload[f] = Number.isFinite(n) ? n : 0;
    }
  }

  const SGT_DATE_FIELDS = [
    'dataFimDesenvolvimento', 'dataFimTesteInterno', 'dataFimTesteQa',
    'dataFimHomologacao', 'dataConclusao',
  ];
  for (const f of SGT_DATE_FIELDS) {
    if (f in patch) payload[f] = patch[f] || null;
  }

  payload.radarFieldsUpdatedAt = serverTimestamp();

  // ── Histórico de alterações (statusChangeLog) ──
  const PT_LABELS = {
    ptAprovados:    'PT — Aprovados',
    ptReprovados:   'PT — Reprovados',
    ptBloqueados:   'PT — Bloqueados',
    ptAtencao:      'PT — Atenção',
    ptNaoAplicavel: 'PT — Não Aplicável',
    ptNaoExecutado: 'PT — Não Executado',
  };
  const ALL_TRACKED = {
    responsavelDesenvolvimento: 'Responsável Desenvolvimento',
    responsavelTesteInterno: 'Responsável Teste Interno',
    impedimento: 'Impedido',
    observacaoAdicional: 'Motivo Impedimento',
    observacao: 'Observação',
    squadPrincipal: 'Squad Principal',
    prioridadeInterna: 'Prioridade Interna',
    estimativaInterna: 'Estimativa Interna (h)',
    demandaVulnerabilidade: 'Demanda Vulnerabilidade',
    percentualConclusao: '% Conclusão',
    percentualConclusaoTesteInterno: '% Conclusão Teste Interno',
    dataFimDesenvolvimento: 'Data Fim Desenvolvimento',
    dataFimTesteInterno: 'Data Fim Teste Interno',
    dataFimTesteQa: 'Data Fim Teste QA',
    dataFimHomologacao: 'Data Fim Homologação',
    dataConclusao: 'Data Conclusão',
    ...PT_LABELS,
  };

  const ref = doc(db, TICKETS_GLOBAL, issueKey);

  // Read current values to record "from" in the log
  const snap = await getDoc(ref);
  const current = snap.exists() ? snap.data() : {};

  await setDoc(ref, payload, { merge: true });

  // Write one log entry per tracked changed field
  const logCol = collection(db, TICKETS_GLOBAL, issueKey, 'statusChangeLog');
  const logPromises = [];
  for (const [field, label] of Object.entries(ALL_TRACKED)) {
    if (!(field in payload)) continue;
    const oldVal = current[field] ?? null;
    const newVal = payload[field] ?? null;
    // Skip if value didn't actually change
    if (String(oldVal) === String(newVal)) continue;
    logPromises.push(
      addDoc(logCol, {
        field,
        fieldLabel: label,
        oldValue: oldVal,
        newValue: newVal,
        changedAt: serverTimestamp(),
        changedBy: null, // caller can enrich; we don't have auth here
        source: 'usuario',
      })
    );
  }
  await Promise.all(logPromises);

  return payload;
}

export async function fetchTicketById(issueKey) {
  if (!issueKey) return null;
  const snap2 = await getDoc(doc(db, TICKETS_GLOBAL, issueKey));
  if (!snap2.exists()) return null;
  const mapped = mapFirestoreTicketDoc(snap2);
  const raw = snap2.data();
  return {
    ...mapped,
    estimativaTotal: raw.estimativaTotal ?? null,
    naturezaOperacao: raw.naturezaOperacao || raw.naturezaIniciativa || '',
    sistemasImpactados: raw.sistemasImpactados || '',
    observacao: raw.observacao || '',
    dataFimDesenvolvimento: raw.dataFimDesenvolvimento || null,
    dataFimTesteInterno: raw.dataFimTesteInterno || null,
    dataFimTesteQa: raw.dataFimTesteQa || null,
    dataFimHomologacao: raw.dataFimHomologacao || null,
    dataConclusao: raw.dataConclusao || null,
    ptAprovados:    raw.ptAprovados    ?? 0,
    ptReprovados:   raw.ptReprovados   ?? 0,
    ptBloqueados:   raw.ptBloqueados   ?? 0,
    ptAtencao:      raw.ptAtencao      ?? 0,
    ptNaoAplicavel: raw.ptNaoAplicavel ?? 0,
    ptNaoExecutado: raw.ptNaoExecutado ?? 0,
  };
}

/** Lê tickets do Firestore por escopo (drill-down), sem varrer tickets_global inteiro. */
export async function fetchTicketsForDrill({ escopoKey } = {}) {
  if (escopoKey) {
    const snap = await getDocs(
      query(collection(db, TICKETS_GLOBAL), where('escopo', '==', escopoKey), limit(5000))
    );
    return snap.docs.map(mapFirestoreTicketDoc);
  }

  const perEscopoLimit = Math.max(500, Math.ceil(DRILL_LIMIT / ESCOPO_RADAR_ORDER.length) + 200);
  const snaps = await Promise.all(
    ESCOPO_RADAR_ORDER.map(({ key }) =>
      getDocs(
        query(collection(db, TICKETS_GLOBAL), where('escopo', '==', key), limit(perEscopoLimit))
      )
    )
  );

  const tickets = [];
  for (const snap of snaps) {
    snap.docs.forEach((d) => tickets.push(mapFirestoreTicketDoc(d)));
  }
  return tickets;
}

/**
 * Busca tickets para o Planejamento de Ciclos.
 *
 * Estratégia otimizada (v0.1.638):
 * 1. Carrega todos os escopos EM PARALELO (Promise.all) — elimina latência sequencial.
 * 2. Usa mapa SLIM (mapSlimTicketDoc) — ~30 campos vs 60+, reduz payload/memória.
 * 3. Callback onBatch(tickets, escopo) chamado assim que cada escopo termina,
 *    permitindo renderização progressiva no componente.
 * 4. PAGE_SIZE=500 com cursor orderBy(documentId()) evita o erro 128MiB.
 *
 * @param {object} opts
 * @param {string[]} opts.escopos - Escopos a buscar
 * @param {function} [opts.onProgress] - (total) => void — total acumulado
 * @param {function} [opts.onBatch] - (tickets, escopo) => void — batch por escopo
 * @param {boolean} [opts.fullMap] - Se true, usa mapa completo (legado)
 */
export async function fetchTicketsForRoadmap({ escopos = [], onProgress, onBatch, fullMap = false } = {}) {
  const mapper = fullMap ? mapFirestoreTicketDoc : mapSlimTicketDoc;

  if (escopos.length > 0) {
    let totalLoaded = 0;

    // Carrega todos os escopos em PARALELO
    await Promise.all(escopos.map(async (escopo) => {
      const escopoTickets = [];
      let lastDoc = null;

      while (true) {
        const constraints = [
          where('escopo', '==', escopo),
          orderBy(documentId()),
          limit(PAGE_SIZE),
        ];
        if (lastDoc) constraints.push(startAfter(lastDoc));
        const snap = await getDocs(query(collection(db, TICKETS_GLOBAL), ...constraints));
        if (snap.empty) break;
        snap.docs.forEach((d) => escopoTickets.push(mapper(d)));
        lastDoc = snap.docs[snap.docs.length - 1];
        if (snap.size < PAGE_SIZE) break;
      }

      totalLoaded += escopoTickets.length;
      onBatch?.(escopoTickets, escopo);
      onProgress?.(totalLoaded);
    }));

    // Retorna vazio — o chamador usa onBatch para acumular progressivamente.
    // Para compatibilidade backward, retornamos array vazio já que tudo foi
    // entregue via onBatch. O caller deve tratar isso.
    return [];
  }
  return fetchTicketsGlobalForRadar({ onProgress });
}

export async function fetchTicketsGlobalForRadar({ onProgress } = {}) {
  const tickets = [];
  let lastDoc = null;

  while (true) {
    let q = query(
      collection(db, TICKETS_GLOBAL),
      orderBy(documentId()),
      limit(PAGE_SIZE)
    );
    if (lastDoc) {
      q = query(
        collection(db, TICKETS_GLOBAL),
        orderBy(documentId()),
        startAfter(lastDoc),
        limit(PAGE_SIZE)
      );
    }

    const snap = await getDocs(q);
    if (snap.empty) break;

    snap.docs.forEach((d) => {
      tickets.push(mapFirestoreTicketDoc(d));
    });

    onProgress?.(tickets.length);
    lastDoc = snap.docs[snap.docs.length - 1];
    if (snap.size < PAGE_SIZE) break;
  }

  return tickets;
}

export async function fetchSquadsForRadar() {
  const snap = await getDocs(collection(db, 'squads'));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(a.sigla || a.name || '').localeCompare(String(b.sigla || b.name || ''), 'pt-BR'));
}

export function getFilterSummary(filters) {
  const parts = [];
  if (filters.grupos?.size) parts.push(`${filters.grupos.size} grupo(s)`);
  if (filters.squads?.size) parts.push(`${filters.squads.size} squad(s)`);
  if (filters.statuses?.size) parts.push(`${filters.statuses.size} status`);
  if (!parts.length) {
    return 'Filtros independentes: selecione grupo, squad, status ou qualquer combinação.';
  }
  return `Filtro ativo: ${parts.join(', ')}. Filtros funcionam de forma independente ou combinada.`;
}

/** Escuta mudanças em tempo real no doc operacao_stats/summary. Retorna unsubscribe. */
export function subscribeOperacaoStats(onChange) {
  return onSnapshot(STATS_DOC, (snap) => {
    onChange(snap.exists() ? snap.data() : null);
  });
}

export { ESCOPO_SEED };
