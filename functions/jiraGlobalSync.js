"use strict";

const admin = require("firebase-admin");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const {
  JQLS_DEFAULT,
  ESCOPO_SEED,
  TICKET_FIELD_DEFINITIONS,
} = require("./jqlCarga");

const TICKETS_GLOBAL = "tickets_global";
const SYNC_RUNS = "jira_sync_runs";
const GRUPO_ATENDIMENTO = "grupo_atendimento";
const ESCOPO_COLLECTION = "escopo";
const OPERACAO_STATS_DOC = "operacao_stats/summary";

const ISSUES_PER_STEP = 20;
const MAX_WRITE_BATCH = 200;
// Limite máximo de entradas no statusHistory por ticket (evita documentos gigantes)
const MAX_STATUS_HISTORY = 150;

const ESCOPO_RADAR_ORDER = [
  { key: "PROBLEMAS", label: "PROBLEMAS", color: "#f87171" },
  { key: "DEMANDA FAST", label: "DEMANDA FAST", color: "#fb923c" },
  { key: "DEMANDA", label: "DEMANDA", color: "#facc15" },
  { key: "INCIDENTE", label: "INCIDENTE", color: "#4ade80" },
  { key: "SOLICITACAO", label: "SOLICITACAO", color: "#22d3ee" },
  { key: "CATALOGO", label: "CATALOGO", color: "#a78bfa" },
  { key: "PRECIFICACAO DEMANDAS", label: "PRECIFICACAO DEMANDAS", color: "#f472b6" },
];

function normalizeEscopoKey(raw) {
  const value = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  if (!value) return "";
  if (value.startsWith("SOLICIT")) return "SOLICITACAO";
  if (value.startsWith("CATAL")) return "CATALOGO";
  if (value.startsWith("PRECIF")) return "PRECIFICACAO DEMANDAS";
  // Aliases: plurais ou grafias alternativas
  if (value === "DEMANDAS FAST") return "DEMANDA FAST";
  if (value === "INCIDENTES")    return "INCIDENTE";
  if (value === "DEMANDAS")      return "DEMANDA";
  if (value === "PROBLEMAS")     return "PROBLEMAS";
  return value;
}

function flattenByEscopoStats(raw) {
  const counts = {};
  const visit = (node, parts) => {
    if (node == null) return;
    if (typeof node === "number") {
      const key = normalizeEscopoKey(parts.join(" "));
      if (key) counts[key] = (counts[key] || 0) + node;
      return;
    }
    if (typeof node !== "object" || Array.isArray(node)) return;
    for (const [part, value] of Object.entries(node)) {
      const label = String(part).replace(/_/g, " ");
      const numeric = Number(value);
      if (Number.isFinite(numeric) && typeof value !== "object") {
        const key = normalizeEscopoKey([...parts, label].filter(Boolean).join(" "));
        if (key) counts[key] = (counts[key] || 0) + numeric;
      } else if (value && typeof value === "object") {
        visit(value, [...parts, label]);
      }
    }
  };
  visit(raw, []);
  return counts;
}

function buildRadarByEscopoFromStorageMap(byEscopo = {}, byIssueTypeByEscopo = {}) {
  const counts = flattenByEscopoStats(byEscopo);
  const issueTypesByEscopo = {};
  for (const [escopoRaw, types] of Object.entries(byIssueTypeByEscopo || {})) {
    const key = normalizeEscopoKey(String(escopoRaw).replace(/_/g, " "));
    if (!key || !types || typeof types !== "object") continue;
    issueTypesByEscopo[key] = Object.entries(types)
      .map(([name, total]) => ({ name: String(name).trim() || "Sem tipo", total: Number(total) || 0 }))
      .filter((item) => item.total > 0)
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "pt-BR"));
  }

  return ESCOPO_RADAR_ORDER.filter((item) => Number(counts[item.key]) > 0).map((item) => ({
    key: item.key,
    label: item.label,
    color: item.color,
    total: Number(counts[item.key]),
    issueTypes: issueTypesByEscopo[item.key] || [],
  }));
}

const STANDARD_JIRA_FIELDS = [
  "summary",
  "description",
  "environment",
  "status",
  "assignee",
  "reporter",
  "creator",
  "project",
  "issuetype",
  "priority",
  "labels",
  "components",
  "fixVersions",
  "versions",
  "parent",
  "created",
  "updated",
  "resolutiondate",
  "duedate",
  "comment",
  "attachment",
  "subtasks",
  "votes",
  "watches",
  "timespent",
  "timeestimate",
  "timeoriginalestimate",
  "resolution",
  "issuelinks",
];

let _db;

function getDb() {
  if (!_db) {
    _db = getFirestore(undefined, "default");
  }
  return _db;
}

function getJiraCredentials() {
  const token = process.env.JIRA_API_TOKEN;
  const email = process.env.JIRA_USER_EMAIL;
  const domain = process.env.JIRA_DOMAIN || "jiracpfl.atlassian.net";
  if (!token || !email) {
    throw new Error("Credenciais do Jira não configuradas no servidor.");
  }
  const authHeader = `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;
  const baseUrl = `https://${domain}`;
  return { token, email, domain, authHeader, baseUrl };
}

