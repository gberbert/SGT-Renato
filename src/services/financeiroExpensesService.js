import { db, auth } from "../firebase";
import { doc, getDoc, setDoc, onSnapshot, serverTimestamp, addDoc, collection, query, orderBy, limit, getDocs } from "firebase/firestore";

const CHANGELOG_COL = "financeiro_changelog";

/** Registra uma entrada de log de mudança no Financeiro */
async function logFinanceiroChange({ tab, action, projectCode, periodo, details }) {
  try {
    const user = auth?.currentUser;
    await addDoc(collection(db, CHANGELOG_COL), {
      tab,
      action,
      projectCode: projectCode || null,
      periodo: periodo || null,
      details: details || null,
      changedBy: user?.displayName || user?.email || "Usuário",
      changedByEmail: user?.email || null,
      changedAt: serverTimestamp(),
    });
  } catch {
    // log silencioso — não bloqueia o save principal
  }
}

/** Assina os logs de mudança recentes do Financeiro */
export function subscribeToFinanceiroChangelog({ maxEntries = 100, tabFilter = null } = {}, callback) {
  const q = query(
    collection(db, CHANGELOG_COL),
    orderBy("changedAt", "desc"),
    limit(maxEntries)
  );
  return onSnapshot(q, (snap) => {
    let entries = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (tabFilter) entries = entries.filter((e) => e.tab === tabFilter);
    callback(entries);
  }, () => callback([]));
}

export const DEFAULT_CATEGORIES = [
  {
    name: "Internal Charges Cost",
    key: "icc",
    color: "indigo",
    fields: [
      { key: "icc_1", defaultLabel: "Internal Imputations (puestos, licencias)" },
      { key: "icc_2", defaultLabel: "TGS + Adquira" },
      { key: "icc_3", defaultLabel: "Desvio de Delivery" },
      { key: "icc_4", defaultLabel: "Horas Adicionais" },
      { key: "icc_5", defaultLabel: "Encargos de Horas Adicionais" },
      { key: "icc_6", defaultLabel: "Penalidade" },
    ],
  },
  {
    name: "Purchases and Others Cost",
    key: "poc",
    color: "orange",
    fields: [
      { key: "poc_1", defaultLabel: "Goods and Services" },
      { key: "poc_2", defaultLabel: "Other Expenses" },
      { key: "poc_3", defaultLabel: "Cost 3" },
      { key: "poc_4", defaultLabel: "Cost 4" },
      { key: "poc_5", defaultLabel: "Cost 5" },
      { key: "poc_6", defaultLabel: "Cost 6" },
    ],
  },
  {
    name: "Travel Expenses Cost",
    key: "tec",
    color: "teal",
    fields: [
      { key: "tec_1", defaultLabel: "Client lunch" },
      { key: "tec_2", defaultLabel: "Mileage" },
      { key: "tec_3", defaultLabel: "Taxi" },
      { key: "tec_4", defaultLabel: "Cost 4" },
      { key: "tec_5", defaultLabel: "Cost 5" },
      { key: "tec_6", defaultLabel: "Cost 6" },
      { key: "tec_7", defaultLabel: "Cost 7" },
      { key: "tec_8", defaultLabel: "Cost 8" },
    ],
  },
];