async function jiraFetch(path, { method = "GET", body } = {}) {
  const { authHeader, baseUrl } = getJiraCredentials();
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: authHeader,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Jira retornou ${response.status}: ${errorText}`);
  }
  return response.json();
}

function normalizeJqlForCombine(jql) {
  if (!jql || typeof jql !== 'string') return "";
  // Remove ORDER BY e outros modificadores finais
  let normalized = jql
    .replace(/\s+ORDER BY\s+.*$/i, "")
    .replace(/\s+LIMIT\s+\d+\s*$/i, "")
    .trim();
  
  // Garante balanceamento de parênteses removendo extras no final
  let openCount = 0;
  for (const char of normalized) {
    if (char === '(') openCount++;
    if (char === ')') openCount--;
  }
  
  // Se há mais fechamentos que aberturas, remove os extras do final
  while (openCount < 0 && normalized.endsWith(')')) {
    normalized = normalized.slice(0, -1).trim();
    openCount++;
  }
  
  // Se há mais aberturas que fechamentos, adiciona os fechamentos necessários
  while (openCount > 0) {
    normalized += ')';
    openCount--;
  }
  
  return normalized;
}

function buildCombinedOrJql(batches) {
  // Filtra apenas batches com JQL válido (não vazio/null)
  const validBatches = batches
    .filter((b) => b.jql && typeof b.jql === 'string' && b.jql.trim())
    .map((b) => {
      const normalized = normalizeJqlForCombine(b.jql);
      if (!normalized) {
        console.warn(`[buildCombinedOrJql] JQL vazio após normalizar para batch ${b.label || b.escopoId}`);
        return null;
      }
      return { ...b, normalized };
    })
    .filter(Boolean);
  
  if (validBatches.length === 0) {
    console.warn("[buildCombinedOrJql] Nenhum JQL válido encontrado nos batches!");
    return "";
  }
  
  return validBatches
    .map((b) => `(${b.normalized})`)
    .join(" OR ");
}

/**
 * Conta o total real de issues para um JQL paginando via cursor-based API.
 * Usa maxResults:5000 (máximo permitido) e fields:["summary"] para minimizar payload.
 * Retorna o número exato de issues encontrados.
 */
async function countAllIssues(jql) {
  let total = 0;
  let nextPageToken = null;
  do {
    const body = { jql, maxResults: 5000, fields: ["summary"] };
    if (nextPageToken) body.nextPageToken = nextPageToken;
    const data = await jiraFetch("/rest/api/3/search/jql", { method: "POST", body });
    // Se a API retornar total diretamente, usa e para
    if (data.total != null) return Number(data.total);
    total += (data.issues || []).length;
    nextPageToken = data.nextPageToken || null;
    if (data.isLast !== false) break; // isLast:true ou undefined = última página
  } while (nextPageToken);
  return total;
}

async function getApproxCount(jql) {
  return countAllIssues(jql);
}

function stripNumericPrefix(str) {
  if (!str) return str;
  return str.replace(/^\d+\s*-\s*/, "").trim() || str.trim();
}

function extractFieldValue(raw) {
  if (raw == null) return null;
  if (typeof raw === "string") return stripNumericPrefix(raw) || null;
  if (typeof raw === "number" || typeof raw === "boolean") return String(raw);
  if (Array.isArray(raw)) {
    const values = raw.map(extractFieldValue).filter(Boolean);
    return values.length ? values.join(", ") : null;
  }
  if (typeof raw === "object") {
    for (const key of ["value", "name", "displayName", "key"]) {
      if (raw[key]) return stripNumericPrefix(String(raw[key]));
    }
    if (Array.isArray(raw.content)) {
      const parts = [];
      for (const block of raw.content) {
        for (const item of block.content || []) {
          if (item.type === "text" && item.text) parts.push(item.text);
        }
      }
      return parts.length ? parts.join("\n") : null;
    }
  }
  return null;
}

/**
 * Extrai o valor completo do campo sem remover prefixos numéricos.
 * Usado para campos como naturezaIniciativa onde "1 - Manutenção Evolutiva"
 * deve ser preservado integralmente.
 * Suporta cascading selects do Jira: { value: "Parent", child: { value: "Child" } }
 * → "Parent - Child"
 */
function extractFieldValueFull(raw) {
  if (raw == null) return null;
  if (typeof raw === "string") return raw.trim() || null;
  if (typeof raw === "number" || typeof raw === "boolean") return String(raw);
  if (Array.isArray(raw)) {
    const values = raw.map(extractFieldValueFull).filter(Boolean);
    return values.length ? values.join(", ") : null;
  }
  if (typeof raw === "object") {
    // Cascading select: { value: "Técnica", child: { value: "Risco" } }
    if (raw.value != null) {
      const parent = String(raw.value).trim();
      if (raw.child && raw.child.value != null) {
        const child = String(raw.child.value).trim();
        if (child) return `${parent} - ${child}`;
      }
      return parent || null;
    }
    for (const key of ["name", "displayName", "key"]) {
      if (raw[key]) return String(raw[key]).trim() || null;
    }
    if (Array.isArray(raw.content)) {
      const parts = [];
      for (const block of raw.content) {
        for (const item of block.content || []) {
          if (item.type === "text" && item.text) parts.push(item.text);
        }
      }
      return parts.length ? parts.join("\n") : null;
    }
  }
  return null;
}

function extractUser(fields, key) {
  const user = fields[key];
  if (!user) return { name: null, email: null, accountId: null };
  return {
    name: user.displayName || null,
    email: user.emailAddress || null,
    accountId: user.accountId || null,
  };
}

function slugify(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120) || "sem-nome";
}

function truncateText(text, max = 2000) {
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/**
 * Normalizes a Jira date value to full ISO format "yyyy-mm-dd".
 * Jira date custom fields sometimes return partial dates like "10-30" (mm-dd)
 * without the year. This function prepends the current year in that case.
 */
function normalizeJiraDate(val) {
  if (!val) return null;
  const s = String(val).trim();
  // Already full ISO date: yyyy-mm-dd or yyyy-mm-ddTHH:...
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s;
  // Partial Jira format: mm-dd (no year) — prepend current year
  const mmdd = s.match(/^(\d{2})-(\d{2})$/);
  if (mmdd) {
    const year = new Date().getFullYear();
    return `${year}-${mmdd[1]}-${mmdd[2]}`;
  }
  // Partial with time: mm-ddTHH:mm:ss
  const mmddT = s.match(/^(\d{2})-(\d{2})T/);
  if (mmddT) {
    const year = new Date().getFullYear();
    return `${year}-${mmddT[1]}-${mmddT[2]}${s.slice(5)}`;
  }
  return s;
}

function computeAgingDays(createdAt) {
  if (!createdAt) return null;
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return null;
  const now = new Date();
  const startUtc = Date.UTC(created.getUTCFullYear(), created.getUTCMonth(), created.getUTCDate());
  const endUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.max(0, Math.floor((endUtc - startUtc) / 86400000));
}

function extractIssueKeyFromRef(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    const match = value.match(/[A-Z][A-Z0-9]+-\d+/);
    return match ? match[0] : null;
  }
  if (typeof value === 'object' && value.key) return value.key;
  return null;
}

function extractLinkedWorkItems(issue, fieldIds) {
  const fields = issue.fields || {};
  const linkedKey = extractIssueKeyFromRef(
    fieldIds?.parentLink ? fields[fieldIds.parentLink] : null
  );
  if (!linkedKey || linkedKey === issue.key) return [];
  return [linkedKey];
}

/**
 * Extrai os vínculos (issuelinks) do Jira com detalhes do ticket vinculado
 * (chave, tipo de issue e status), usados pelos indicadores de Observabilidade.
 * Não requer chamada extra à API — os dados já vêm expandidos na resposta de busca.
 */
function extractIssueLinksDetailed(issue) {
  const links = issue.fields?.issuelinks || [];
  const result = [];
  for (const link of links) {
    const targetIssue = link.outwardIssue || link.inwardIssue;
    if (!targetIssue) continue;
    result.push({
      key: targetIssue.key,
      issueType: (targetIssue.fields || {}).issuetype?.name || null,
      status: (targetIssue.fields || {}).status?.name || null,
      linkTypeName: (link.type || {}).name || null,
      direction: link.outwardIssue ? "outward" : "inward",
    });
  }
  return result;
}

let _fieldMapCache = null;
let _fieldIdsCache = null;

async function getFieldMap() {
  if (_fieldMapCache) return _fieldMapCache;
  const fields = await jiraFetch("/rest/api/3/field");
  _fieldMapCache = {};
  for (const field of fields) {
    if (field.name && field.id) {
      _fieldMapCache[field.name] = field.id;
    }
  }
  return _fieldMapCache;
}

function resolveFieldId(fieldMap, candidates) {
  for (const name of candidates) {
    if (fieldMap[name]) return fieldMap[name];
  }
  return null;
}

// IDs conhecidos dos campos de data de planejamento (obtidos de jira_fields.json)
// Usados como fallback caso o resolveFieldId não encontre pelo nome
const KNOWN_DATE_FIELD_IDS = {
  data_aprovacao_efsr: "customfield_10259",
  data_inicio_atendimento_planejada: "customfield_10434",
  data_inicio_atendimento: "customfield_10260",
  data_aprovacao_qa_planejada: "customfield_10435",
  data_inicio_homologacao_planejada: "customfield_10261",
  data_inicio_homologacao_efetiva: "customfield_10431",
  data_fim_homologacao_planejada: "customfield_10262",
  data_fim_homologacao_efetiva: "customfield_10432",
  data_entrega_producao_prevista: "customfield_10263",
  estimativa_horas: "customfield_10425",
  estimativa_macro: "customfield_10266",
  estimativa_total: "customfield_10437",
  data_fim_planejado: "customfield_16711",
  planejamento_horas_demanda_fast: "customfield_14314",
  demanda_vulnerabilidade: "customfield_19626",
  responsavel_execucao: "customfield_10608",
  severidade: "customfield_10882",
  severidade_en: "customfield_10047",
  sistemas_impactados: "customfield_10325",
  // Natureza da Iniciativa — cascading select (parent - child) obrigatório para DEMANDA
  natureza_iniciativa: "customfield_15208",
  // Torre de Atuação da Demanda
  torre_atuacao: "customfield_10314",
  // Tempo de Esforço (Horas) — campo numérico preenchido pela equipe no Jira
  tempo_esforco_horas: "customfield_14752",
  // Data de encerramento — campo datetime customizado (customfield_10887)
  // NÃO é o mesmo que resolutiondate (data de resolução do workflow Jira)
  data_encerramento: "customfield_10887",
  // Grupo Aprovador Horas — Dropdown/Select (customfield_14746)
  grupo_aprovador_horas: "customfield_14746",
};

async function resolveTicketFieldIds() {
  if (_fieldIdsCache) return _fieldIdsCache;
  const fieldMap = await getFieldMap();
  const ids = {
    empresa: resolveFieldId(fieldMap, ["Empresa"]),
    fornecedor: resolveFieldId(fieldMap, ["Fornecedor"]),
    epicLink: resolveFieldId(fieldMap, ["Epic Link"]),
    parentLink: resolveFieldId(fieldMap, ["Parent Link", "Parent link"]),
  };
  for (const [col, candidates] of Object.entries(TICKET_FIELD_DEFINITIONS)) {
    // Tenta resolver pelo nome; usa ID hardcoded como fallback
    ids[col] = resolveFieldId(fieldMap, candidates) || KNOWN_DATE_FIELD_IDS[col] || null;
  }
  _fieldIdsCache = ids;
  return ids;
}

function buildJiraFieldList(fieldIds) {
  const custom = new Set(
    Object.values(fieldIds || {}).filter((id) => id && String(id).startsWith("customfield_"))
  );
  return [...STANDARD_JIRA_FIELDS, ...custom];
}

function parseJiraIssueForGlobal(issue, { escopo, syncBatch, fieldIds, baseUrl }) {
  const fields = issue.fields || {};
  const status = fields.status || {};
  const statusCategory = status.statusCategory || {};
  const project = fields.project || {};
  const issueType = fields.issuetype || {};
  const priorityRaw = fields.priority || {};
  // Extrai o nome completo da prioridade como string pura do Jira (sem remover prefixos)
  const priorityName = priorityRaw.name
    ? String(priorityRaw.name).trim()
    : (priorityRaw.id ? String(priorityRaw.id).trim() : null);
  const assignee = extractUser(fields, "assignee");
  const reporter = extractUser(fields, "reporter");
  const creator = extractUser(fields, "creator");

  // Campos de data/datetime — NÃO aplicar stripNumericPrefix pois isso corta o ano
  // Ex: "2024-10-01T17:25:14.527-0300" → stripNumericPrefix → "10-01T17:25:..." → ano errado
  const DATE_COLS = new Set([
    "data_aprovacao_efsr", "data_inicio_atendimento_planejada", "data_inicio_atendimento",
    "data_aprovacao_qa_planejada", "data_inicio_homologacao_planejada", "data_inicio_homologacao_efetiva",
    "data_fim_homologacao_planejada", "data_fim_homologacao_efetiva", "data_entrega_producao_prevista",
    "data_fim_planejado", "data_atividade", "data_encerramento",
  ]);

  const extracted = {};
  for (const col of Object.keys(TICKET_FIELD_DEFINITIONS)) {
    const fid = fieldIds[col];
    if (!fid) {
      extracted[col] = null;
      continue;
    }
    if (DATE_COLS.has(col)) {
      // Extração raw: preserva a string ISO completa sem remover prefixos numéricos
      const raw = fields[fid];
      extracted[col] = typeof raw === "string" ? raw.trim() || null : null;
    } else if (col === "natureza_iniciativa") {
      extracted[col] = extractFieldValueFull(fields[fid]);
    } else {
      extracted[col] = extractFieldValue(fields[fid]);
    }
  }

  const empresa =
    extractFieldValue(fields[fieldIds.empresa]) || extracted.empresa || null;
  const fornecedor =
    extractFieldValue(fields[fieldIds.fornecedor]) || extracted.fornecedor || null;

  let epicKey = null;
  if (fieldIds.epicLink) {
    epicKey = extractFieldValue(fields[fieldIds.epicLink]);
  }

  const linkedWorkItems = extractLinkedWorkItems(issue, fieldIds);
  const agingDays = computeAgingDays(fields.created);
  const parentKey = (fields.parent || {}).key || null;

  const labels = Array.isArray(fields.labels) ? fields.labels : [];
  const components = (fields.components || [])
    .map((c) => c.name)
    .filter(Boolean);

  return {
    jiraId: String(issue.id || ""),
    issueKey: issue.key,
    issueUrl: `${baseUrl}/browse/${issue.key}`,
    summary: fields.summary || "",
    description: truncateText(extractFieldValue(fields.description)),
    environment: truncateText(extractFieldValue(fields.environment), 500),
    status: status.name || null,
    statusCategory: statusCategory.name || null,
    statusCategoryKey: statusCategory.key || null,
    resolution: (fields.resolution || {}).name || null,
    assignee: assignee.name,
    assigneeEmail: assignee.email,
    reporter: reporter.name,
    reporterEmail: reporter.email,
    creator: creator.name,
    projectKey: project.key || null,
    projectName: project.name || null,
    issueType: issueType.name || null,
    priority: priorityName,
    prioridadeInterna: priorityName,
    escopo: escopo || null,
    syncBatch: syncBatch || null,
    empresa,
    fornecedor,
    naturezaIniciativa: extracted.natureza_iniciativa || null,
    grupoSuporte: extracted.grupo_suporte || null,
    grupoSolucionador: extracted.grupo_solucionador || null,
    grupoAprovadorHoras: extracted.grupo_aprovador_horas || null,
    fornecedorTi: extracted.fornecedor_ti || null,
    demandaFast: extracted.demanda_fast || null,
    torreAtuacao: extracted.torre_atuacao || null,
    fornecedoresDropdown: extracted.fornecedores_dropdown || null,
    reopenCount: Number(extracted.quantidade_reaberturas) || 0,
    dataAprovacaoEfsr: extracted.data_aprovacao_efsr || null,
    dataInicioAtendimentoPlanejada: extracted.data_inicio_atendimento_planejada || null,
    dataInicioAtendimento: extracted.data_inicio_atendimento || null,
    dataAprovacaoQaPlanejada: extracted.data_aprovacao_qa_planejada || null,
    dataInicioHomologacaoPlanejada: extracted.data_inicio_homologacao_planejada || null,
    dataInicioHomologacaoEfetiva: extracted.data_inicio_homologacao_efetiva || null,
    dataFimHomologacaoPlanejada: extracted.data_fim_homologacao_planejada || null,
    dataFimHomologacaoEfetiva: extracted.data_fim_homologacao_efetiva || null,
    dataEntregaProducaoPrevista: extracted.data_entrega_producao_prevista || null,
    estimativaHoras: (() => { if (extracted.estimativa_horas == null) return null; const n = Number(extracted.estimativa_horas); return Number.isFinite(n) ? n : null; })(),
    // estimativaMacro (customfield_10266) é Dropdown/Select — armazenar como string (ex: "P", "M", "G", "GG")
    estimativaMacro: extracted.estimativa_macro || null,
    estimativaTotal: (() => { if (extracted.estimativa_total == null) return null; const n = Number(extracted.estimativa_total); return Number.isFinite(n) ? n : null; })(),
    tempoEsforcoHoras: (() => { if (extracted.tempo_esforco_horas == null) return null; const n = Number(extracted.tempo_esforco_horas); return Number.isFinite(n) ? n : null; })(),
    // estimativaMacroJira = valor textual do dropdown de estimativa macro do Jira (ex: "P", "M", "G", "GG")
    estimativaMacroJira: extracted.estimativa_macro || null,
    dataAtividade: normalizeJiraDate(extracted.data_atividade),
    dataEncerramento: normalizeJiraDate(extracted.data_encerramento) || null,
    dataFimPlanejado: extracted.data_fim_planejado || null,
    planejamentoHorasDemandaFast: extracted.planejamento_horas_demanda_fast != null ? Number(extracted.planejamento_horas_demanda_fast) : null,
    demandaVulnerabilidade: extracted.demanda_vulnerabilidade || null,
    responsavelExecucao: extracted.responsavel_execucao || null,
    severidade: extracted.severidade || extractFieldValue(fields["customfield_10047"]) || null,
    sistemasImpactados: extracted.sistemas_impactados || null,
    issueLinksDetailed: extractIssueLinksDetailed(issue),
    labels,
    components,
    parentKey,
    epicKey,
    linkedWorkItems,
    linkedTicketKeys: linkedWorkItems,
    agingDays,
    createdAt: fields.created || null,
    updatedAt: fields.updated || null,
    resolvedAt: fields.resolutiondate || null,
    dueDate: fields.duedate || null,
    commentCount: (fields.comment || {}).total || 0,
    attachmentCount: (fields.attachment || []).length,
    subtaskCount: (fields.subtasks || []).length,
    statusHistory: extractStatusHistory(issue),
  };
}

async function seedEscopos() {
  const db = getDb();
  const batch = db.batch();
  for (const item of ESCOPO_SEED) {
    const ref = db.collection(ESCOPO_COLLECTION).doc(item.id);
    batch.set(
      ref,
      {
        nome: item.nome,
        ordem: item.ordem,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }
  await batch.commit();
}

async function upsertGruposFromTickets(tickets) {
  const db = getDb();
  const names = new Set();
  for (const ticket of tickets) {
    if (ticket.grupoSuporte) names.add(ticket.grupoSuporte.trim());
    if (ticket.grupoSolucionador) names.add(ticket.grupoSolucionador.trim());
  }
  if (!names.size) return;

  const batch = db.batch();
  let count = 0;
  for (const nome of names) {
    if (!nome) continue;
    const ref = db.collection(GRUPO_ATENDIMENTO).doc(slugify(nome));
    batch.set(
      ref,
      {
        nome,
        origem: "jira_sync",
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    count += 1;
    if (count >= MAX_WRITE_BATCH) break;
  }
  if (count > 0) await batch.commit();
}

async function incrementStatsCounters(tickets) {
  if (!tickets.length) return;
  const db = getDb();
  const updates = {
    totalTickets: FieldValue.increment(tickets.length),
    lastIncrementalAt: FieldValue.serverTimestamp(),
  };

  const byEscopo = {};
  const byStatus = {};
  const byProject = {};
  const byIssueTypeByEscopo = {};
  const byStatusByEscopo = {};

  for (const ticket of tickets) {
    if (ticket.escopo) {
      byEscopo[ticket.escopo] = (byEscopo[ticket.escopo] || 0) + 1;
      const escopoKey = normalizeEscopoKey(ticket.escopo);
      const issueType = String(ticket.issueType || "Sem tipo").trim() || "Sem tipo";
      if (escopoKey) {
        if (!byIssueTypeByEscopo[escopoKey]) byIssueTypeByEscopo[escopoKey] = {};
        byIssueTypeByEscopo[escopoKey][issueType] =
          (byIssueTypeByEscopo[escopoKey][issueType] || 0) + 1;
        // Per-escopo status distribution
        if (ticket.status) {
          if (!byStatusByEscopo[escopoKey]) byStatusByEscopo[escopoKey] = {};
          byStatusByEscopo[escopoKey][ticket.status] =
            (byStatusByEscopo[escopoKey][ticket.status] || 0) + 1;
        }
      }
    }
    if (ticket.status) byStatus[ticket.status] = (byStatus[ticket.status] || 0) + 1;
    if (ticket.projectKey) byProject[ticket.projectKey] = (byProject[ticket.projectKey] || 0) + 1;
  }

  for (const [key, value] of Object.entries(byEscopo)) {
    updates[`byEscopo.${key}`] = FieldValue.increment(value);
  }
  for (const [key, value] of Object.entries(byStatus)) {
    updates[`byStatus.${key}`] = FieldValue.increment(value);
  }
  for (const [key, value] of Object.entries(byProject)) {
    updates[`byProject.${key}`] = FieldValue.increment(value);
  }

  const issueTypePatch = { byIssueTypeByEscopo: {} };
  for (const [escopoKey, types] of Object.entries(byIssueTypeByEscopo)) {
    issueTypePatch.byIssueTypeByEscopo[escopoKey] = {};
    for (const [issueType, count] of Object.entries(types)) {
      issueTypePatch.byIssueTypeByEscopo[escopoKey][issueType] = FieldValue.increment(count);
    }
  }

  const statusEscopoPatch = { byStatusByEscopo: {} };
  for (const [escopoKey, statuses] of Object.entries(byStatusByEscopo)) {
    statusEscopoPatch.byStatusByEscopo[escopoKey] = {};
    for (const [status, count] of Object.entries(statuses)) {
      statusEscopoPatch.byStatusByEscopo[escopoKey][status] = FieldValue.increment(count);
    }
  }

  await db.doc(OPERACAO_STATS_DOC).set(updates, { merge: true });
  if (Object.keys(byStatusByEscopo).length) {
    await db.doc(OPERACAO_STATS_DOC).set(statusEscopoPatch, { merge: true });
  }
  if (Object.keys(byIssueTypeByEscopo).length) {
    await db.doc(OPERACAO_STATS_DOC).set(issueTypePatch, { merge: true });
  }
}

async function finalizeOperacaoStats(runRef, run) {
  const db = getDb();
  const [totalSnap, statsSnap] = await Promise.all([
    db.collection(TICKETS_GLOBAL).count().get(),
    db.doc(OPERACAO_STATS_DOC).get(),
  ]);
  const stats = statsSnap.data() || {};
  const radarByEscopo = buildRadarByEscopoFromStorageMap(
    stats.byEscopo || {},
    stats.byIssueTypeByEscopo || {}
  );

  await db.doc(OPERACAO_STATS_DOC).set(
    {
      totalTicketsExact: totalSnap.data().count,
      radarByEscopo,
      syncInProgress: false,
      lastSyncAt: FieldValue.serverTimestamp(),
      lastRunId: runRef.id,
      lastSyncTicketsFetched: run.ticketsFetched || 0,
      lastSyncTicketsUpserted: run.ticketsUpserted || 0,
      lastSyncTotalEstimated: run.totalEstimated || 0,
      firestoreMitigation: {
        strategy: "lean_docs_no_raw_fields",
        chunkedSync: true,
        statsPreAggregated: true,
        batchWrites: true,
        notes:
          "~31k documentos enxutos (~1-3 KB) cabem no Firestore; leituras do painel usam operacao_stats/summary.",
      },
    },
    { merge: true }
  );
}

/**
 * Carrega os batches de JQL do documento `operacao_config/jql_overrides`.
 * Fallback: se o documento não existe ou está vazio, usa JQLS_DEFAULT.
 * Os JQLs são editáveis pelo usuário via UI (OperacaoConfig.jsx);
 * o Firestore é a única fonte de verdade.
 */
async function loadJqlBatchesWithOverrides() {
  try {
    const db = getDb();
    const docRef = db.doc('operacao_config/jql_overrides');
    const snap = await docRef.get();

    // Se o documento não existe ou está vazio, usa JQLS_DEFAULT
    if (!snap.exists) {
      console.log("[jiraGlobalSync] operacao_config/jql_overrides não encontrado — usando JQLS_DEFAULT...");
      return JQLS_DEFAULT;
    }

    const data = snap.data() || {};
    
    // Monta mapa escopoId → JQL do Firestore
    const overridesMap = {};
    for (const [key, value] of Object.entries(data)) {
      if (value && typeof value === 'string') {
        overridesMap[key] = value;
      }
    }

    // Se não há overrides, retorna JQLS_DEFAULT
    if (Object.keys(overridesMap).length === 0) {
      console.log("[jiraGlobalSync] operacao_config/jql_overrides vazio — usando JQLS_DEFAULT...");
      return JQLS_DEFAULT;
    }

    // Substitui JQL de cada escopo pelo override, se existir.
    // Tenta múltiplas chaves para tolerar grafias alternativas gravadas pelo UI
    // (ex: "DEMANDAS FAST", "demanda-fast", "DEMANDA FAST", "incidente", etc.)
    console.log(`[jiraGlobalSync] Carregados ${Object.keys(overridesMap).length} overrides de JQL`);

    // Normaliza todas as chaves do mapa para slug lowercase (ex: "demanda-fast")
    const slugKey = (s) =>
      String(s || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[^a-z0-9-]/g, "");

    const overridesNormalized = {};
    for (const [k, v] of Object.entries(overridesMap)) {
      overridesNormalized[slugKey(k)] = v;
    }

    return JQLS_DEFAULT.map((batch) => {
      // Candidatos de chave: escopoId canônico, escopo normalizado, label normalizado
      const candidates = [
        batch.escopoId,
        slugKey(batch.escopo),
        slugKey(batch.label),
      ];
      let jqlFromFirestore = null;
      for (const candidate of candidates) {
        if (overridesMap[candidate]) { jqlFromFirestore = overridesMap[candidate]; break; }
        if (overridesNormalized[candidate]) { jqlFromFirestore = overridesNormalized[candidate]; break; }
      }
      if (jqlFromFirestore) {
        console.log(`[jiraGlobalSync] Override encontrado para ${batch.escopoId}`);
        return { ...batch, jql: jqlFromFirestore };
      }
      return batch;
    });
  } catch (e) {
    console.warn(`[jiraGlobalSync] Falha ao carregar operacao_config/jql_overrides:`, e.message);
    return JQLS_DEFAULT;
  }
}

/**
 * Salva (upsert) a JQL de um escopo específico em operacao_config/jql_overrides.
 * Chamado pela UI quando o usuário edita um JQL em OperacaoConfig.jsx
 */
async function saveJqlConfig({ escopoId, jql }) {
  const db = getDb();
  const ref = db.doc('operacao_config/jql_overrides');
  await ref.set({
    [escopoId]: jql.trim()
  }, { merge: true });
  console.log(`[jiraGlobalSync] JQL override salvo para ${escopoId}`);
}

/**
 * Lista todos os overrides de JQL salvos em operacao_config/jql_overrides.
 */
async function listJqlConfigs() {
  const db = getDb();
  const snap = await db.doc('operacao_config/jql_overrides').get();
  if (!snap.exists) {
    return [];
  }
  const data = snap.data() || {};
  return Object.entries(data)
    .filter(([_, value]) => typeof value === 'string')
    .map(([escopoId, jql]) => ({ escopoId, jql }));
}

async function previewCarga() {
  const batches = await loadJqlBatchesWithOverrides();

  // Valida e filtra batches com JQL vazios
  const validBatches = batches.filter((b) => {
    if (!b.jql || typeof b.jql !== 'string' || !b.jql.trim()) {
      console.warn(`[previewCarga] Batch ${b.label} (${b.escopoId}) tem JQL vazio/inválido, pulando...`);
      return false;
    }
    return true;
  });

  const fieldIds = await resolveTicketFieldIds();
  
  // Busca todos os batches em paralelo para eficiência
  // Usa countAllIssues para paginar e contar o total real (API cursor-based não retorna total)
  const batchResults = await Promise.all(
    validBatches.map(async (batch) => {
      try {
        const total = await countAllIssues(batch.jql);
        return {
          label: batch.label,
          escopo: batch.escopo,
          escopoId: batch.escopoId,
          jql: batch.jql,
          total,
          approximate: false,
        };
      } catch (e) {
        console.warn(`[previewCarga] Erro ao buscar batch ${batch.label}:`, e.message);
        return {
          label: batch.label,
          escopo: batch.escopo,
          escopoId: batch.escopoId,
          jql: batch.jql,
          total: 0,
          approximate: false,
          error: e.message,
        };
      }
    })
  );

  const totalRaw = batchResults.reduce((sum, b) => sum + b.total, 0);
  const uniqueTotal = totalRaw; // soma dos escopos individuais (sem JQL combinado)

  // Amostra de changelog: busca 10 tickets do primeiro lote para validar coleta de change status
  let changelogSample = { sampleSize: 0, statusChangesFound: 0, avgPerTicket: 0 };
  try {
    const fieldIds = await resolveTicketFieldIds();
    const firstBatch = validBatches[0];
    if (firstBatch && firstBatch.jql && firstBatch.jql.trim()) {
      const samplePage = await searchIssuesPageGet(firstBatch.jql, { fieldIds, maxResults: 10 });
      const sampleIssues = samplePage.issues || [];
      const sampleChanges = sampleIssues.reduce((acc, issue) => acc + extractStatusHistory(issue).length, 0);
      changelogSample = {
        sampleSize: sampleIssues.length,
        statusChangesFound: sampleChanges,
        avgPerTicket: sampleIssues.length > 0 ? Math.round(sampleChanges / sampleIssues.length * 10) / 10 : 0,
      };
    }
  } catch (e) {
    changelogSample = { sampleSize: 0, statusChangesFound: 0, avgPerTicket: 0, error: e.message };
  }

  return {
    total: uniqueTotal,
    totalRaw,
    approximate: true,
    batches: batchResults,
    changelogSample,
    mitigation: {
      estimatedDocs: uniqueTotal,
      firestoreLimitDocs: 1000000,
      recommendedDocSizeKb: "1-3",
      syncStrategy: "GET_with_changelog_expand",
      dashboardReads: "operacao_stats/summary (1 doc)",
      countNote: "total é soma dos escopos individuais; pode haver duplicatas entre escopos",
    },
  };
}

async function getJqlConfig() {
  const batches = await loadJqlBatchesWithOverrides();
  return {
    batches: batches.map((b) => ({
      label: b.label,
      escopo: b.escopo,
      escopoId: b.escopoId,
      jql: b.jql,
    })),
    escopos: ESCOPO_SEED,
  };
}

async function createSyncRun({ startedBy, totalEstimated, escopoIds }) {
  const allBatches = await loadJqlBatchesWithOverrides();
  const batches =
    Array.isArray(escopoIds) && escopoIds.length > 0
      ? allBatches.filter(
          (b) => escopoIds.includes(b.escopoId) || escopoIds.includes(b.escopo)
        )
      : allBatches;
  await seedEscopos();

  const db = getDb();
  const runRef = db.collection(SYNC_RUNS).doc();
  const now = FieldValue.serverTimestamp();

  await db.doc(OPERACAO_STATS_DOC).set(
    {
      syncInProgress: true,
      lastRunStartedAt: now,
    },
    { merge: true }
  );

  await runRef.set({
    status: "running",
    phase: "sync_batches",
    startedBy: startedBy || null,
    startedAt: now,
    updatedAt: now,
    batchIndex: 0,
    totalBatches: batches.length,
    currentBatch: batches[0]?.label || null,
    currentEscopo: batches[0]?.escopo || null,
    pageToken: null,
    ticketsFetched: 0,
    ticketsUpserted: 0,
    totalEstimated: totalEstimated || 0,
    batches: batches.map((b) => ({
      label: b.label,
      escopo: b.escopo,
      escopoId: b.escopoId,
      jql: b.jql,
      fetched: 0,
      upserted: 0,
      done: false,
    })),
    percent: 0,
    message: "Carga iniciada.",
  });

  return { runId: runRef.id };
}

/**
 * Extrai o histórico de transições de status a partir do changelog do issue.
 * Retorna array ordenado cronologicamente:
 * [{ date, fromStatus, toStatus, authorName, authorEmail, authorAccountId }]
 */
function extractStatusHistory(issue) {
  const histories = issue.changelog?.histories || [];
  const result = [];
  for (const history of histories) {
    for (const item of history.items || []) {
      if (item.field === "status") {
        result.push({
          date: history.created || null,
          fromStatus: item.fromString || null,
          toStatus: item.toString || null,
          authorName: history.author?.displayName || null,
          authorEmail: history.author?.emailAddress || null,
          authorAccountId: history.author?.accountId || null,
        });
      }
    }
  }
  result.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  // Mantém apenas as MAX_STATUS_HISTORY entradas mais recentes se houver muitas
  if (result.length > MAX_STATUS_HISTORY) {
    return result.slice(result.length - MAX_STATUS_HISTORY);
  }
  return result;
}

/**
 * Busca uma página de issues via POST /rest/api/3/search/jql (cursor-based pagination).
 * Inclui expand=["changelog"] para coletar o histórico de transições de status
 * (usado por extractStatusHistory). Sem esse expand, statusHistory seria sempre [].
 */
async function searchIssuesPageGet(jql, { nextPageToken, fieldIds, maxResults = ISSUES_PER_STEP }) {
  const body = {
    jql,
    maxResults,
    fields: buildJiraFieldList(fieldIds),
    expand: ["changelog"],
  };
  if (nextPageToken) body.nextPageToken = nextPageToken;
  return jiraFetch("/rest/api/3/search/jql", {
    method: "POST",
    body,
  });
}

/** Versão sem changelog — usada na prévia de contagem (mais rápida) */
async function searchIssuesPage(jql, { pageToken, fieldIds, maxResults = ISSUES_PER_STEP }) {
  const body = {
    jql,
    maxResults,
    fields: buildJiraFieldList(fieldIds),
  };
  if (pageToken) body.nextPageToken = pageToken;

  return jiraFetch("/rest/api/3/search/jql", {
    method: "POST",
    body,
  });
}

async function searchOperacaoIssues({
  jql,
  nextPageToken,
  escopo,
  syncBatch,
  maxResults = ISSUES_PER_STEP,
}) {
  const fieldIds = await resolveTicketFieldIds();
  const { baseUrl } = getJiraCredentials();
  const page = await searchIssuesPage(jql, {
    pageToken: nextPageToken || undefined,
    fieldIds,
    maxResults,
  });
  const issues = (page.issues || []).map((issue) =>
    parseJiraIssueForGlobal(issue, {
      escopo,
      syncBatch: syncBatch || escopo,
      fieldIds,
      baseUrl,
    })
  );
  return {
    issues,
    nextPageToken: page.nextPageToken || null,
  };
}

// Campos gerenciados internamente pelo SGT — NUNCA devem ser sobrescritos pelo sync do Jira.
// São preenchidos manualmente pela equipe via updateTicketRadarFields().
// NOTA: prioridadeInterna recebe o valor da prioridade Jira APENAS na primeira carga (quando o
// documento ainda não existe). Após isso é protegido aqui para preservar ajustes internos.
const SGT_MANAGED_FIELDS = [
  "responsavelAtual",
  "dataPrevisao",
  "observacaoAdicional",
  // "estimativaMacro",  // vem do Jira (customfield_10266) — não proteger
  "impedimento",
  "impedido",
  "radarFieldsUpdatedAt",
  "prioridadeInterna",
  // "estimativaTotal",  // vem do Jira (customfield_10437) — não proteger
  "estimativaInterna",
  "squadPrincipal",
  "squad",
  // "sistemasImpactados" → AUSENTE: deve ser sempre atualizado pelo sync do Jira
  "percentualConclusao",
  "responsavelDesenvolvimento",
  "responsavelTesteInterno",
  "dataFimDesenvolvimento",
  "dataFimTesteInterno",
  "dataFimTesteQa",
  "dataFimHomologacao",
  "dataConclusao",
  "observacao",
  "cicloId",
  "ticketsVinculados",
  "termoFaturamento",
  "termoFaturamentoUpdatedAt",
];

/**
 * Escreve (upsert) tickets na collection tickets_global respeitando campos protegidos.
 *
 * Regras:
 * - Campos em SGT_MANAGED_FIELDS nunca são sobrescritos pelo sync do Jira.
 * - Exceção: na PRIMEIRA carga de um ticket (documento novo), prioridadeInterna
 *   é inicializado com o valor da prioridade do Jira (priority). Após isso fica
 *   protegido e só pode ser alterado manualmente via UI.
 * - statusHistory é sempre atualizado a partir do changelog do Jira
 *   (requer expand=["changelog"] na busca, garantido em searchIssuesPageGet).
 *
 * Implementação: faz getAll dos refs antes de escrever para detectar docs novos
 * sem custo extra de transactions. Chunks de até CHUNK_SIZE para respeitar
 * o limite de 500 refs por chamada getAll do Firestore.
 */
async function writeTicketsGlobal(tickets) {
  if (!tickets.length) return;
  const db = getDb();

  // Limite conservador abaixo dos 500 do getAll e do MAX_WRITE_BATCH
  const CHUNK_SIZE = 200;

  for (let start = 0; start < tickets.length; start += CHUNK_SIZE) {
    const chunk = tickets.slice(start, start + CHUNK_SIZE);
    const refs = chunk.map((t) => db.collection(TICKETS_GLOBAL).doc(t.issueKey));

    // Uma leitura em batch para detectar quais docs são novos (não existem ainda)
    const snaps = await db.getAll(...refs);
    const existingKeys = new Set(snaps.filter((s) => s.exists).map((s) => s.id));

    let batch = db.batch();
    let ops = 0;

    for (const ticket of chunk) {
      const ref = db.collection(TICKETS_GLOBAL).doc(ticket.issueKey);
      const isNew = !existingKeys.has(ticket.issueKey);

      // Remove campos SGT do payload para não sobrescrever dados gerenciados internamente
      const payload = { ...ticket, syncedAt: FieldValue.serverTimestamp() };
      for (const field of SGT_MANAGED_FIELDS) {
        delete payload[field];
      }
      // Remove campos com valor null/undefined para preservar valores existentes no Firestore
      // quando o Jira não retorna/resolve o campo (ex: naturezaIniciativa não mapeado).
      // EXCEÇÃO: campos de status nunca são removidos — devem sempre refletir o valor atual do Jira.
      const ALWAYS_WRITE_FIELDS = new Set(['status', 'statusCategory', 'statusCategoryKey', 'resolution', 'resolvedAt', 'updatedAt']);
      for (const key of Object.keys(payload)) {
        if (key !== 'syncedAt' && !ALWAYS_WRITE_FIELDS.has(key) && (payload[key] === null || payload[key] === undefined)) {
          delete payload[key];
        }
      }

      // Exceção: na PRIMEIRA carga (doc novo), inicializa prioridadeInterna com a
      // prioridade do Jira para que o campo tenha valor ao aparecer na UI.
      // Após isso fica protegido pelo SGT_MANAGED_FIELDS e só muda via UI.
      if (isNew && ticket.priority) {
        payload.prioridadeInterna = ticket.priority;
      }

      // ── Enriquecimento de statusHistory com transição detectada pelo SGT ──────
      // Quando o status no Firestore (SGT) difere do novo status do Jira, registra
      // a transição em statusHistory ANTES de o campo ser sobrescrito.
      // Isso garante rastreabilidade mesmo quando o changelog do Jira não capturou
      // a mudança (ex: ticket estava sem re-carga desde a última transição).
      if (!isNew) {
        const existingSnapForTicket = snaps.find(s => s.id === ticket.issueKey);
        const existingStatusInSGT = existingSnapForTicket?.exists
          ? (existingSnapForTicket.data()?.status ?? null)
          : null;
        const newStatusFromJira = ticket.status ?? null;
        // Log sempre que houver atualização de status para diagnóstico
        if (existingStatusInSGT !== newStatusFromJira) {
          console.log(`[writeTicketsGlobal v1.0.1] STATUS UPDATE ${ticket.issueKey}: "${existingStatusInSGT}" → "${newStatusFromJira}"`);
        }
        if (existingStatusInSGT && newStatusFromJira && existingStatusInSGT !== newStatusFromJira) {
          const jiraHistory = Array.isArray(payload.statusHistory) ? payload.statusHistory : [];
          // Só adiciona se a transição ainda não está registrada no changelog do Jira
          const alreadyInHistory = jiraHistory.some(
            h => h.fromStatus === existingStatusInSGT && h.toStatus === newStatusFromJira
          );
          if (!alreadyInHistory) {
            const enriched = [
              ...jiraHistory,
              {
                date: new Date().toISOString(),
                fromStatus: existingStatusInSGT,
                toStatus: newStatusFromJira,
                source: 'sgt_sync',
              }
            ];
            // Respeita o limite máximo de entradas
            payload.statusHistory = enriched.length > MAX_STATUS_HISTORY
              ? enriched.slice(enriched.length - MAX_STATUS_HISTORY)
              : enriched;
            console.log(`[writeTicketsGlobal v1.0.1] statusHistory enriquecido para ${ticket.issueKey}: ${jiraHistory.length} → ${payload.statusHistory.length} entradas`);
          }
        }
      }

      batch.set(ref, payload, { merge: true });
      ops += 1;
      if (ops >= MAX_WRITE_BATCH) {
        await batch.commit();
        batch = db.batch();
        ops = 0;
      }
    }

    if (ops > 0) await batch.commit();

    // ── statusChangeLog: record status changes on sync ────────────────
    // For each ticket whose status changed vs the existing doc, write a log entry.
    // Uses a separate batch to avoid exceeding MAX_WRITE_BATCH on the main batch.
    const STATUS_LOG_FIELDS = [
      { field: 'status', label: 'Status' },
    ];
    let logBatch = db.batch();
    let logOps = 0;
    for (const ticket of chunk) {
      const existingSnap = snaps.find(s => s.id === ticket.issueKey);
      const isNewTicket = !existingSnap || !existingSnap.exists;
      const existingData = isNewTicket ? {} : (existingSnap.data() || {});
      for (const { field, label } of STATUS_LOG_FIELDS) {
        const oldVal = existingData[field] ?? null;
        const newVal = ticket[field] ?? null;
        // Log if: new ticket with a status, OR existing ticket whose status changed
        if (isNewTicket ? (newVal != null) : (oldVal !== newVal)) {
          const logRef = db.collection(TICKETS_GLOBAL).doc(ticket.issueKey).collection('statusChangeLog').doc();
          logBatch.set(logRef, {
            issueKey: ticket.issueKey,
            field,
            fieldLabel: label,
            oldValue: oldVal,
            newValue: newVal,
            changedAt: FieldValue.serverTimestamp(),
            changedBy: 'sync',
            source: 'sync',
          });
          logOps += 1;
          if (logOps >= MAX_WRITE_BATCH) {
            await logBatch.commit();
            logBatch = db.batch();
            logOps = 0;
          }
        }
      }
    }
    if (logOps > 0) await logBatch.commit();
  }
}

function computePercent(run) {
  if (!run.totalEstimated) {
    const doneBatches = (run.batches || []).filter((b) => b.done).length;
    return Math.min(99, Math.round((doneBatches / (run.totalBatches || 1)) * 100));
  }
  const fetched = run.ticketsFetched || 0;
  return Math.min(99, Math.round((fetched / run.totalEstimated) * 100));
}

async function processSyncStep(runId) {
  const db = getDb();
  const runRef = db.collection(SYNC_RUNS).doc(runId);
  const runSnap = await runRef.get();
  if (!runSnap.exists) {
    throw new Error("Execução de sync não encontrada.");
  }

  const run = runSnap.data();
  if (run.status === "success") {
    return { done: true, run: serializeRun(runSnap.id, run) };
  }
  if (run.status === "error") {
    return { done: true, run: serializeRun(runSnap.id, run) };
  }

  const batches = run.batches || [];
  let batchIndex = run.batchIndex || 0;
  if (batchIndex >= batches.length) {
    await finalizeSyncRun(runRef, run);
    const finalSnap = await runRef.get();
    return { done: true, run: serializeRun(runSnap.id, finalSnap.data()) };
  }

  const fieldIds = await resolveTicketFieldIds();
  const { baseUrl } = getJiraCredentials();
  const currentBatch = batches[batchIndex];

  // Usa POST /rest/api/3/search/jql com paginação por cursor
  const currentPageToken = run.pageToken || null;
  const page = await searchIssuesPageGet(currentBatch.jql, {
    nextPageToken: currentPageToken,
    fieldIds,
  });

  const issues = page.issues || [];
  const parsed = issues.map((issue) =>
    parseJiraIssueForGlobal(issue, {
      escopo: currentBatch.escopo,
      syncBatch: currentBatch.label,
      fieldIds,
      baseUrl,
    })
  );

  await writeTicketsGlobal(parsed);
  await upsertGruposFromTickets(parsed);
  await incrementStatsCounters(parsed);

  const ticketsFetched = (run.ticketsFetched || 0) + issues.length;
  const ticketsUpserted = (run.ticketsUpserted || 0) + parsed.length;
  currentBatch.fetched = (currentBatch.fetched || 0) + issues.length;
  currentBatch.upserted = (currentBatch.upserted || 0) + parsed.length;

  // Contagem acumulada de change status
  const statusChangesInBatch = parsed.reduce((acc, t) => acc + (t.statusHistory?.length || 0), 0);
  const totalStatusChanges = (run.totalStatusChanges || 0) + statusChangesInBatch;

  // Paginação cursor-based: nextPageToken presente = há mais páginas
  const hasMorePages = !!page.nextPageToken;
  let nextBatchIndex = batchIndex;
  let message = `Processando ${currentBatch.label}: ${currentBatch.upserted} tickets (${totalStatusChanges} change status).`;

  if (!hasMorePages) {
    currentBatch.done = true;
    nextBatchIndex += 1;
    if (nextBatchIndex < batches.length) {
      message = `Lote ${currentBatch.label} concluído. Iniciando ${batches[nextBatchIndex].label}...`;
    } else {
      message = "Finalizando agregados...";
    }
  }

  const nextBatch = batches[nextBatchIndex];
  const partialRun = {
    ...run,
    batchIndex: nextBatchIndex,
    pageToken: hasMorePages ? page.nextPageToken : null,
    totalStatusChanges,
    ticketsFetched,
    ticketsUpserted,
    currentBatch: nextBatch ? nextBatch.label : null,
    currentEscopo: nextBatch ? nextBatch.escopo : null,
    batches,
    message,
    percent: computePercent({
      ...run,
      ticketsFetched,
      batches: batches.map((b, i) =>
        i < nextBatchIndex ? { ...b, done: true } : b
      ),
    }),
    updatedAt: FieldValue.serverTimestamp(),
  };

  if (nextBatchIndex >= batches.length) {
    await runRef.update({
      ...partialRun,
      status: "finalizing",
      message: `Finalizando agregados... ${totalStatusChanges} change status coletados.`,
    });
    await finalizeSyncRun(runRef, partialRun);
    const finalSnap = await runRef.get();
    return { done: true, run: serializeRun(runSnap.id, finalSnap.data()) };
  }

  await runRef.update(partialRun);
  const updatedSnap = await runRef.get();
  return { done: false, run: serializeRun(runSnap.id, updatedSnap.data()) };
}

/**
 * Seed de prioridadeInterna: para tickets que nunca tiveram prioridadeInterna definida
 * (campo ausente ou null), popula com o valor de `priority` (prioridade do Jira).
 * Isso acontece quando um ticket é importado pela primeira vez após a proteção ser ativada.
 * Retorna o número de tickets atualizados.
 */
async function seedPrioridadeInternaAusente() {
  const db = getDb();
  let seeded = 0;
  let lastDoc = null;
  const PAGE_SIZE = 200;

  // Itera em páginas para não estourar memória em bases grandes
  // eslint-disable-next-line no-constant-condition
  while (true) {
    let query = db
      .collection(TICKETS_GLOBAL)
      .where("prioridadeInterna", "==", null)
      .limit(PAGE_SIZE);
    if (lastDoc) query = query.startAfter(lastDoc);

    const snap = await query.get();
    if (snap.empty) break;

    let batch = db.batch();
    let ops = 0;
    for (const doc of snap.docs) {
      const priority = doc.data().priority;
      if (!priority) continue; // sem prioridade no Jira — não há o que semear
      batch.update(doc.ref, { prioridadeInterna: priority });
      ops += 1;
      seeded += 1;
      if (ops >= MAX_WRITE_BATCH) {
        await batch.commit();
        batch = db.batch();
        ops = 0;
      }
    }
    if (ops > 0) await batch.commit();

    lastDoc = snap.docs[snap.docs.length - 1];
    if (snap.size < PAGE_SIZE) break; // última página
  }

  return seeded;
}

async function finalizeSyncRun(runRef, run) {
  await finalizeOperacaoStats(runRef, run);

  // Seed: popula prioridadeInterna para tickets novos que ainda não têm o campo
  await runRef.update({
    phase: "seeding_prioridade",
    message: "Verificando prioridadeInterna em tickets novos...",
    updatedAt: FieldValue.serverTimestamp(),
  });
  let seeded = 0;
  try {
    seeded = await seedPrioridadeInternaAusente();
  } catch (e) {
    console.warn("[finalizeSyncRun] seedPrioridadeInternaAusente falhou (não crítico):", e.message);
  }

  const seedMsg = seeded > 0 ? ` | ${seeded} tickets com prioridadeInterna inicializada.` : "";
  await runRef.update({
    status: "success",
    phase: "done",
    percent: 100,
    seededPrioridadeInterna: seeded,
    finishedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    message: `Carga concluída: ${run.ticketsUpserted || 0} tickets sincronizados.${seedMsg}`,
  });
}

function serializeRun(id, run) {
  return {
    runId: id,
    status: run.status,
    phase: run.phase,
    percent: run.percent || 0,
    message: run.message || "",
    batchIndex: run.batchIndex || 0,
    totalBatches: run.totalBatches || 0,
    currentBatch: run.currentBatch || null,
    currentEscopo: run.currentEscopo || null,
    ticketsFetched: run.ticketsFetched || 0,
    ticketsUpserted: run.ticketsUpserted || 0,
    totalStatusChanges: run.totalStatusChanges || 0,
    totalEstimated: run.totalEstimated || 0,
    batches: run.batches || [],
    startedAt: run.startedAt || null,
    updatedAt: run.updatedAt || null,
    finishedAt: run.finishedAt || null,
    error: run.error || null,
  };
}

async function getSyncStatus(runId) {
  const db = getDb();
  const snap = await db.collection(SYNC_RUNS).doc(runId).get();
  if (!snap.exists) {
    throw new Error("Execução de sync não encontrada.");
  }
  return serializeRun(snap.id, snap.data());
}

async function getOperacaoStats() {
  const db = getDb();
  const [statsSnap, escopoSnap, gruposSnap] = await Promise.all([
    db.doc(OPERACAO_STATS_DOC).get(),
    db.collection(ESCOPO_COLLECTION).orderBy("ordem").get(),
    db.collection(GRUPO_ATENDIMENTO).limit(500).get(),
  ]);

  return {
    stats: statsSnap.exists ? statsSnap.data() : null,
    escopos: escopoSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    gruposCount: gruposSnap.size,
    collections: {
      ticketsGlobal: TICKETS_GLOBAL,
      syncRuns: SYNC_RUNS,
      statsDoc: OPERACAO_STATS_DOC,
    },
  };
}

/**
 * Atualiza APENAS status e grupos de uma lista de issueKeys existentes no SGT.
 * Usa JQL `issueKey in (...)` para buscar no Jira sem restrição de fila/grupo.
 * Faz um patch cirúrgico no Firestore — não sobrescreve outros campos.
 *
 * @param {{ issueKeys: string[] }} params  Array de issueKeys (máx 100)
 * @returns {{ refreshed: number, changes: Array<{issueKey, oldStatus, newStatus, oldGrupo, newGrupo}> }}
 */
async function refreshTicketsByKeys({ issueKeys }) {
  if (!issueKeys || issueKeys.length === 0) return { refreshed: 0, changes: [] };

  const fieldIds = await resolveTicketFieldIds();
  const db = getDb();

  // JQL: busca pelos keys específicos (sem filtro de grupo)
  const jql = `issueKey in (${issueKeys.map(k => `"${k}"`).join(', ')}) ORDER BY key ASC`;

  // Busca no Jira apenas campos necessários (sem changelog — mais rápido)
  const grupoSolucionadorId = fieldIds.grupo_solucionador || null;
  const grupoSuporteId = fieldIds.grupo_suporte || null;
  const fields = ['status', 'issuetype'];
  if (grupoSolucionadorId) fields.push(grupoSolucionadorId);
  if (grupoSuporteId) fields.push(grupoSuporteId);

  const body = { jql, maxResults: issueKeys.length, fields };
  const data = await jiraFetch('/rest/api/3/search/jql', { method: 'POST', body });
  const rawIssues = data.issues || [];

  if (!rawIssues.length) return { refreshed: 0, changes: [] };

  // Lê docs existentes para registrar as mudanças
  const refs = issueKeys.map(k => db.collection(TICKETS_GLOBAL).doc(k));
  const snaps = await db.getAll(...refs);
  const existingMap = {};
  for (const snap of snaps) {
    if (snap.exists) existingMap[snap.id] = snap.data();
  }

  const changes = [];
  let batch = db.batch();
  let ops = 0;

  for (const issue of rawIssues) {
    const statusObj = issue.fields?.status || {};
    const statusCategory = statusObj.statusCategory || {};
    const newStatus = statusObj.name || null;
    const newStatusCategory = statusCategory.name || null;
    const newStatusCategoryKey = statusCategory.key || null;

    const newGrupoSolucionador = grupoSolucionadorId
      ? extractFieldValue(issue.fields?.[grupoSolucionadorId]) : null;
    const newGrupoSuporte = grupoSuporteId
      ? extractFieldValue(issue.fields?.[grupoSuporteId]) : null;

    const existingDoc = existingMap[issue.key];
    const oldStatus = existingDoc?.status ?? null;
    const oldGrupoSolucionador = existingDoc?.grupoSolucionador ?? null;
    const oldGrupoSuporte = existingDoc?.grupoSuporte ?? null;

    const patch = {
      status: newStatus,
      statusCategory: newStatusCategory,
      statusCategoryKey: newStatusCategoryKey,
      statusRefreshedAt: FieldValue.serverTimestamp(),
    };
    // Só atualiza grupos se o Jira retornou um valor não-nulo
    if (newGrupoSolucionador !== null) patch.grupoSolucionador = newGrupoSolucionador;
    if (newGrupoSuporte !== null) patch.grupoSuporte = newGrupoSuporte;

    // Registra mudança se houve alteração de status ou grupo
    const statusChanged = oldStatus !== newStatus;
    const grupoChanged =
      (newGrupoSolucionador !== null && oldGrupoSolucionador !== newGrupoSolucionador) ||
      (newGrupoSuporte !== null && oldGrupoSuporte !== newGrupoSuporte);

    if (statusChanged || grupoChanged) {
      changes.push({
        issueKey: issue.key,
        oldStatus,
        newStatus,
        oldGrupoSolucionador,
        newGrupoSolucionador,
        oldGrupoSuporte,
        newGrupoSuporte,
      });
      console.log(`[refreshTicketsByKeys] ${issue.key}: status="${oldStatus}"→"${newStatus}" grupoSol="${oldGrupoSolucionador}"→"${newGrupoSolucionador}"`);
    }

    const ref = db.collection(TICKETS_GLOBAL).doc(issue.key);
    batch.update(ref, patch);
    ops += 1;
    if (ops >= MAX_WRITE_BATCH) {
      await batch.commit();
      batch = db.batch();
      ops = 0;
    }
  }
  if (ops > 0) await batch.commit();

  // Atualiza grupos no grupo_atendimento
  const grupoNames = new Set();
  for (const c of changes) {
    if (c.newGrupoSolucionador) grupoNames.add(c.newGrupoSolucionador);
    if (c.newGrupoSuporte) grupoNames.add(c.newGrupoSuporte);
  }
  if (grupoNames.size > 0) {
    const gBatch = db.batch();
    for (const nome of grupoNames) {
      const ref = db.collection(GRUPO_ATENDIMENTO).doc(slugify(nome));
      gBatch.set(ref, { nome, origem: 'jira_refresh', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }
    await gBatch.commit();
  }

  return { refreshed: rawIssues.length, changes };
}

/**
 * Lê todos os issueKeys de tickets_global em páginas (Admin SDK — sem ler campos).
 * Retorna: { issueKeys: string[], lastDocId: string|null, hasMore: boolean }
 */
/**
 * Lê issueKeys de tickets_global em páginas.
 * - escopo (string): filtra por escopo específico (igualdade)
 * - onlyOpen (bool): filtra statusCategoryKey in ['new','indeterminate']
 * - sem filtro: varre todos
 */
async function listTicketKeys({ lastDocId, limit = 50, onlyOpen = false, escopo = null }) {
  const db = getDb();
  let q;

  if (escopo) {
    q = db.collection(TICKETS_GLOBAL)
      .where('escopo', '==', escopo)
      .limit(limit);
  } else {
    // onlyOpen flag foi removido: sempre varre todos os tickets sem filtrar por statusCategory
    // (o filtro por statusCategoryKey excluía tickets sem o campo populado — comportamento indesejado)
    q = db.collection(TICKETS_GLOBAL)
      .orderBy(admin.firestore.FieldPath.documentId())
      .limit(limit);
  }

  if (lastDocId) {
    const lastRef = db.collection(TICKETS_GLOBAL).doc(lastDocId);
    const lastSnap = await lastRef.get();
    if (lastSnap.exists) q = q.startAfter(lastSnap);
  }

  const snap = await q.get();
  const issueKeys = snap.docs.map(d => d.id);
  const lastId = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1].id : null;
  return { issueKeys, lastDocId: lastId, hasMore: snap.docs.length === limit };
}

module.exports = {
  previewCarga,
  getJqlConfig,
  createSyncRun,
  processSyncStep,
  getSyncStatus,
  getOperacaoStats,
  seedEscopos,
  getApproxCount,
  searchOperacaoIssues,
  saveJqlConfig,
  listJqlConfigs,
  refreshTicketsByKeys,
  listTicketKeys,
};