/** Encode project code as a valid Firestore doc ID (replace / and spaces) */
function encodeId(projectCode) {
  return projectCode.replace(/\//g, "_").replace(/\s+/g, "-");
}

/** Load expenses for a project code (one-time) */
export async function loadExpenses(projectCode) {
  if (!projectCode) return null;
  try {
    const ref = doc(db, "financeiro_expenses", encodeId(projectCode));
    const snap = await getDoc(ref);
    return snap.exists() ? snap.data() : null;
  } catch { return null; }
}

/** Subscribe to expenses for a project code */
export function subscribeToExpenses(projectCode, callback) {
  if (!projectCode) return () => {};
  const ref = doc(db, "financeiro_expenses", encodeId(projectCode));
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}

/** Save expenses for a project code */
export async function saveExpenses(projectCode, data, { periodo, details } = {}) {
  if (!projectCode) return;
  const ref = doc(db, "financeiro_expenses", encodeId(projectCode));
  await setDoc(ref, { ...data, projectCode, updatedAt: serverTimestamp() }, { merge: true });
  logFinanceiroChange({ tab: "EXPENSES", action: "save_expenses", projectCode, periodo, details: details || "Expenses atualizados (Estimativa)" });
}

/** Build empty expenses structure for a project code */
export function buildEmptyExpenses(projectCode, months) {
  const categories = {};
  for (const cat of DEFAULT_CATEGORIES) {
    categories[cat.name] = {};
    for (const f of cat.fields) {
      const values = {};
      for (const mo of months) values[mo.ps.slice(0, 7)] = 0;
      categories[cat.name][f.key] = { label: f.defaultLabel, values };
    }
  }
  return { projectCode, categories };
}

/* ─── REVENUE ─────────────────────────────────────── */
export const REVENUE_FIELDS = [
  { key: "rev_1", defaultLabel: "Fee mensal Corretivo" },
  { key: "rev_2", defaultLabel: "Novo Escopo ARC" },
  { key: "rev_3", defaultLabel: "Horas Evolutivos" },
  { key: "rev_4", defaultLabel: "Multa" },
  { key: "rev_5", defaultLabel: "Adicional 1" },
  { key: "rev_6", defaultLabel: "Adicional 2" },
  { key: "rev_8", defaultLabel: "Receita Adicional 3" },
  { key: "rev_9", defaultLabel: "Receita Adicional 4" },
  { key: "rev_10", defaultLabel: "Receita Adicional 5" },
  { key: "rev_7", defaultLabel: "Plano de Recuperação" },
];

export function buildEmptyRevenue(projectCode, months) {
  const fields = {};
  for (const f of REVENUE_FIELDS) {
    const values = {};
    for (const mo of months) values[mo.ps.slice(0, 7)] = 0;
    fields[f.key] = { label: f.defaultLabel, values };
  }
  return { projectCode, taxRate: 5.65, fields };
}

export function mergeRevenueWithDefaults(saved, projectCode, months) {
  const base = buildEmptyRevenue(projectCode, months);
  if (!saved?.fields) return base;
  if (saved.taxRate !== undefined) base.taxRate = saved.taxRate;
  for (const f of REVENUE_FIELDS) {
    const sf = saved.fields?.[f.key];
    if (sf) {
      base.fields[f.key].label = sf.label ?? f.defaultLabel;
      for (const mo of months) {
        const mk = mo.ps.slice(0, 7);
        base.fields[f.key].values[mk] = sf.values?.[mk] ?? 0;
      }
    }
  }
  // Preserve extra (user-added) custom rows
  if (Array.isArray(saved.extraFields)) base.extraFields = saved.extraFields;
  return base;
}

export function subscribeToRevenue(projectCode, callback) {
  if (!projectCode) return () => {};
  const ref = doc(db, "financeiro_receita", encodeId(projectCode));
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}

export async function saveRevenue(projectCode, data, { periodo, details } = {}) {
  if (!projectCode) return;
  const ref = doc(db, "financeiro_receita", encodeId(projectCode));
  await setDoc(ref, { ...data, projectCode, updatedAt: serverTimestamp() }, { merge: true });
  logFinanceiroChange({ tab: "RECEITA", action: "save_revenue", projectCode, periodo, details: details || "Receita atualizada (Estimativa)" });
}

/* ─── ESTABILIZAÇÃO — EXPENSES ────────────────────── */
export function subscribeToExpensesEstab(projectCode, callback) {
  if (!projectCode) return () => {};
  const ref = doc(db, "financeiro_expenses_estab", encodeId(projectCode));
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}
export async function loadExpensesEstab(projectCode) {
  if (!projectCode) return null;
  try {
    const ref = doc(db, "financeiro_expenses_estab", encodeId(projectCode));
    const snap = await getDoc(ref);
    return snap.exists() ? snap.data() : null;
  } catch { return null; }
}
export async function saveExpensesEstab(projectCode, data, { periodo, details } = {}) {
  if (!projectCode) return;
  const ref = doc(db, "financeiro_expenses_estab", encodeId(projectCode));
  await setDoc(ref, { ...data, projectCode, updatedAt: serverTimestamp() }, { merge: true });
  logFinanceiroChange({ tab: "EXPENSES", action: "save_expenses_estab", projectCode, periodo, details: details || "Expenses atualizados (Estabilização)" });
}

/* ─── ESTABILIZAÇÃO — RECEITA ──────────────────────── */
export function subscribeToRevenueEstab(projectCode, callback) {
  if (!projectCode) return () => {};
  const ref = doc(db, "financeiro_receita_estab", encodeId(projectCode));
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}
export async function loadRevenueEstab(projectCode) {
  if (!projectCode) return null;
  try {
    const ref = doc(db, "financeiro_receita_estab", encodeId(projectCode));
    const snap = await getDoc(ref);
    return snap.exists() ? snap.data() : null;
  } catch { return null; }
}
export async function saveRevenueEstab(projectCode, data, { periodo, details } = {}) {
  if (!projectCode) return;
  const ref = doc(db, "financeiro_receita_estab", encodeId(projectCode));
  await setDoc(ref, { ...data, projectCode, updatedAt: serverTimestamp() }, { merge: true });
  logFinanceiroChange({ tab: "RECEITA", action: "save_revenue_estab", projectCode, periodo, details: details || "Receita atualizada (Estabilização)" });
}

/* ─── ESTABILIZAÇÃO — HORA ─────────────────────────── */
// Key: periodoYM (start month of the 6-month view, e.g. "2026-11")
// Structure: { periodo, savedAt, savedBy, overrides: { [memberId]: { [YYYY-MM]: hours } } }
export function subscribeToHoraAdicionais(periodoYM, callback) {
  if (!periodoYM) return () => {};
  const ref = doc(db, "financeiro_hora_adicionais", periodoYM);
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}
export async function saveHoraAdicionais(periodoYM, mode, overrides, savedBy) {
  if (!periodoYM) return;
  const ref = doc(db, "financeiro_hora_adicionais", periodoYM);
  const field = mode === "estabilizacao" ? "overrides_estab" : "overrides_estima";
  const metaField = mode === "estabilizacao" ? "meta_estab" : "meta_estima";
  await setDoc(ref, { periodo: periodoYM, [field]: overrides, [metaField]: { savedAt: serverTimestamp(), savedBy } }, { merge: true });
  logFinanceiroChange({ tab: "HORA", action: "save_hora_adicionais", periodo: periodoYM, details: `HE/HN ${mode} salvos por ${savedBy}` });
}

export function subscribeToHoraComparativo(periodoYM, callback) {
  if (!periodoYM) return () => {};
  const ref = doc(db, "financeiro_hora_comparativo", periodoYM);
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}
export async function saveHoraComparativo(periodoYM, obs, savedBy) {
  if (!periodoYM) return;
  const ref = doc(db, "financeiro_hora_comparativo", periodoYM);
  await setDoc(ref, { periodo: periodoYM, obs, savedAt: serverTimestamp(), savedBy }, { merge: true });
  logFinanceiroChange({ tab: "HORA", action: "save_hora_comparativo", periodo: periodoYM, details: `Observações do comparativo salvas por ${savedBy}` });
}

export function subscribeToHoraEstab(periodoYM, callback) {
  if (!periodoYM) return () => {};
  const ref = doc(db, "financeiro_hora_estab", periodoYM);
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}
export async function saveHoraEstab(periodoYM, overrides, savedBy, csrOverrides = {}, projectCodeOverrides = {}) {
  if (!periodoYM) return;
  const ref = doc(db, "financeiro_hora_estab", periodoYM);
  await setDoc(ref, { periodo: periodoYM, overrides, csrOverrides, projectCodeOverrides, savedAt: serverTimestamp(), savedBy }, { merge: false });
  logFinanceiroChange({ tab: "HORA", action: "save_hora_estab", periodo: periodoYM, details: `Estabilização de horas salva por ${savedBy}` });
}

/* ─── ESTIMATIVA — SNAPSHOT ─────────────────────────
   Collection: financeiro_hora_estimativa_snapshot
   Doc ID: periodoYM (YYYY-MM) — latest snapshot for the 6-month window starting that month.
   Each save also appends a revision to the subcollection "revisions/{auto-id}".
────────────────────────────────────────────────────── */
export function subscribeToEstimativaSnapshot(periodoYM, callback) {
  if (!periodoYM) return () => {};
  const ref = doc(db, "financeiro_hora_estimativa_snapshot", periodoYM);
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}

export async function saveEstimativaSnapshot(periodoYM, snapshotData, savedBy) {
  if (!periodoYM) return;
  const payload = {
    ...snapshotData,
    startMonth: periodoYM,
    capturedAt: serverTimestamp(),
    capturedBy: savedBy,
  };
  // Overwrite the latest snapshot document
  const ref = doc(db, "financeiro_hora_estimativa_snapshot", periodoYM);
  await setDoc(ref, payload, { merge: false });
  // Append to revision history subcollection
  await addDoc(collection(db, "financeiro_hora_estimativa_snapshot", periodoYM, "revisions"), payload);
  logFinanceiroChange({ tab: "HORA", action: "save_estimativa_snapshot", periodo: periodoYM, details: `Snapshot de estimativa salvo por ${savedBy}` });
}

/** Load all revisions for a period in descending order (up to 20) */
export async function loadEstimativaSnapshotRevisions(periodoYM) {
  if (!periodoYM) return [];
  try {
    const q = query(
      collection(db, "financeiro_hora_estimativa_snapshot", periodoYM, "revisions"),
      orderBy("capturedAt", "desc"),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch { return []; }
}

/* ─── EXPENSES — SNAPSHOT ───────────────────────────
   Collection: financeiro_expenses_snapshot
   Doc ID: periodoYM — allData keyed by projectCode.
────────────────────────────────────────────────────── */
export function subscribeToExpensesSnapshot(periodoYM, callback) {
  if (!periodoYM) return () => {};
  const ref = doc(db, "financeiro_expenses_snapshot", periodoYM);
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}

export async function saveExpensesSnapshot(periodoYM, allData, savedBy) {
  if (!periodoYM) return;
  const ref = doc(db, "financeiro_expenses_snapshot", periodoYM);
  await setDoc(ref, { startMonth: periodoYM, allData, capturedAt: serverTimestamp(), capturedBy: savedBy }, { merge: false });
  logFinanceiroChange({ tab: "EXPENSES", action: "save_expenses_snapshot", periodo: periodoYM, details: `Snapshot de expenses salvo por ${savedBy}` });
}

/* ─── RECEITA — SNAPSHOT ────────────────────────────
   Collection: financeiro_receita_snapshot
   Doc ID: periodoYM — allData keyed by projectCode.
────────────────────────────────────────────────────── */
export function subscribeToReceitaSnapshot(periodoYM, callback) {
  if (!periodoYM) return () => {};
  const ref = doc(db, "financeiro_receita_snapshot", periodoYM);
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}

export async function saveReceitaSnapshot(periodoYM, allData, savedBy) {
  if (!periodoYM) return;
  const ref = doc(db, "financeiro_receita_snapshot", periodoYM);
  await setDoc(ref, { startMonth: periodoYM, allData, capturedAt: serverTimestamp(), capturedBy: savedBy }, { merge: false });
  logFinanceiroChange({ tab: "RECEITA", action: "save_receita_snapshot", periodo: periodoYM, details: `Snapshot de receita salvo por ${savedBy}` });
}

/* ─── RESUMO — SNAPSHOT ──────────────────────────────
   Collection: financeiro_resumo_snapshot
   Doc ID: periodoYM — aggregated totals per projectCode.
────────────────────────────────────────────────────── */
export function subscribeToResumoSnapshot(periodoYM, callback) {
  if (!periodoYM) return () => {};
  const ref = doc(db, "financeiro_resumo_snapshot", periodoYM);
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}

/* ─── ESTIMATIVA — CSR OVERRIDES ────────────────────
   Collection: financeiro_hora_estimativa_csr
   Doc ID: periodoYM — CSR overrides per member for the estimativa view.
────────────────────────────────────────────────────── */
export function subscribeToEstimaCSR(periodoYM, callback) {
  if (!periodoYM) return () => {};
  const ref = doc(db, "financeiro_hora_estimativa_csr", periodoYM);
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}

export async function saveEstimaCSR(periodoYM, csrOverrides, savedBy) {
  if (!periodoYM) return;
  const ref = doc(db, "financeiro_hora_estimativa_csr", periodoYM);
  await setDoc(ref, { periodo: periodoYM, csrOverrides, savedAt: serverTimestamp(), savedBy }, { merge: false });
  logFinanceiroChange({ tab: "HORA", action: "save_estima_csr", periodo: periodoYM, details: `CSR Estimativa salvo por ${savedBy}` });
}

/* ─── WIP ────────────────────────────────────────────
   Collection: financeiro_wip
   Doc ID: periodoYM — WIP Acumulado (mês 0 editável) e Faturamento Net por projeto/mês.
────────────────────────────────────────────────────── */
export function subscribeToWip(periodoYM, callback) {
  if (!periodoYM) return () => {};
  const ref = doc(db, "financeiro_wip", periodoYM);
  return onSnapshot(ref, (snap) => callback(snap.exists() ? snap.data() : null), () => callback(null));
}

export async function saveWip(periodoYM, projects, savedBy) {
  if (!periodoYM) return;
  const ref = doc(db, "financeiro_wip", periodoYM);
  await setDoc(ref, { startMonth: periodoYM, projects, savedAt: serverTimestamp(), savedBy }, { merge: false });
}

export async function saveResumoSnapshot(periodoYM, snapshotData, savedBy) {
  if (!periodoYM) return;
  const ref = doc(db, "financeiro_resumo_snapshot", periodoYM);
  await setDoc(ref, { startMonth: periodoYM, ...snapshotData, capturedAt: serverTimestamp(), capturedBy: savedBy }, { merge: false });
  logFinanceiroChange({ tab: "RESUMO", action: "save_resumo_snapshot", periodo: periodoYM, details: `Snapshot de resumo salvo por ${savedBy}` });
}

/** Merge saved data with defaults (ensures new fields get defaults) */
export function mergeWithDefaults(saved, projectCode, months) {
  const base = buildEmptyExpenses(projectCode, months);
  if (!saved?.categories) return base;
  for (const cat of DEFAULT_CATEGORIES) {
    const catData = saved.categories?.[cat.name] || {};
    for (const f of cat.fields) {
      const saved_field = catData[f.key];
      if (saved_field) {
        base.categories[cat.name][f.key].label = saved_field.label ?? f.defaultLabel;
        // Preserve removed flag so user-deleted rows stay hidden
        if (saved_field.removed) base.categories[cat.name][f.key].removed = true;
        for (const mo of months) {
          const mk = mo.ps.slice(0, 7);
          base.categories[cat.name][f.key].values[mk] = saved_field.values?.[mk] ?? 0;
        }
      }
    }
  }
  // Preserve actual line import detail for expandable view
  if (saved.actualLineDetail) base.actualLineDetail = saved.actualLineDetail;
  // Preserve custom category names
  if (saved.categoryNames) base.categoryNames = saved.categoryNames;
  return base;
}
