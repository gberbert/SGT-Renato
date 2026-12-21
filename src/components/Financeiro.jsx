import React, { useEffect, useMemo, useState, useRef } from "react";
import { collection, query, onSnapshot, where } from "firebase/firestore";
import { db } from "../firebase";
import { subscribeToUsers } from "../services/settingsService";
import { Card, Flex, Text, TextField } from "@radix-ui/themes";
import { Filter, ChevronDown, Download, SlidersHorizontal, ChevronRight } from "lucide-react";
import * as XLSX from "xlsx";
import { loadCapacityConfig, DEFAULT_BASE_PARAMS } from "../services/teamCapacityService";
import { STATUS_OPTIONS, CONTRATO_OPTIONS, FOUNDATION_OPTIONS } from "../utils/userFieldOptions";
import FinanceiroExpenses from "./FinanceiroExpenses";
import FinanceiroReceita from "./FinanceiroReceita";
import FinanceiroResumo from "./FinanceiroResumo";
import FinanceiroTermos from "./FinanceiroTermos";
import FinanceiroWip from "./FinanceiroWip";
import FinanceiroHorasEvolutivos from "./FinanceiroHorasEvolutivos";
import FinanceiroHorasCapacity from "./FinanceiroHorasCapacity";
import FinanceiroAlocacoes from "./FinanceiroAlocacoes";
import FinanceiroComparativoBI from "./FinanceiroComparativoBI";
import UserDetailsModal from "./UserDetailsModal";
import { loadExpenses, mergeWithDefaults, DEFAULT_CATEGORIES, REVENUE_FIELDS, subscribeToRevenue, mergeRevenueWithDefaults, loadExpensesEstab, loadRevenueEstab, subscribeToHoraEstab, saveHoraEstab, subscribeToHoraAdicionais, saveHoraAdicionais, subscribeToHoraComparativo, saveHoraComparativo, subscribeToFinanceiroChangelog, subscribeToEstimativaSnapshot, saveEstimativaSnapshot, subscribeToExpensesSnapshot, saveExpensesSnapshot, subscribeToReceitaSnapshot, saveReceitaSnapshot, subscribeToResumoSnapshot, saveResumoSnapshot, subscribeToEstimaCSR, saveEstimaCSR } from "../services/financeiroExpensesService";
import { ensureControlDoc, subscribeToControl, validatePassword, closeControl, openControl } from "../services/financeiroControlService";
import { getPermissionProfile } from "../services/permissionService";
import { PermissionFunctionKeys } from "../services/permissionKeys";
import { auth } from "../firebase";

/* ─── date helpers ─────────────────────────────────── */
function r1(n) { return Math.round((Number(n) || 0) * 10) / 10; }

function toDate(v) {
  if (!v) return null;
  if (typeof v?.toDate === "function") return v.toDate();
  if (v?.seconds) return new Date(v.seconds * 1000);
  if (v instanceof Date) return v;
  if (typeof v === "string") return new Date(v.length === 10 ? v + "T00:00:00" : v);
  return null;
}

const NATIONAL_FIXED = new Set([
  "01-01","04-21","05-01","09-07","10-12","11-02","11-15","11-20","12-25",
]);

function countWeekdays(year, month) {
  const last = new Date(year, month + 1, 0).getDate();
  let count = 0;
  for (let d = 1; d <= last; d++) {
    const dow = new Date(year, month, d).getDay();
    if (dow === 0 || dow === 6) continue;
    const mmdd = `${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (NATIONAL_FIXED.has(mmdd)) continue;
    count++;
  }
  return count;
}

function wdBetween(s, e) {
  const sD = new Date(s.getFullYear(), s.getMonth(), s.getDate());
  const eD = new Date(e.getFullYear(), e.getMonth(), e.getDate());
  if (eD < sD) return 0;
  const total = Math.round((eD - sD) / 86400000) + 1;
  let count = 0;
  const dow0 = sD.getDay();
  for (let i = 0; i < total; i++) { const d = (dow0 + i) % 7; if (d !== 0 && d !== 6) count++; }
  return count;
}

function journeyBreakdown(periods, ps, pe) {
  const pss = ps ? toDate(ps) : null;
  const pee = pe ? toDate(pe) : null;
  let ferias = 0, folga = 0, atestado = 0, horaExtra = 0;
  for (const p of (periods || [])) {
    if (!p?.dataInicio || !p?.dataFim) continue;
    const s = toDate(p.dataInicio), e = toDate(p.dataFim);
    if (!s || !e) continue;
    const start = pss ? new Date(Math.max(s.getTime(), pss.getTime())) : s;
    const end = pee ? new Date(Math.min(e.getTime(), pee.getTime())) : e;
    if (start > end) continue;
    const h = r1(wdBetween(start, end) * 8);
    const t = (p.tipo || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s/g, "");
    if (t.includes("feria")) ferias = r1(ferias + h);
    else if (t.includes("folga")) folga = r1(folga + h);
    else if (t.includes("atest")) atestado = r1(atestado + h);
    else if (t.includes("hora")) horaExtra = r1(horaExtra + h);
  }
  return { ferias, folga, atestado, horaExtra };
}

/* ─── classification ───────────────────────────────── */
function classificacao(contract) {
  if (!contract) return "—";
  const lc = contract.toLowerCase();
  if (lc.includes("consultoria")) return "Service Rendered Cost";
  if (lc.includes("gdne")) return "Centers Cost";
  if (lc.includes("sub")) return "External Subcontracting Cost";
  return "—";
}
function classStyle(cl) {
  if (cl === "Service Rendered Cost") return { background: "var(--indigo-3)", border: "1px solid var(--indigo-7)", color: "var(--indigo-11)" };
  if (cl === "Centers Cost") return { background: "var(--green-3)", border: "1px solid var(--green-7)", color: "var(--green-11)" };
  if (cl === "External Subcontracting Cost") return { background: "var(--orange-3)", border: "1px solid var(--orange-7)", color: "var(--orange-11)" };
  return { background: "var(--gray-3)", border: "1px solid var(--gray-6)", color: "var(--gray-9)" };
}

function fmtCurrency(v) {
  if (!v && v !== 0) return "—";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}
/* ─── misc helpers ─────────────────────────────────── */
function getUserLabel(u) { return u?.displayName || u?.shortName || u?.name || u?.email || u?.id || "Sem nome"; }
function safe(v) { if (v == null) return ""; if (Array.isArray(v)) return v.join(", "); if (typeof v === "object") return JSON.stringify(v); return String(v); }
function uidFrom(m) { if (!m) return ""; if (typeof m === "string") return m; return m?.id || ""; }
function tagStyle(active, color) {
  const c = color || "accent";
  return { padding: "2px 10px", borderRadius: 999, border: active ? `1px solid var(--${c}-9)` : "1px solid var(--gray-6)", background: active ? `var(--${c}-3)` : "transparent", color: active ? `var(--${c}-11)` : "var(--gray-11)", fontSize: 12, fontWeight: active ? 700 : 400, cursor: "pointer", transition: "all 0.15s", letterSpacing: "0.04em" };
}
const clearStyle = { padding: "2px 8px", borderRadius: 999, border: "1px solid var(--red-6)", background: "transparent", color: "var(--red-10)", fontSize: 11, cursor: "pointer" };

/* ─── table styles ─────────────────────────────────── */
const B = { padding: "6px 8px", fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", borderBottom: "2px solid var(--gray-4)", whiteSpace: "nowrap", background: "var(--gray-2)", position: "sticky", top: 0, zIndex: 2 };
const THL = { ...B, textAlign: "left" };
const THR = { ...B, textAlign: "right" };
const D = { padding: "6px 8px", fontSize: 12, borderBottom: "1px solid var(--gray-3)", whiteSpace: "nowrap", verticalAlign: "middle" };
const TDL = { ...D, textAlign: "left" };
const TDR = { ...D, textAlign: "right" };
const F = { padding: "6px 8px", fontSize: 12, fontWeight: 700, background: "var(--gray-3)", whiteSpace: "nowrap", verticalAlign: "middle", borderTop: "2px solid var(--gray-5)", color: "var(--gray-11)" };
const TFL = { ...F, textAlign: "left" };
const TFR = { ...F, textAlign: "right" };

/* ─── month helpers ────────────────────────────────── */
function getMonthsFrom(startYM, count) {
  const [y, m] = startYM.split("-").map(Number);
  const result = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(y, m - 1 + i, 1);
    const year = d.getFullYear();
    const month = d.getMonth(); // 0-based
    const pad = (n) => String(n).padStart(2, "0");
    const ps = `${year}-${pad(month + 1)}-01`;
    const pe = `${year}-${pad(month + 1)}-${pad(new Date(year, month + 1, 0).getDate())}`;
    const raw = d.toLocaleString("pt-BR", { month: "short", year: "2-digit" });
    const label = raw.replace(".", "").replace(/^(\w)/, (c) => c.toUpperCase());
    result.push({ year, month, ps, pe, label });
  }
  return result;
}

function todayYM() {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
}

/* ─── component ─────────────────────────────────────── */
export default function Financeiro() {
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [squads, setSquads] = useState([]);
  const [monthConfigs, setMonthConfigs] = useState([]);
  const [loadingConfigs, setLoadingConfigs] = useState(false);
  const [configsVersion, setConfigsVersion] = useState(0); // bump to force cache-busted reload

  const [searchTerm, setSearchTerm] = useState("");
  const [selSquads, setSelSquads] = useState(new Set());
  const [selStatuses, setSelStatuses] = useState(new Set());
  const [selContracts, setSelContracts] = useState(new Set());
  const [selFoundations, setSelFoundations] = useState(new Set());
  const [selProjectCodes, setSelProjectCodes] = useState(new Set());
  const [filtersCollapsed, setFiltersCollapsed] = useState(true);

  const [startMonth, setStartMonth] = useState(todayYM);
  const [viewMode, setViewMode] = useState("horas"); // "horas" | "valor"
  const [activeTab, setActiveTab] = useState("custo");
  const [termosSubTab, setTermosSubTab] = useState("gerenciar");
  const [termosStats, setTermosStats] = useState({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterRef = useRef(null);
  const [exportExpenses, setExportExpenses] = useState({});
  const [exportRevenue, setExportRevenue] = useState({});
  const [exportLoading, setExportLoading] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [resumoMode, setResumoMode] = useState("estimativa"); // "estimativa" | "estabilizacao"
  const [horaMode, setHoraMode] = useState("estimativa");   // "estimativa" | "estabilizacao" | "comparativo" | "comparativo-bi" | "capacity"
  const [expensesMode, setExpensesMode] = useState("estimativa");
  const [receitaMode, setReceitaMode] = useState("estimativa");
  // HORA estab: overrides stored per member per month-key
  const [horaEstabOverrides, setHoraEstabOverrides] = useState({}); // { memberId: { YYYY-MM: hours } }
  const [csrEstabOverrides, setCsrEstabOverrides] = useState({});   // { memberId: csrRate }
  const [csrEstimaOverrides, setCsrEstimaOverrides] = useState({}); // { memberId: csrRate } — Estimativa CSR overrides (current month only)
  const [csrEstimaDirty, setCsrEstimaDirty] = useState(false);
  const [csrEstimaSaving, setCsrEstimaSaving] = useState(false);
  const [projectCodeEstabOverrides, setProjectCodeEstabOverrides] = useState({}); // { memberId: string }
  const [horaEstabMeta, setHoraEstabMeta] = useState(null); // { savedAt, savedBy }
  const [horaEstabDirty, setHoraEstabDirty] = useState(false);
  const [horaEstabSaving, setHoraEstabSaving] = useState(false);
  // HE / HN adicionais — stored separately per mode
  const [showAdicionais, setShowAdicionais] = useState(false);
  const [horaAdicionaisEstima, setHoraAdicionaisEstima] = useState({});
  const [horaAdicionaisEstab, setHoraAdicionaisEstab] = useState({});
  const [horaAdicionaisEstimaDirty, setHoraAdicionaisEstimaDirty] = useState(false);
  const [horaAdicionaisEstabDirty, setHoraAdicionaisEstabDirty] = useState(false);
  const [horaAdicionaisSaving, setHoraAdicionaisSaving] = useState(false);
  const [filterHEHN, setFilterHEHN] = useState(false);
  const [comparativoObs, setComparativoObs] = useState({});
  const [comparativoDirty, setComparativoDirty] = useState(false);
  const [comparativoSaving, setComparativoSaving] = useState(false);
  const [comparativoDiffFilter, setComparativoDiffFilter] = useState("all"); // "all" | "positive" | "negative" | "changed"
  const [allowedFunctions, setAllowedFunctions] = useState(null);
  const [changelogEntries, setChangelogEntries] = useState([]);
  const [changelogTabFilter, setChangelogTabFilter] = useState(null); // null = todos
  const [isClosed, setIsClosed] = useState(false);
  const [closedMeta, setClosedMeta] = useState(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordAction, setPasswordAction] = useState(null); // "close" | "open"
  const [passwordInput, setPasswordInput] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);
  // ESTIMATIVA — Snapshot
  const [estimativaSubMode, setEstimativaSubMode] = useState("live"); // "live" | "snapshot"
  const [estimativaSnapshot, setEstimativaSnapshot] = useState(null);
  const [estimativaSnapshotMeta, setEstimativaSnapshotMeta] = useState(null);
  const [estimativaSnapshotSaving, setEstimativaSnapshotSaving] = useState(false);
  // ESTIMATIVA — Previous period snapshot (for future period navigation)
  const [prevEstimativaSnapshot, setPrevEstimativaSnapshot] = useState(null);
  const [prevEstimativaSnapshotMeta, setPrevEstimativaSnapshotMeta] = useState(null);
  // EXPENSES — Snapshot
  const [expensesSubMode, setExpensesSubMode] = useState("live");
  const [expensesSnapshot, setExpensesSnapshot] = useState(null);
  const [expensesSnapshotMeta, setExpensesSnapshotMeta] = useState(null);
  const [expensesSnapshotSaving, setExpensesSnapshotSaving] = useState(false);
  // RECEITA — Snapshot
  const [receitaSubMode, setReceitaSubMode] = useState("live");
  const [receitaSnapshot, setReceitaSnapshot] = useState(null);
  const [receitaSnapshotMeta, setReceitaSnapshotMeta] = useState(null);
  const [receitaSnapshotSaving, setReceitaSnapshotSaving] = useState(false);
  // RESUMO — Snapshot
  const [resumoSnapshotMeta, setResumoSnapshotMeta] = useState(null);
  const [resumoSnapshotSaving, setResumoSnapshotSaving] = useState(false);

  const months = useMemo(() => getMonthsFrom(startMonth, 6), [startMonth]);

  /* load allowed functions from user's permission profile */
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const user = auth?.currentUser;
        if (!user) { if (!cancelled) setAllowedFunctions([]); return; }
        // Determine role from Firestore users collection
        const { getDoc, doc } = await import("firebase/firestore");
        const snap = await getDoc(doc(db, "users", user.uid));
        const role = snap.exists() ? (snap.data().role || "") : "";
        if (!role) { if (!cancelled) setAllowedFunctions([]); return; }
        const profile = await getPermissionProfile(role);
        const af = Array.isArray(profile?.allowedFunctions) ? profile.allowedFunctions : [];
        if (!cancelled) setAllowedFunctions(af);
      } catch {
        if (!cancelled) setAllowedFunctions([]);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const canViewLog = allowedFunctions === null || allowedFunctions.includes(PermissionFunctionKeys.FINANCEIRO_LOG_VIEW);

  /* load data */
  useEffect(() => { const u = subscribeToUsers((d) => { setUsers(d || []); setLoadingUsers(false); }); return () => u(); }, []);
  useEffect(() => { return onSnapshot(query(collection(db, "squads")), (s) => setSquads(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => {}); }, []);

  /* subscribe to financeiro changelog */
  useEffect(() => {
    return subscribeToFinanceiroChangelog({ maxEntries: 200 }, setChangelogEntries);
  }, []);

  /* subscribe to financial control state */
  useEffect(() => {
    ensureControlDoc().catch(() => {});
    return subscribeToControl((data) => {
      setIsClosed(data.isClosed ?? false);
      setClosedMeta(data.isClosed ? { closedBy: data.closedBy, closedAt: data.closedAt } : null);
    });
  }, []);

  /* load capacity configs for all 6 months — cached in sessionStorage (v2 key) to freeze Estimativa snapshot.
     Bump configsVersion (via "🔄 Recarregar" button) to clear the cache and force a fresh load. */
  useEffect(() => {
    const cacheKey = `financeiro_capacity_configs_v2_${startMonth}`;
    // Only use cache when configsVersion === 0 (natural load); ignore cache on forced reload
    if (configsVersion === 0) {
      const cached = (() => { try { const r = sessionStorage.getItem(cacheKey); return r ? JSON.parse(r) : null; } catch { return null; } })();
      if (cached && Array.isArray(cached) && cached.length === 6) {
        setMonthConfigs(cached);
        return;
      }
    } else {
      // Forced reload — clear stale cache entry before fetching
      try { sessionStorage.removeItem(cacheKey); } catch {}
    }
    setLoadingConfigs(true);
    Promise.all(months.map(({ ps, pe }) => loadCapacityConfig(ps, pe)))
      .then((configs) => {
        setMonthConfigs(configs);
        try { sessionStorage.setItem(cacheKey, JSON.stringify(configs)); } catch {}
      })
      .catch(() => setMonthConfigs(months.map(() => null)))
      .finally(() => setLoadingConfigs(false));
  }, [startMonth, configsVersion]); // eslint-disable-line

  /* load termos ticket stats (count + total hours per escopo) */
  useEffect(() => {
    if (activeTab !== "termos") return;
    const q = query(collection(db, "tickets_global"), where("escopo", "in", ["DEMANDA", "DEMANDA FAST", "CATALOGO"]));
    const unsub = onSnapshot(q, snap => {
      const stats = {};
      snap.docs.forEach(d => {
        const data = d.data();
        const esc = String(data.escopo || "").trim().toUpperCase();
        if (!stats[esc]) stats[esc] = { count: 0, horas: 0 };
        stats[esc].count += 1;
        const h = Number(data.tempoEsforcoHoras) || 0;
        stats[esc].horas = Math.round((stats[esc].horas + h) * 10) / 10;
      });
      setTermosStats(stats);
    }, () => {});
    return unsub;
  }, [activeTab]);


  /* membership maps */
  const membership = useMemo(() => {
    const map = new Map();
    for (const sq of squads) {
      if (!sq?.id) continue;
      for (const m of (Array.isArray(sq.users) ? sq.users : [])) {
        const id = uidFrom(m); if (!id) continue;
        if (!map.has(id)) map.set(id, new Set());
        map.get(id).add(sq.id);
      }
    }
    return map;
  }, [squads]);

  const squadById = useMemo(() => { const m = {}; for (const s of squads) m[s.id] = s; return m; }, [squads]);
  const squadsSorted = useMemo(() => [...squads].sort((a, b) => (a?.name || a?.key || "").toString().toUpperCase().localeCompare((b?.name || b?.key || "").toString().toUpperCase(), "pt-BR")), [squads]);
  const usersSorted = useMemo(() => [...users].sort((a, b) => getUserLabel(a).toUpperCase().localeCompare(getUserLabel(b).toUpperCase(), "pt-BR")), [users]);
  const [projectCodesFromDB, setProjectCodesFromDB] = useState([]);
  useEffect(() => {
    import('firebase/firestore').then(({ getDocs, collection }) => {
      getDocs(collection(db, 'projects')).then(async snap => {
        const codeSet = new Set();
        await Promise.all(snap.docs.map(pd =>
          getDocs(collection(db, 'projects', pd.id, 'codigosProjeto'))
            .then(s => s.docs.forEach(d => { const v = d.data().projeto; if (v) codeSet.add(v); }))
            .catch(() => {})
        ));
        setProjectCodesFromDB([...codeSet]);
      }).catch(() => {});
    });
  }, []);

  const projectCodeOptions = useMemo(() => {
    const c = new Set();
    for (const u of usersSorted) { if (u?.projectCode) c.add(u.projectCode); }
    for (const code of projectCodesFromDB) { c.add(code); }
    return [...c].sort();
  }, [usersSorted, projectCodesFromDB]);

  /* subscribe to HORA comparativo obs */
  useEffect(() => {
    return subscribeToHoraComparativo(startMonth, (data) => {
      setComparativoObs(data?.obs || {});
      setComparativoDirty(false);
    });
  }, [startMonth]);

  /* subscribe to HORA adicionais (HE/HN) — always loaded, split by mode */
  useEffect(() => {
    return subscribeToHoraAdicionais(startMonth, (data) => {
      setHoraAdicionaisEstima(data?.overrides_estima || {});
      setHoraAdicionaisEstab(data?.overrides_estab || {});
      setHoraAdicionaisEstimaDirty(false);
      setHoraAdicionaisEstabDirty(false);
    });
  }, [startMonth]);

  /* subscribe to HORA estab overrides — loads from current period.
     If the current period has no saved overrides, also checks the previous 5 period
     documents and inherits any month-keyed data found there (rolling continuity). */
  useEffect(() => {
    let cancelled = false;

    const unsub = subscribeToHoraEstab(startMonth, async (data) => {
      if (cancelled) return;

      if (data?.overrides && Object.keys(data.overrides).length > 0) {
        // Current period has data — use it directly
        setHoraEstabOverrides(data.overrides);
        setHoraEstabMeta({ savedAt: data.savedAt, savedBy: data.savedBy });
        setProjectCodeEstabOverrides(data.projectCodeOverrides || {});
        setCsrEstabOverrides(data?.csrOverrides || {});
        setHoraEstabDirty(false);
        return;
      }

      // Current period is empty — search backwards up to 5 periods for inherited data
      const [sy, sm] = startMonth.split('-').map(Number);
      const visibleMonthKeys = months.map(mo => mo.ps.slice(0, 7));

      let merged = {};
      let mergedCsr = {};
      let mergedPc = {};

      for (let back = 1; back <= 5; back++) {
        let m = sm - back;
        let y = sy;
        while (m <= 0) { m += 12; y--; }
        const prevKey = `${y}-${String(m).padStart(2, '0')}`;
        try {
          const { getDoc, doc } = await import('firebase/firestore');
          const snap = await getDoc(doc(db, 'financeiro_hora_estab', prevKey));
          if (!snap.exists()) continue;
          const prevData = snap.data();
          if (!prevData?.overrides) continue;
          // Merge only months visible in current period that aren't already set
          for (const [memberId, monthMap] of Object.entries(prevData.overrides)) {
            if (!merged[memberId]) merged[memberId] = {};
            for (const [mk, h] of Object.entries(monthMap)) {
              if (visibleMonthKeys.includes(mk) && merged[memberId][mk] === undefined) {
                merged[memberId][mk] = h;
              }
            }
          }
          // Also inherit CSR overrides
          for (const [memberId, csr] of Object.entries(prevData.csrOverrides || {})) {
            if (mergedCsr[memberId] === undefined) mergedCsr[memberId] = csr;
          }
          // Inherit project code overrides
          for (const [memberId, pc] of Object.entries(prevData.projectCodeOverrides || {})) {
            if (mergedPc[memberId] === undefined) mergedPc[memberId] = pc;
          }
        } catch {}
      }

      if (!cancelled) {
        setHoraEstabOverrides(merged);
        setHoraEstabMeta(null);
        setProjectCodeEstabOverrides(mergedPc);
        setCsrEstabOverrides(mergedCsr);
        setHoraEstabDirty(false);
      }
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [startMonth, months.map(mo => mo.ps).join(',')]); // eslint-disable-line

  /* subscribe to ESTIMATIVA snapshot for the current period */
  useEffect(() => {
    return subscribeToEstimativaSnapshot(startMonth, (data) => {
      if (data) {
        setEstimativaSnapshot(data);
        setEstimativaSnapshotMeta({ capturedAt: data.capturedAt, capturedBy: data.capturedBy });
      } else {
        setEstimativaSnapshot(null);
        setEstimativaSnapshotMeta(null);
      }
    });
  }, [startMonth]);

  /* subscribe to previous period ESTIMATIVA snapshot (used when viewing future period) */
  useEffect(() => {
    const [y, m] = startMonth.split('-').map(Number);
    const pm = m - 1 <= 0 ? 12 : m - 1;
    const py = m - 1 <= 0 ? y - 1 : y;
    const prevYM = `${py}-${String(pm).padStart(2, '0')}`;
    return subscribeToEstimativaSnapshot(prevYM, (data) => {
      if (data) { setPrevEstimativaSnapshot(data); setPrevEstimativaSnapshotMeta({ capturedAt: data.capturedAt, capturedBy: data.capturedBy, period: prevYM }); }
      else { setPrevEstimativaSnapshot(null); setPrevEstimativaSnapshotMeta(null); }
    });
  }, [startMonth]);

  /* subscribe to EXPENSES snapshot for the current period */
  useEffect(() => {
    return subscribeToExpensesSnapshot(startMonth, (data) => {
      if (data) { setExpensesSnapshot(data); setExpensesSnapshotMeta({ capturedAt: data.capturedAt, capturedBy: data.capturedBy }); }
      else { setExpensesSnapshot(null); setExpensesSnapshotMeta(null); }
    });
  }, [startMonth]);

  /* subscribe to RECEITA snapshot for the current period */
  useEffect(() => {
    return subscribeToReceitaSnapshot(startMonth, (data) => {
      if (data) { setReceitaSnapshot(data); setReceitaSnapshotMeta({ capturedAt: data.capturedAt, capturedBy: data.capturedBy }); }
      else { setReceitaSnapshot(null); setReceitaSnapshotMeta(null); }
    });
  }, [startMonth]);

  /* subscribe to RESUMO snapshot for the current period */
  useEffect(() => {
    return subscribeToResumoSnapshot(startMonth, (data) => {
      if (data) { setResumoSnapshotMeta({ capturedAt: data.capturedAt, capturedBy: data.capturedBy }); }
      else { setResumoSnapshotMeta(null); }
    });
  }, [startMonth]);

  /* reset snapshot sub-modes whenever the period changes */
  useEffect(() => {
    setEstimativaSubMode("live");
    setExpensesSubMode("live");
    setReceitaSubMode("live");
    setCsrEstimaOverrides({});
    setCsrEstimaDirty(false);
  }, [startMonth]);

  /* load persisted CSR overrides for estimativa view */
  useEffect(() => {
    return subscribeToEstimaCSR(startMonth, (data) => {
      if (data?.csrOverrides && Object.keys(data.csrOverrides).length > 0) {
        setCsrEstimaOverrides(data.csrOverrides);
        setCsrEstimaDirty(false);
      }
    });
  }, [startMonth]);

  /* auto-force snapshot mode for past periods with existing snapshot (período encerrado) */
  useEffect(() => {
    if (startMonth < todayYM() && estimativaSnapshotMeta) {
      setEstimativaSubMode("snapshot");
    }
  }, [startMonth, estimativaSnapshotMeta]);

  /* auto-force EXPENSES snapshot mode for past periods — prevents live edits from showing contaminated data */
  useEffect(() => {
    if (startMonth < todayYM() && expensesSnapshotMeta) {
      setExpensesSubMode("snapshot");
    }
  }, [startMonth, expensesSnapshotMeta]);

  /* auto-force RECEITA snapshot mode for past periods — prevents live edits from showing contaminated data */
  useEffect(() => {
    if (startMonth < todayYM() && receitaSnapshotMeta) {
      setReceitaSubMode("snapshot");
    }
  }, [startMonth, receitaSnapshotMeta]);

  /* load expenses + revenue for export — must come after projectCodeOptions useMemo */
  useEffect(() => {
    if (!projectCodeOptions?.length) return;
    Promise.all(projectCodeOptions.map(async (code) => {
      const saved = await loadExpenses(code).catch(() => null);
      return [code, mergeWithDefaults(saved, code, months)];
    })).then((entries) => setExportExpenses(Object.fromEntries(entries)));
  }, [projectCodeOptions.join(","), months.map(m => m.ps).join(",")]);

  useEffect(() => {
    if (!projectCodeOptions?.length) return;
    const unsubs = projectCodeOptions.map((code) =>
      subscribeToRevenue(code, (saved) => {
        setExportRevenue((prev) => ({ ...prev, [code]: mergeRevenueWithDefaults(saved, code, months) }));
      })
    );
    return () => unsubs.forEach((u) => u && u());
  }, [projectCodeOptions.join(","), months.map(m => m.ps).join(",")]);

  const handlePasswordConfirm = async () => {
    if (!passwordInput.trim()) { setPasswordError("Informe a senha."); return; }
    setPasswordLoading(true);
    setPasswordError("");
    try {
      const valid = await validatePassword(passwordInput);
      if (!valid) { setPasswordError("Senha incorreta."); return; }
      if (passwordAction === "close") {
        // Auto-save estimativa snapshot before sealing the control so the HORA/Estimativa
        // view always has a frozen historical reference for this period.
        if (rows.length > 0) {
          try {
            const userName = auth?.currentUser?.displayName || auth?.currentUser?.email || "Usuário";
            const snapshotRows = rows.map(r => ({
              id: r.id,
              name: getUserLabel(r.user),
              sapId: r.user?.sapId || null,
              projectCode: r.user?.projectCode || null,
              squad: r.userSquads?.map(s => s.label).join("; ") || null,
              contract: r.user?.contract || null,
              status: r.user?.status || null,
              classificacao: r.classificacao,
              csrRate: r.csrRate,
              monthHours: Object.fromEntries(months.map((mo, i) => [mo.ps.slice(0, 7), r.monthHours[i]])),
              monthValues: Object.fromEntries(months.map((mo, i) => [mo.ps.slice(0, 7), r.monthValues[i]])),
              total: r.total,
              totalValue: r.totalValue,
            }));
            await saveEstimativaSnapshot(startMonth, {
              rows: snapshotRows,
              months: months.map(mo => ({ ps: mo.ps, pe: mo.pe, label: mo.label, year: mo.year, month: mo.month })),
              colTotals: { tots: colTotals.tots, grand: colTotals.grand, totVals: colTotals.totVals, grandVal: colTotals.grandVal },
            }, userName);
          } catch (snapErr) { console.error("Auto-snapshot on close failed:", snapErr); }
        }
        // Also auto-save expenses, receita and resumo snapshots
        if (projectCodeOptions.length > 0) {
          const userName2 = auth?.currentUser?.displayName || auth?.currentUser?.email || "Usuário";
          try { await saveExpensesSnapshot(startMonth, exportExpenses, userName2); } catch {}
          try { await saveReceitaSnapshot(startMonth, exportRevenue, userName2); } catch {}
          try { await handleSaveResumoSnapshot(); } catch {}
        }
        await closeControl(months, rows, projectCodeOptions, exportExpenses, exportRevenue);
      } else {
        await openControl();
      }
      setShowPasswordModal(false);
      setPasswordInput("");
    } catch (err) {
      setPasswordError("Erro ao processar. Tente novamente.");
      console.error(err);
    } finally {
      setPasswordLoading(false);
    }
  };

  const makeToggle = (setter) => (val) => setter((p) => { const n = new Set(p); n.has(val) ? n.delete(val) : n.add(val); return n; });

  const usersFiltered = useMemo(() => usersSorted.filter((u) => {
    const term = searchTerm.trim().toLowerCase();
    if (term && !getUserLabel(u).toLowerCase().includes(term) && !(u?.id || "").toLowerCase().includes(term)) return false;
    if (selSquads.size > 0) { const sq = membership.get(u.id) || new Set(); if (![...selSquads].some((sid) => sq.has(sid))) return false; }
    if (selStatuses.size > 0 && !selStatuses.has(u?.status || "")) return false;
    if (selContracts.size > 0 && !selContracts.has(u?.contract || "")) return false;
    if (selFoundations.size > 0 && !selFoundations.has(u?.foundation || "")) return false;
    if (selProjectCodes.size > 0) {
      const code = u?.projectCode || "";
      if (!((selProjectCodes.has("__SEM_CODIGO__") && !code) || (code && selProjectCodes.has(code)))) return false;
    }
    return true;
  }), [searchTerm, usersSorted, selSquads, membership, selStatuses, selContracts, selFoundations, selProjectCodes]);

  /* compute rows with per-month hours:
     - Estimativa/Estabilização: snapshot from team_capacity (one-time load, cached in sessionStorage v2)
     - For months WITHOUT config: falls back to pure calendar (countWeekdays × 8h × 100%)
     - Changes to Team Capacity NEVER affect Estimativa/Estabilização mid-session
     - Only 🏋️ Capacity uses a live subscription (FinanceiroHorasCapacity) */
  const rows = useMemo(() => {
    // Wait until configs have loaded (may be empty on first render)
    if (monthConfigs.length < 6) return [];
    return usersFiltered.map((u) => {
      const id = u.id || u.uid;
      const userSquads = [...(membership.get(id) || new Set())].map((sid) => ({ id: sid, label: squadById[sid]?.name || squadById[sid]?.key || sid }));
      const cl = classificacao(u?.contract);
      const csrRate = parseFloat(String(u?.csr || "0").replace(",", ".")) || 0;
      const monthHoursRaw = months.map(({ year, month, ps, pe }, i) => {
        const cfg = monthConfigs[i]; // may be null if no team_capacity doc for this month
        const jb = journeyBreakdown(u.journeyPeriods, ps, pe);
        let wd, aloc;
        if (cfg) {
          // Use team_capacity snapshot values
          const defAloc = (cfg.baseParams?.alocacao ?? DEFAULT_BASE_PARAMS?.alocacao ?? 100);
          const ov = cfg.memberOverrides?.[id] || {};
          aloc = ov.alocacao !== undefined ? Number(ov.alocacao) : Number(defAloc);
          wd = Number(cfg.workingDays) || countWeekdays(year, month);
        } else {
          // No config for this month: pure calendar fallback (100% allocation)
          aloc = 100;
          wd = countWeekdays(year, month);
        }
        const capBruto = wd * 8 * aloc / 100;
        return capBruto - jb.ferias - jb.folga - jb.atestado + jb.horaExtra;
      });
      // Display hours rounded to 1 decimal; values computed from raw hours for precision
      const monthHours = monthHoursRaw.map((h) => r1(h));
      const monthValues = monthHoursRaw.map((h) => r2(h * csrRate));
      const total = r1(monthHours.reduce((a, v) => a + v, 0));
      const totalValue = r1(monthValues.reduce((a, v) => a + v, 0));
      return { user: u, id, userSquads, classificacao: cl, monthHours, monthValues, total, totalValue, csrRate };
    });
  }, [usersFiltered, monthConfigs, months, membership, squadById]); // eslint-disable-line

  /* column totals — base (mode-agnostic, used by exports) */
  const colTotals = useMemo(() => {
    const tots = months.map((_, i) => r1(rows.reduce((a, r) => a + (r.monthHours[i] || 0), 0)));
    const grand = r1(tots.reduce((a, v) => a + v, 0));
    const totVals = months.map((_, i) => r2(rows.reduce((a, r) => a + (r.monthValues[i] || 0), 0)));
    const grandVal = r2(totVals.reduce((a, v) => a + v, 0));
    return { tots, grand, totVals, grandVal };
  }, [rows, months]);

  /* column totals — mode-aware (estab overrides + HE/HN + estimativa CSR overrides, shown in header) */
  const colTotalsDisplay = useMemo(() => {
    const aE = horaMode === "estabilizacao" ? horaAdicionaisEstab : horaAdicionaisEstima;
    const tots = months.map((mo, i) => {
      const mk = mo.ps.slice(0, 7);
      return rows.reduce((acc, r) => {
        const baseH = horaMode === "estabilizacao" ? (horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[i]) : r.monthHours[i];
        return acc + baseH + (aE[r.id]?.[mk]?.he || 0) + (aE[r.id]?.[mk]?.hn || 0);
      }, 0);
    });
    const grand = tots.reduce((a, v) => a + v, 0);
    const totVals = months.map((mo, i) => {
      const mk = mo.ps.slice(0, 7);
      return r2(rows.reduce((acc, r) => {
        const heM = aE[r.id]?.[mk]?.he || 0;
        const hnM = aE[r.id]?.[mk]?.hn || 0;
        const csr = horaMode === "estabilizacao"
          ? (csrEstabOverrides[r.id] ?? r.csrRate)
          : (csrEstimaOverrides[r.id] ?? r.csrRate);
        const baseVal = horaMode === "estabilizacao"
          ? r2((horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[i]) * csr)
          : r2(r.monthHours[i] * csr);
        return acc + r2(baseVal + r2((heM + hnM) * csr));
      }, 0));
    });
    const grandVal = r2(totVals.reduce((a, v) => a + v, 0));
    return { tots, grand, totVals, grandVal };
  }, [rows, months, horaMode, horaEstabOverrides, csrEstabOverrides, csrEstimaOverrides, horaAdicionaisEstima, horaAdicionaisEstab]);

  // Grouped rows: group by projectCode + classificação
  const groupedRows = useMemo(() => {
    const groups = new Map();
    for (const r of rows) {
      const pc = r.user?.projectCode || "";
      const cl = r.classificacao;
      const key = `${pc}|||${cl}`;
      if (!groups.has(key)) groups.set(key, { projectCode: pc, classificacao: cl, rows: [], monthHourTotals: months.map(() => 0), monthValTotals: months.map(() => 0) });
      const g = groups.get(key);
      g.rows.push(r);
      r.monthHours.forEach((h, i) => { g.monthHourTotals[i] = r1(g.monthHourTotals[i] + h); });
      r.monthValues.forEach((v, i) => { g.monthValTotals[i] = r1(g.monthValTotals[i] + v); });
    }
    return [...groups.values()].sort((a, b) => {
      const pa = a.projectCode || "\uffff", pb = b.projectCode || "\uffff";
      if (pa !== pb) return pa.localeCompare(pb, "pt-BR");
      return a.classificacao.localeCompare(b.classificacao, "pt-BR");
    });
  }, [rows, months]);

  /* snapshot rows — reconstruct the same shape as `rows` from stored snapshot data */
  const snapshotDisplayRows = useMemo(() => {
    if (!estimativaSnapshot?.rows) return [];
    return estimativaSnapshot.rows.map(r => {
      const monthHours = months.map(mo => r.monthHours?.[mo.ps.slice(0, 7)] ?? 0);
      const monthValues = months.map(mo => r.monthValues?.[mo.ps.slice(0, 7)] ?? 0);
      return {
        id: r.id,
        user: {
          displayName: r.name,
          sapId: r.sapId || null,
          projectCode: r.projectCode || null,
          contract: r.contract || null,
          status: r.status || null,
        },
        userSquads: r.squad ? r.squad.split("; ").filter(Boolean).map(s => ({ id: s, label: s })) : [],
        classificacao: r.classificacao || "—",
        csrRate: r.csrRate || 0,
        monthHours,
        monthValues,
        total: r.total ?? r1(monthHours.reduce((a, v) => a + v, 0)),
        totalValue: r.totalValue ?? r2(monthValues.reduce((a, v) => a + v, 0)),
      };
    });
  }, [estimativaSnapshot, months]); // eslint-disable-line

  /* filtered snapshot rows — applies usersFiltered to snapshot for período encerrado */
  const filteredSnapshotDisplayRows = useMemo(() => {
    if (!snapshotDisplayRows.length) return snapshotDisplayRows;
    const filteredIds = new Set(usersFiltered.map(u => u.id || u.uid));
    return snapshotDisplayRows.filter(r => filteredIds.has(r.id));
  }, [snapshotDisplayRows, usersFiltered]);

  /* snapshot column totals — based on filtered snapshot rows */
  const snapshotColTotals = useMemo(() => {
    if (!filteredSnapshotDisplayRows.length) return null;
    const tots = months.map((_, i) => r1(filteredSnapshotDisplayRows.reduce((a, r) => a + (r.monthHours[i] || 0), 0)));
    const grand = r1(tots.reduce((a, v) => a + v, 0));
    const totVals = months.map((_, i) => r2(filteredSnapshotDisplayRows.reduce((a, r) => a + (r.monthValues[i] || 0), 0)));
    const grandVal = r2(totVals.reduce((a, v) => a + v, 0));
    return { tots, grand, totVals, grandVal };
  }, [filteredSnapshotDisplayRows, months]);

  /* previous period snapshot rows — for future-period navigation (Rule 2) */
  const prevSnapshotDisplayRows = useMemo(() => {
    if (!prevEstimativaSnapshot?.rows) return [];
    return prevEstimativaSnapshot.rows.map(r => {
      const monthHours = months.map(mo => r.monthHours?.[mo.ps.slice(0, 7)] ?? 0);
      const monthValues = months.map(mo => r.monthValues?.[mo.ps.slice(0, 7)] ?? 0);
      return {
        id: r.id,
        user: { displayName: r.name, sapId: r.sapId || null, projectCode: r.projectCode || null, contract: r.contract || null, status: r.status || null },
        userSquads: r.squad ? r.squad.split("; ").filter(Boolean).map(s => ({ id: s, label: s })) : [],
        classificacao: r.classificacao || "—",
        csrRate: r.csrRate || 0,
        monthHours,
        monthValues,
        total: r.total ?? r1(monthHours.reduce((a, v) => a + v, 0)),
        totalValue: r.totalValue ?? r2(monthValues.reduce((a, v) => a + v, 0)),
      };
    });
  }, [prevEstimativaSnapshot, months]); // eslint-disable-line

  /* estab rows — always computed as useMemo so RESUMO always reflects saved CSR + hours + projectCode overrides */
  const rowsEstab = useMemo(() => {
    return rows.map((r) => {
      const monthHoursE = months.map((mo, idx) => {
        const mk = mo.ps.slice(0, 7);
        return horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[idx];
      });
      const effCsr = csrEstabOverrides[r.id] ?? r.csrRate;
      const monthValuesE = monthHoursE.map(h => Math.round((h * effCsr) * 100) / 100);
      // Apply project code override for grouping in RESUMO
      const overridePc = projectCodeEstabOverrides[r.id];
      const updatedUser = overridePc !== undefined ? { ...r.user, projectCode: overridePc || r.user?.projectCode } : r.user;
      return { ...r, user: updatedUser, monthHours: monthHoursE, monthValues: monthValuesE, total: Math.round(monthHoursE.reduce((a, v) => a + v, 0) * 10) / 10, totalValue: Math.round(monthValuesE.reduce((a, v) => a + v, 0) * 100) / 100, csrRate: effCsr };
    });
  }, [rows, months, horaEstabOverrides, csrEstabOverrides, projectCodeEstabOverrides]);

  const hasFilters = searchTerm || selSquads.size > 0 || selStatuses.size > 0 || selContracts.size > 0 || selFoundations.size > 0 || selProjectCodes.size > 0;
  function clearAll() { setSearchTerm(""); setSelSquads(new Set()); setSelStatuses(new Set()); setSelContracts(new Set()); setSelFoundations(new Set()); setSelProjectCodes(new Set()); }

  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function calcNetLine(gross, taxRate) { return gross < 0 ? gross : Math.round(gross * (1 - taxRate / 100) * 100) / 100; }
  function numVal(s) { return parseFloat(String(s || "0").replace(",", ".")) || 0; }

  /* Compute and save aggregated RESUMO snapshot — requires HORA+EXPENSES+RECEITA snapshots */
  const handleSaveResumoSnapshot = async () => {
    if (!projectCodeOptions.length) return;
    setResumoSnapshotSaving(true);
    try {
      const userName = auth?.currentUser?.displayName || auth?.currentUser?.email || "Usuário";
      // Build per-project aggregated data (same logic as exportFullXlsx RESUMO sheet)
      const projectsData = {};
      let consolidatedCost = {}, consolidatedRev = {};
      months.forEach(mo => { consolidatedCost[mo.ps.slice(0,7)] = 0; consolidatedRev[mo.ps.slice(0,7)] = 0; });

      for (const code of projectCodeOptions) {
        const expData = exportExpenses[code];
        const revData = exportRevenue[code];
        const taxRate = revData?.taxRate ?? 5.65;
        const monthCost = {}, monthRevNet = {}, monthMargin = {};
        months.forEach(({ ps }) => {
          const mk = ps.slice(0, 7);
          const peopleCost = r2(rows.filter(r => r.user?.projectCode === code).reduce((s, r2v) => s + (r2v.monthValues[months.findIndex(m => m.ps.slice(0,7) === mk)] || 0), 0));
          const expCost = r2(!expData?.categories ? 0 : DEFAULT_CATEGORIES.reduce((s, cat) => {
            const fields = expData.categories[cat.name] || {};
            return s + Object.values(fields).reduce((fs, f) => fs + numVal(f?.values?.[mk]), 0);
          }, 0));
          const totalC = r2(peopleCost + expCost);
          const revNet = r2(!revData?.fields ? 0 : REVENUE_FIELDS.reduce((s, f) => s + calcNetLine(numVal(revData.fields[f.key]?.values?.[mk]), taxRate), 0));
          monthCost[mk] = totalC;
          monthRevNet[mk] = revNet;
          monthMargin[mk] = revNet !== 0 ? r2(((revNet - totalC) / revNet) * 100) : null;
          consolidatedCost[mk] = r2((consolidatedCost[mk] || 0) + totalC);
          consolidatedRev[mk] = r2((consolidatedRev[mk] || 0) + revNet);
        });
        const sumC = r2(Object.values(monthCost).reduce((a, v) => a + v, 0));
        const sumR = r2(Object.values(monthRevNet).reduce((a, v) => a + v, 0));
        projectsData[code] = { monthCost, monthRevNet, monthMargin, totalCost: sumC, totalRevNet: sumR, totalMargin: sumR !== 0 ? r2(((sumR - sumC) / sumR) * 100) : null };
      }
      const sumCC = r2(Object.values(consolidatedCost).reduce((a, v) => a + v, 0));
      const sumCR = r2(Object.values(consolidatedRev).reduce((a, v) => a + v, 0));
      await saveResumoSnapshot(startMonth, {
        months: months.map(mo => ({ ps: mo.ps, label: mo.label })),
        projectCodes: projectCodeOptions,
        projects: projectsData,
        consolidated: { monthCost: consolidatedCost, monthRevNet: consolidatedRev, totalCost: sumCC, totalRevNet: sumCR, totalMargin: sumCR !== 0 ? r2(((sumCR - sumCC) / sumCR) * 100) : null },
      }, userName);
    } catch (e) { console.error(e); }
    finally { setResumoSnapshotSaving(false); }
  };

  const handleSaveExpensesSnapshot = async () => {
    if (!projectCodeOptions.length) return;
    setExpensesSnapshotSaving(true);
    try {
      const userName = auth?.currentUser?.displayName || auth?.currentUser?.email || "Usuário";
      // Read COMPLETE raw data directly from Firestore (not merged/trimmed to 6 months)
      // This prevents cross-period contamination when overlapping months are edited.
      const { getDoc, doc: firestoreDoc } = await import('firebase/firestore');
      const encodeId = (code) => code.replace(/\//g, "_").replace(/\s+/g, "-");
      const rawData = {};
      for (const code of projectCodeOptions) {
        const snap = await getDoc(firestoreDoc(db, 'financeiro_expenses', encodeId(code)));
        rawData[code] = snap.exists() ? snap.data() : mergeWithDefaults(null, code, months);
      }
      await saveExpensesSnapshot(startMonth, rawData, userName);
    } catch (e) { console.error(e); }
    finally { setExpensesSnapshotSaving(false); }
  };

  const handleSaveReceitaSnapshot = async () => {
    if (!projectCodeOptions.length) return;
    setReceitaSnapshotSaving(true);
    try {
      const userName = auth?.currentUser?.displayName || auth?.currentUser?.email || "Usuário";
      // Read COMPLETE raw data directly from Firestore (not merged/trimmed to 6 months)
      // This prevents cross-period contamination when overlapping months are edited.
      const { getDoc, doc: firestoreDoc } = await import('firebase/firestore');
      const encodeId = (code) => code.replace(/\//g, "_").replace(/\s+/g, "-");
      const rawData = {};
      for (const code of projectCodeOptions) {
        const snap = await getDoc(firestoreDoc(db, 'financeiro_receita', encodeId(code)));
        rawData[code] = snap.exists() ? snap.data() : mergeRevenueWithDefaults(null, code, months);
      }
      await saveReceitaSnapshot(startMonth, rawData, userName);
    } catch (e) { console.error(e); }
    finally { setReceitaSnapshotSaving(false); }
  };

  const handleSaveEstimativaSnapshot = async () => {
    if (!rows.length) return;
    setEstimativaSnapshotSaving(true);
    try {
      const userName = auth?.currentUser?.displayName || auth?.currentUser?.email || "Usuário";
      const snapshotRows = rows.map(r => {
        const effCsrSnap = csrEstimaOverrides[r.id] ?? r.csrRate;
        const monthHoursObj = Object.fromEntries(months.map((mo, i) => [mo.ps.slice(0, 7), r.monthHours[i]]));
        const monthValuesObj = Object.fromEntries(months.map((mo, i) => [mo.ps.slice(0, 7), r2(r.monthHours[i] * effCsrSnap)]));
        const totalH = r.total;
        const totalV = r2(months.reduce((s, mo, i) => s + r2(r.monthHours[i] * effCsrSnap), 0));
        return {
          id: r.id,
          name: getUserLabel(r.user),
          sapId: r.user?.sapId || null,
          projectCode: r.user?.projectCode || null,
          squad: r.userSquads?.map(s => s.label).join("; ") || null,
          contract: r.user?.contract || null,
          status: r.user?.status || null,
          classificacao: r.classificacao,
          csrRate: effCsrSnap,
          monthHours: monthHoursObj,
          monthValues: monthValuesObj,
          total: totalH,
          totalValue: totalV,
        };
      });
      await saveEstimativaSnapshot(startMonth, {
        rows: snapshotRows,
        months: months.map(mo => ({ ps: mo.ps, pe: mo.pe, label: mo.label, year: mo.year, month: mo.month })),
        colTotals: { tots: colTotals.tots, grand: colTotals.grand, totVals: colTotals.totVals, grandVal: colTotals.grandVal },
      }, userName);
    } catch (e) { console.error(e); }
    finally { setEstimativaSnapshotSaving(false); }
  };

  function exportXlsx() {
    const dateStr = new Date().toISOString().slice(0, 10);
    const dataRows = rows.map((r) => {
      const row = {
        "Membro": getUserLabel(r.user),
        "Cód. SAP": r.user?.sapId || "—",
        "Cód. Projeto": r.user?.projectCode || "—",
        "Squad(s)": r.userSquads.map((s) => s.label).join("; ") || "—",
        "Contrato": r.user?.contract || "—",
        "Classificação": r.classificacao,
      };
      months.forEach(({ label }, i) => { row[label] = r.monthHours[i]; });
      months.forEach(({ ps, label }, i) => { const mk = ps.slice(0, 7); row[`${label} [Estab]`] = horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[i]; });
      row["TOTAL"] = r.total;
      row["TOTAL [Estab]"] = months.reduce((acc, { ps }, i) => { const mk = ps.slice(0, 7); return acc + (horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[i]); }, 0);
      months.forEach(({ ps, label }) => { const mk = ps.slice(0, 7); row[`${label} HE-Estima`] = horaAdicionaisEstima[r.id]?.[mk]?.he ?? 0; row[`${label} HN-Estima`] = horaAdicionaisEstima[r.id]?.[mk]?.hn ?? 0; row[`${label} HE-Estab`] = horaAdicionaisEstab[r.id]?.[mk]?.he ?? 0; row[`${label} HN-Estab`] = horaAdicionaisEstab[r.id]?.[mk]?.hn ?? 0; });
      row["TOTAL HE-Estima"] = months.reduce((acc, { ps }) => acc + (horaAdicionaisEstima[r.id]?.[ps.slice(0,7)]?.he ?? 0), 0);
      row["TOTAL HN-Estima"] = months.reduce((acc, { ps }) => acc + (horaAdicionaisEstima[r.id]?.[ps.slice(0,7)]?.hn ?? 0), 0);
      row["TOTAL HE-Estab"] = months.reduce((acc, { ps }) => acc + (horaAdicionaisEstab[r.id]?.[ps.slice(0,7)]?.he ?? 0), 0);
      row["TOTAL HN-Estab"] = months.reduce((acc, { ps }) => acc + (horaAdicionaisEstab[r.id]?.[ps.slice(0,7)]?.hn ?? 0), 0);
      return row;
    });
    const totRow = { "Membro": `TOTAL (${rows.length} membros)`, "Cód. Projeto": "", "Squad(s)": "", "Contrato": "", "Classificação": "" };
    months.forEach(({ label }, i) => { totRow[label] = colTotals.tots[i]; });
    months.forEach(({ ps, label }, i) => { const mk = ps.slice(0, 7); totRow[`${label} [Estab]`] = rows.reduce((acc, r) => acc + (horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[i]), 0); });
    totRow["TOTAL"] = colTotals.grand;
    totRow["TOTAL [Estab]"] = months.reduce((acc, { ps }, i) => { const mk = ps.slice(0, 7); return acc + rows.reduce((s, r) => s + (horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[i]), 0); }, 0);
    dataRows.push(totRow);
    const ws = XLSX.utils.json_to_sheet(dataRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Custo");
    ws["!cols"] = Object.keys(dataRows[0] || {}).map((k) => ({ wch: Math.max(k.length, ...dataRows.map((r) => String(r[k] ?? "").length), 8) }));
    XLSX.writeFile(wb, `financeiro_custo_${dateStr}.xlsx`);
  }

  async function exportFullXlsx() {
    setExportLoading(true);
    try {
      const wb = XLSX.utils.book_new();
      const dateStr = new Date().toISOString().slice(0, 10);

      // ── Sheet 1: HORA ──
      const horaRows = rows.map((r) => {
        const row = {
          "Membro": getUserLabel(r.user),
          "Cód. SAP": r.user?.sapId || "",
          "Status": r.user?.status || "",
          "Cód. Projeto": r.user?.projectCode || "",
          "Squad(s)": r.userSquads.map((s) => s.label).join("; "),
          "Contrato": r.user?.contract || "",
          "Classificação": r.classificacao,
          "CSR (R$/h)": r.csrRate,
        };
        months.forEach(({ label }, i) => {
          row[`${label} (h)`] = r.monthHours[i];
          row[`${label} (R$)`] = r.monthValues[i];
        });
        months.forEach(({ ps, label }, i) => {
          const mk = ps.slice(0, 7);
          const eh = horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[i];
          row[`${label} [Estab](h)`] = eh;
          row[`${label} [Estab](R$)`] = r1(eh * r.csrRate);
        });
        row["TOTAL (h)"] = r.total;
        row["TOTAL (R$)"] = r.totalValue;
        const estabTotalH = r1(months.reduce((acc, { ps }, i) => { const mk = ps.slice(0, 7); return acc + (horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[i]); }, 0));
        row["TOTAL [Estab](h)"] = estabTotalH;
        row["TOTAL [Estab](R$)"] = r1(estabTotalH * r.csrRate);
        return row;
      });
      // Totals row
      const horaTot = { "Membro": "TOTAL", "Cód. SAP": "", "Status": "", "Cód. Projeto": "", "Squad(s)": "", "Contrato": "", "Classificação": "", "CSR (R$/h)": "" };
      months.forEach(({ ps, label }, i) => {
        const mk = ps.slice(0, 7);
        horaTot[`${label} (h)`] = colTotals.tots[i];
        horaTot[`${label} (R$)`] = colTotals.totVals[i];
        horaTot[`${label} [Estab](h)`] = rows.reduce((acc, r) => acc + (horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[i]), 0);
        horaTot[`${label} [Estab](R$)`] = r1(rows.reduce((acc, r) => { const eh = horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[i]; return acc + r1(eh * r.csrRate); }, 0));
      });
      horaTot["TOTAL (h)"] = colTotals.grand;
      horaTot["TOTAL (R$)"] = colTotals.grandVal;
      horaTot["TOTAL [Estab](h)"] = r1(months.reduce((acc, { ps }, i) => { const mk = ps.slice(0, 7); return acc + rows.reduce((s, r) => s + (horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[i]), 0); }, 0));
      horaTot["TOTAL [Estab](R$)"] = r1(rows.reduce((acc, r) => { const eh = r1(months.reduce((a, { ps }, i) => { const mk = ps.slice(0, 7); return a + (horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[i]); }, 0)); return acc + r1(eh * r.csrRate); }, 0));
      horaRows.push(horaTot);
      const wsHora = XLSX.utils.json_to_sheet(horaRows);
      wsHora["!cols"] = Object.keys(horaRows[0] || {}).map((k) => ({ wch: Math.max(k.length, 10) }));
      XLSX.utils.book_append_sheet(wb, wsHora, "HORA");

      // ── Sheet 2: EXPENSES ──
      const expRows = [];
      for (const code of projectCodeOptions) {
        const expData = exportExpenses[code];
        for (const cat of DEFAULT_CATEGORIES) {
          const fields = expData?.categories?.[cat.name] || {};
          for (const [, f] of Object.entries(fields)) {
            const row = { "Cód. Projeto": code, "Categoria": cat.name, "Descrição": f.label || "" };
            let total = 0;
            months.forEach(({ ps, label }) => {
              const mk = ps.slice(0, 7);
              const v = numVal(f?.values?.[mk]);
              row[label] = v;
              total += v;
            });
            row["TOTAL"] = r2(total);
            expRows.push(row);
          }
        }
      }
      if (expRows.length > 0) {
        const wsExp = XLSX.utils.json_to_sheet(expRows);
        wsExp["!cols"] = Object.keys(expRows[0] || {}).map((k) => ({ wch: Math.max(k.length, 12) }));
        XLSX.utils.book_append_sheet(wb, wsExp, "EXPENSES");
      }

      // ── Sheet 3: RECEITA ──
      const recRows = [];
      for (const code of projectCodeOptions) {
        const revData = exportRevenue[code];
        const taxRate = revData?.taxRate ?? 5.65;
        for (const f of REVENUE_FIELDS) {
          const fieldData = revData?.fields?.[f.key];
          const row = { "Cód. Projeto": code, "Imposto%": taxRate, "Descrição": fieldData?.label || f.key };
          let totalGross = 0, totalNet = 0;
          months.forEach(({ ps, label }) => {
            const mk = ps.slice(0, 7);
            const gross = numVal(fieldData?.values?.[mk]);
            const net = calcNetLine(gross, taxRate);
            row[`${label} Gross`] = gross;
            row[`${label} Net`] = net;
            totalGross += gross;
            totalNet += net;
          });
          row["TOTAL Gross"] = r2(totalGross);
          row["TOTAL Net"] = r2(totalNet);
          recRows.push(row);
        }
      }
      if (recRows.length > 0) {
        const wsRec = XLSX.utils.json_to_sheet(recRows);
        wsRec["!cols"] = Object.keys(recRows[0] || {}).map((k) => ({ wch: Math.max(k.length, 12) }));
        XLSX.utils.book_append_sheet(wb, wsRec, "RECEITA");
      }

      // ── Sheet 4: RESUMO ──
      // Respects resumoMode: "estimativa" | "estabilizacao" | "comparativo"

      // Load estab expenses/revenue when needed
      let exportExpensesEstab = {};
      let exportRevenueEstab = {};
      if (resumoMode === "estabilizacao" || resumoMode === "comparativo") {
        const estabExpArr = await Promise.all(
          projectCodeOptions.map(async (code) => {
            const saved = await loadExpensesEstab(code);
            return [code, mergeWithDefaults(saved, code, months)];
          })
        );
        exportExpensesEstab = Object.fromEntries(estabExpArr);
        const estabRevArr = await Promise.all(
          projectCodeOptions.map(async (code) => {
            const { loadRevenueEstab: lre } = await import("../services/financeiroExpensesService");
            const saved = await lre(code);
            return [code, mergeRevenueWithDefaults(saved, code, months)];
          })
        );
        exportRevenueEstab = Object.fromEntries(estabRevArr);
      }

      const resRows = [];
      const fmtPctXlsx = (v) => v !== null && v !== "" ? `${parseFloat(v).toFixed(2)}%` : "";

      // Helper: build cost/rev data for one mode (estimativa or estabilizacao)
      // expOverride / revOverride: per-project expenses/revenue maps for this mode
      const buildResumoForMode = (modeRows, modeHoraAdicionais, expOverride, revOverride) => {
        const allCost = months.map(() => 0);
        const allRev = months.map(() => 0);
        const perProject = {};
        for (const code of projectCodeOptions) {
          const expData = (expOverride || exportExpenses)[code];
          const revData = (revOverride || exportRevenue)[code];
          const taxRate = revData?.taxRate ?? 5.65;
          const peopleCost = months.map((_, i) => r2(modeRows.filter(r => r.user?.projectCode === code).reduce((s, r) => s + (r.monthValues[i] || 0), 0)));
          const hehnCost = months.map((mo) => {
            const mk = mo.ps.slice(0, 7);
            return r2(modeRows.filter(r => (r.user?.projectCode || "__SEM__") === code).reduce((s, r) => {
              const he = modeHoraAdicionais[r.id]?.[mk]?.he || 0;
              const hn = modeHoraAdicionais[r.id]?.[mk]?.hn || 0;
              return s + r2((he + hn) * r.csrRate);
            }, 0));
          });
          const expCost = months.map(({ ps }) => {
            const mk = ps.slice(0, 7);
            if (!expData?.categories) return 0;
            const catSum = r2(DEFAULT_CATEGORIES.reduce((s, cat) => {
              const fields = expData.categories[cat.name] || {};
              return s + Object.values(fields).reduce((fs, f) => fs + numVal(f?.values?.[mk]), 0);
            }, 0));
            const detailSum = expData?.actualLineDetail?.length
              ? expData.actualLineDetail.reduce((s, row) => s + (row.values?.[mk] || 0), 0)
              : 0;
            return r2(catSum + detailSum);
          });
          const totalCost = months.map((_, i) => r2(peopleCost[i] + hehnCost[i] + expCost[i]));
          const revNet = months.map(({ ps }) => {
            const mk = ps.slice(0, 7);
            if (!revData?.fields) return 0;
            return r2(REVENUE_FIELDS.reduce((s, f) => s + calcNetLine(numVal(revData.fields[f.key]?.values?.[mk]), taxRate), 0));
          });
          totalCost.forEach((v, i) => { allCost[i] = r2(allCost[i] + v); });
          revNet.forEach((v, i) => { allRev[i] = r2(allRev[i] + v); });
          perProject[code] = { totalCost, revNet };
        }
        return { perProject, allCost, allRev };
      };

      if (resumoMode === "comparativo") {
        // Comparativo: show Estima vs Estab side by side
        const estima = buildResumoForMode(rows, horaAdicionaisEstima, exportExpenses, exportRevenue);
        const estab = buildResumoForMode(rowsEstab, horaAdicionaisEstab, exportExpensesEstab, exportRevenueEstab);
        for (const code of projectCodeOptions) {
          const ec = estima.perProject[code];
          const sc = estab.perProject[code];
          const costRow = { "Cód. Projeto": code, "Linha": "Custo" };
          const revRow = { "Cód. Projeto": code, "Linha": "Receita Net" };
          const marRow = { "Cód. Projeto": code, "Linha": "% Margem" };
          let sumCE = 0, sumRE = 0, sumCS = 0, sumRS = 0;
          months.forEach(({ label }, i) => {
            costRow[`${label} [Estima]`] = ec.totalCost[i]; sumCE += ec.totalCost[i];
            costRow[`${label} [Estab]`] = sc.totalCost[i]; sumCS += sc.totalCost[i];
            revRow[`${label} [Estima]`] = ec.revNet[i]; sumRE += ec.revNet[i];
            revRow[`${label} [Estab]`] = sc.revNet[i]; sumRS += sc.revNet[i];
            const mE = ec.revNet[i] !== 0 ? ((ec.revNet[i] - ec.totalCost[i]) / ec.revNet[i]) * 100 : null;
            const mS = sc.revNet[i] !== 0 ? ((sc.revNet[i] - sc.totalCost[i]) / sc.revNet[i]) * 100 : null;
            marRow[`${label} [Estima]`] = fmtPctXlsx(mE);
            marRow[`${label} [Estab]`] = fmtPctXlsx(mS);
          });
          costRow["TOTAL [Estima]"] = r2(sumCE); costRow["TOTAL [Estab]"] = r2(sumCS);
          revRow["TOTAL [Estima]"] = r2(sumRE); revRow["TOTAL [Estab]"] = r2(sumRS);
          marRow["TOTAL [Estima]"] = fmtPctXlsx(sumRE !== 0 ? ((sumRE - sumCE) / sumRE * 100) : null);
          marRow["TOTAL [Estab]"] = fmtPctXlsx(sumRS !== 0 ? ((sumRS - sumCS) / sumRS * 100) : null);
          resRows.push(costRow, revRow, marRow);
        }
        // Consolidated
        resRows.push({ "Cód. Projeto": "", "Linha": "" });
        const consCostRow = { "Cód. Projeto": "CONSOLIDADO", "Linha": "Custo Total" };
        const consRevRow = { "Cód. Projeto": "CONSOLIDADO", "Linha": "Receita Net Total" };
        const consMarRow = { "Cód. Projeto": "CONSOLIDADO", "Linha": "% Margem Consolidada" };
        let gcE = 0, grE = 0, gcS = 0, grS = 0;
        months.forEach(({ label }, i) => {
          consCostRow[`${label} [Estima]`] = estima.allCost[i]; gcE += estima.allCost[i];
          consCostRow[`${label} [Estab]`] = estab.allCost[i]; gcS += estab.allCost[i];
          consRevRow[`${label} [Estima]`] = estima.allRev[i]; grE += estima.allRev[i];
          consRevRow[`${label} [Estab]`] = estab.allRev[i]; grS += estab.allRev[i];
          const mE = estima.allRev[i] !== 0 ? ((estima.allRev[i] - estima.allCost[i]) / estima.allRev[i]) * 100 : null;
          const mS = estab.allRev[i] !== 0 ? ((estab.allRev[i] - estab.allCost[i]) / estab.allRev[i]) * 100 : null;
          consMarRow[`${label} [Estima]`] = fmtPctXlsx(mE);
          consMarRow[`${label} [Estab]`] = fmtPctXlsx(mS);
        });
        consCostRow["TOTAL [Estima]"] = r2(gcE); consCostRow["TOTAL [Estab]"] = r2(gcS);
        consRevRow["TOTAL [Estima]"] = r2(grE); consRevRow["TOTAL [Estab]"] = r2(grS);
        consMarRow["TOTAL [Estima]"] = fmtPctXlsx(grE !== 0 ? ((grE - gcE) / grE * 100) : null);
        consMarRow["TOTAL [Estab]"] = fmtPctXlsx(grS !== 0 ? ((grS - gcS) / grS * 100) : null);
        resRows.push(consCostRow, consRevRow, consMarRow);
      } else {
        // Estimativa or Estabilizacao: single-mode export
        const modeRows = resumoMode === "estabilizacao" ? rowsEstab : rows;
        const modeHoraAdicionais = resumoMode === "estabilizacao" ? horaAdicionaisEstab : horaAdicionaisEstima;
        const modeExpenses = resumoMode === "estabilizacao" ? exportExpensesEstab : exportExpenses;
        const modeRevenue = resumoMode === "estabilizacao" ? exportRevenueEstab : exportRevenue;
        const { perProject, allCost, allRev } = buildResumoForMode(modeRows, modeHoraAdicionais, modeExpenses, modeRevenue);
        const allCostByMonth = allCost;
        const allRevByMonth = allRev;

        for (const code of projectCodeOptions) {
          const { totalCost, revNet } = perProject[code];
          const costRow = { "Cód. Projeto": code, "Linha": "Custo" };
          const revRow = { "Cód. Projeto": code, "Linha": "Receita Net" };
          const marRow = { "Cód. Projeto": code, "Linha": "% Margem" };
          let sumC = 0, sumR = 0;
          months.forEach(({ label }, i) => {
            costRow[label] = totalCost[i]; sumC += totalCost[i];
            revRow[label] = revNet[i]; sumR += revNet[i];
            const m = revNet[i] !== 0 ? ((revNet[i] - totalCost[i]) / revNet[i]) * 100 : null;
            marRow[label] = fmtPctXlsx(m);
          });
          costRow["TOTAL"] = r2(sumC);
          revRow["TOTAL"] = r2(sumR);
          marRow["TOTAL"] = fmtPctXlsx(sumR !== 0 ? ((sumR - sumC) / sumR * 100) : null);
          resRows.push(costRow, revRow, marRow);
        }

        // Consolidated section
        const grandCostC = r2(allCostByMonth.reduce((s, v) => s + v, 0));
        const grandRevC = r2(allRevByMonth.reduce((s, v) => s + v, 0));
        resRows.push({ "Cód. Projeto": "", "Linha": "" });
        const consCostRow2 = { "Cód. Projeto": "CONSOLIDADO", "Linha": "Custo Total" };
        const consRevRow2 = { "Cód. Projeto": "CONSOLIDADO", "Linha": "Receita Net Total" };
        const consMarRow2 = { "Cód. Projeto": "CONSOLIDADO", "Linha": "% Margem Consolidada" };
        months.forEach(({ label }, i) => {
          consCostRow2[label] = allCostByMonth[i];
          consRevRow2[label] = allRevByMonth[i];
          const m = allRevByMonth[i] !== 0 ? ((allRevByMonth[i] - allCostByMonth[i]) / allRevByMonth[i]) * 100 : null;
          consMarRow2[label] = fmtPctXlsx(m);
        });
        consCostRow2["TOTAL"] = grandCostC;
        consRevRow2["TOTAL"] = grandRevC;
        consMarRow2["TOTAL"] = fmtPctXlsx(grandRevC !== 0 ? ((grandRevC - grandCostC) / grandRevC * 100) : null);
        resRows.push(consCostRow2, consRevRow2, consMarRow2);
      }

      if (resRows.length > 0) {
        const wsRes = XLSX.utils.json_to_sheet(resRows);
        wsRes["!cols"] = Object.keys(resRows[0] || {}).map((k) => ({ wch: Math.max(k.length, 12) }));
        XLSX.utils.book_append_sheet(wb, wsRes, "RESUMO");
      }

      XLSX.writeFile(wb, `financeiro_completo_${dateStr}.xlsx`);
    } finally {
      setExportLoading(false);
    }
  }

  if (loadingUsers) return <div className="view-content" style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 200 }}><div className="spinner" /></div>;

  return (
    <div className="view-content" style={{ display: "flex", flexDirection: "column", gap: 24 }}>

      {/* ── STICKY HEADER ── */}
      <div className="team-sticky-header">
        <div className="welcome-banner" style={{ marginBottom: 12 }}>
          <Text as="h1" size="6" weight="bold">Financeiro</Text>
          <Text size="1" style={{ color: "var(--gray-9)", marginTop: 4, display: "block" }}>
            {rows.length} membro{rows.length !== 1 ? "s" : ""} · projeção 6 meses
          </Text>
        </div>

        <Card size="2" style={{ borderBottom: "none", boxShadow: "none" }}>
          <Flex mb="2" align="center" gap="2" wrap="wrap">
            {/* Filter icon-only toggle — compact, top-left of search row */}
            <button type="button" title={filtersCollapsed ? "Mostrar filtros" : "Ocultar filtros"} onClick={() => setFiltersCollapsed((v) => !v)}
              style={{ flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", width: 32, height: 32, borderRadius: 8, border: filtersCollapsed ? "1px solid var(--indigo-7)" : "1px solid var(--gray-5)", background: filtersCollapsed ? "var(--indigo-3)" : (hasFilters ? "var(--amber-3)" : "var(--gray-2)"), color: filtersCollapsed ? "var(--indigo-11)" : (hasFilters ? "var(--amber-11)" : "var(--gray-9)"), cursor: "pointer", transition: "all 0.15s", position: "relative" }}>
              <Filter size={14} />
              {hasFilters && <span style={{ position: "absolute", top: -3, right: -3, width: 8, height: 8, borderRadius: "50%", background: "var(--red-9)", border: "1px solid var(--gray-1)" }} />}
            </button>
            <TextField.Root placeholder="Pesquisar por nome ou id..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} style={{ flex: "1 1 220px" }} />
            {hasFilters && <button type="button" onClick={clearAll} style={{ padding: "5px 14px", borderRadius: 999, fontSize: 12, fontWeight: 700, border: "1px solid var(--red-7)", background: "var(--red-3)", color: "var(--red-11)", cursor: "pointer", whiteSpace: "nowrap", letterSpacing: "0.04em" }}>✕ Limpar</button>}
          </Flex>

          <div style={{ overflow: "hidden", maxHeight: filtersCollapsed ? "0" : "600px", opacity: filtersCollapsed ? 0 : 1, transition: "max-height 0.25s ease, opacity 0.2s ease", pointerEvents: filtersCollapsed ? "none" : undefined }}>
            <Flex mb="2" align="center" gap="3" wrap="wrap">
              <Flex align="center" gap="2" wrap="wrap">
                <Text size="1" weight="bold" style={{ textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--gray-10)" }}>STATUS</Text>
                {(STATUS_OPTIONS || []).map((opt) => <button key={opt} type="button" onClick={() => makeToggle(setSelStatuses)(opt)} style={tagStyle(selStatuses.has(opt), "green")}>{opt.toUpperCase()}</button>)}
                {selStatuses.size > 0 && <button type="button" onClick={() => setSelStatuses(new Set())} style={clearStyle}>✕</button>}
              </Flex>
              <div style={{ width: 1, height: 20, background: "var(--gray-5)", flexShrink: 0 }} />
              <Flex align="center" gap="1" style={{ color: "var(--gray-10)" }}><Filter size={13} /><Text size="1" weight="bold" style={{ textTransform: "uppercase", letterSpacing: "0.06em" }}>SQUAD</Text></Flex>
              {squadsSorted.map((sq) => <button key={sq.id} type="button" onClick={() => makeToggle(setSelSquads)(sq.id)} style={tagStyle(selSquads.has(sq.id), "cyan")}>{(sq.name || sq.key || sq.sigla || "").toUpperCase()}</button>)}
              {selSquads.size > 0 && <button type="button" onClick={() => setSelSquads(new Set())} style={clearStyle}>✕</button>}
            </Flex>
            <Flex mb="1" align="center" gap="3" wrap="wrap">
              <Flex align="center" gap="2" wrap="wrap">
                <Text size="1" weight="bold" style={{ textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--gray-10)" }}>CONTRATO</Text>
                {(CONTRATO_OPTIONS || []).map((opt) => <button key={opt} type="button" onClick={() => makeToggle(setSelContracts)(opt)} style={tagStyle(selContracts.has(opt), "iris")}>{opt.toUpperCase()}</button>)}
                {selContracts.size > 0 && <button type="button" onClick={() => setSelContracts(new Set())} style={clearStyle}>✕</button>}
              </Flex>
              <div style={{ width: 1, height: 20, background: "var(--gray-5)", flexShrink: 0 }} />
              <Flex align="center" gap="1" style={{ color: "var(--gray-10)" }}><Filter size={13} /><Text size="1" weight="bold" style={{ textTransform: "uppercase", letterSpacing: "0.06em" }}>FOUNDATION</Text></Flex>
              {(FOUNDATION_OPTIONS || []).map((opt) => <button key={opt} type="button" onClick={() => makeToggle(setSelFoundations)(opt)} style={tagStyle(selFoundations.has(opt), "violet")}>{opt.toUpperCase()}</button>)}
              {selFoundations.size > 0 && <button type="button" onClick={() => setSelFoundations(new Set())} style={clearStyle}>✕</button>}
            </Flex>
            <Flex mb="1" align="center" gap="3" wrap="wrap">
              <Flex align="center" gap="2" wrap="wrap">
                <Text size="1" weight="bold" style={{ textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--gray-10)" }}>CÓD. PROJETO</Text>
                <button type="button" onClick={() => makeToggle(setSelProjectCodes)("__SEM_CODIGO__")} style={tagStyle(selProjectCodes.has("__SEM_CODIGO__"), "tomato")}>SEM CÓDIGO</button>
                {projectCodeOptions.map((code) => <button key={code} type="button" onClick={() => makeToggle(setSelProjectCodes)(code)} style={tagStyle(selProjectCodes.has(code), "amber")}>{code.toUpperCase()}</button>)}
                {selProjectCodes.size > 0 && <button type="button" onClick={() => setSelProjectCodes(new Set())} style={clearStyle}>✕</button>}
              </Flex>
            </Flex>
          </div>
        </Card>
      </div>

      {/* ── USER DETAILS MODAL ── */}
      {selectedUser && (
        <UserDetailsModal
          open={!!selectedUser}
          onOpenChange={(v) => { if (!v) setSelectedUser(null); }}
          user={selectedUser}
        />
      )}

      {/* ── PASSWORD MODAL ── */}
      {showPasswordModal && (
        <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,0.65)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "var(--color-panel-solid)", border: "1px solid var(--gray-6)", borderRadius: 14, padding: 28, width: 360, display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "var(--gray-12)" }}>
              {passwordAction === "close" ? "🔒 Fechar Controle Financeiro" : "🔓 Abrir Controle Financeiro"}
            </div>
            <div style={{ fontSize: 12, color: "var(--gray-9)" }}>
              {passwordAction === "close"
                ? "Ao fechar, as horas projetadas serão salvas como snapshot e todas as abas ficarão em modo leitura."
                : "Informe a senha para reabrir o controle financeiro para edição."}
            </div>
            <input
              type="password"
              autoFocus
              value={passwordInput}
              onChange={(e) => { setPasswordInput(e.target.value); setPasswordError(""); }}
              onKeyDown={(e) => e.key === "Enter" && handlePasswordConfirm()}
              placeholder="Senha..."
              style={{ padding: "8px 12px", borderRadius: 7, border: `1px solid ${passwordError ? "var(--red-7)" : "var(--gray-6)"}`, background: "var(--gray-2)", color: "var(--gray-12)", fontSize: 14, outline: "none" }}
            />
            {passwordError && <div style={{ fontSize: 12, color: "var(--red-11)", marginTop: -8 }}>{passwordError}</div>}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" onClick={() => { setShowPasswordModal(false); setPasswordInput(""); setPasswordError(""); }} style={{ padding: "7px 16px", borderRadius: 7, border: "1px solid var(--gray-6)", background: "var(--gray-3)", color: "var(--gray-11)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Cancelar</button>
              <button type="button" onClick={handlePasswordConfirm} disabled={passwordLoading} style={{ padding: "7px 20px", borderRadius: 7, border: "none", background: passwordAction === "close" ? "var(--red-9)" : "var(--green-9)", color: "#fff", fontSize: 13, fontWeight: 700, cursor: passwordLoading ? "not-allowed" : "pointer", opacity: passwordLoading ? 0.7 : 1 }}>
                {passwordLoading ? "Aguarde…" : passwordAction === "close" ? "Fechar" : "Abrir"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── GLOBAL EXPORT + CONTROL ── */}
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {isClosed && closedMeta && (
            <span style={{ fontSize: 11, color: "var(--red-11)", fontWeight: 600 }}>
              🔒 Fechado por {closedMeta.closedBy || "—"}
            </span>
          )}
          <button type="button" onClick={() => { setPasswordAction(isClosed ? "open" : "close"); setPasswordInput(""); setPasswordError(""); setShowPasswordModal(true); }}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: 7, fontSize: 12, fontWeight: 700, border: `1px solid ${isClosed ? "var(--green-7)" : "var(--red-7)"}`, background: isClosed ? "var(--green-3)" : "var(--red-3)", color: isClosed ? "var(--green-11)" : "var(--red-11)", cursor: "pointer", letterSpacing: "0.04em", transition: "all 0.15s" }}>
            {isClosed ? "🔓 Abrir Controle" : "🔒 Fechar Controle"}
          </button>
          <button type="button" onClick={exportFullXlsx} disabled={exportLoading} style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "7px 16px", borderRadius: 7, fontSize: 12, fontWeight: 700, border: "1px solid var(--indigo-7)", background: exportLoading ? "var(--gray-3)" : "var(--indigo-3)", color: exportLoading ? "var(--gray-9)" : "var(--indigo-11)", cursor: exportLoading ? "not-allowed" : "pointer", letterSpacing: "0.04em", transition: "all 0.15s" }}>
            <Download size={14} />
            {exportLoading ? "Gerando…" : "⬇ Exportar Relatório Completo (XLSX)"}
          </button>
        </div>
      </div>

      {/* ── MONTH RANGE SELECTOR (global — applies to all tabs) ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <label style={{ fontSize: 12, fontWeight: 600, color: "var(--gray-10)", whiteSpace: "nowrap" }}>Início do período (6 meses):</label>
        <input
          type="month"
          value={startMonth}
          onChange={(e) => setStartMonth(e.target.value)}
          style={{ padding: "5px 10px", fontSize: 13, borderRadius: 6, border: "1px solid var(--indigo-6)", background: "var(--indigo-2)", color: "var(--gray-12)", outline: "none", cursor: "pointer" }}
        />
        {!(startMonth < todayYM() && estimativaSnapshotMeta) && (
          <button
            type="button"
            title="Limpa o cache de configurações de capacidade e recarrega do Firestore (use quando o Team Capacity foi atualizado)"
            onClick={() => setConfigsVersion(v => v + 1)}
            disabled={loadingConfigs}
            style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700, border: "1px solid var(--gray-6)", background: "var(--gray-2)", color: "var(--gray-10)", cursor: loadingConfigs ? "not-allowed" : "pointer", opacity: loadingConfigs ? 0.6 : 1, whiteSpace: "nowrap" }}
          >
            🔄 Recarregar
          </button>
        )}
        {loadingConfigs && <span style={{ fontSize: 11, color: "var(--amber-11)" }}>Carregando…</span>}
      </div>

      {/* ── TAB BAR ── */}
      <div style={{ display: "flex", gap: 8, padding: "12px 0 0 0", borderBottom: "1px solid var(--gray-5)" }}>
        {[
          { id: "resumo", label: "RESUMO", dot: null },
          { id: "custo", label: "HORA", dot: "var(--red-9)" },
          { id: "expenses", label: "EXPENSES", dot: "var(--red-9)" },
          { id: "receita", label: "RECEITA", dot: "var(--green-9)" },
          { id: "termos", label: "📄 TERMOS", dot: null },
          { id: "wip", label: "📊 WIP", dot: null },
          ...(canViewLog ? [{ id: "log", label: "📋 LOG", dot: null }] : []),
        ].map((tab) => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{ padding: "10px 16px", fontSize: 13, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", background: "transparent", color: activeTab === tab.id ? "var(--indigo-11)" : "var(--gray-10)", border: "none", borderBottom: activeTab === tab.id ? "2px solid var(--indigo-11)" : "2px solid transparent", cursor: "pointer", transition: "all 0.15s", display: "inline-flex", alignItems: "center", gap: 6 }}>
            {tab.dot && <span style={{ width: 7, height: 7, borderRadius: "50%", background: tab.dot, flexShrink: 0 }} />}
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── RESUMO TAB ── */}
      {activeTab === "resumo" && (() => {
        const rowsForResumo = resumoMode === "estabilizacao" ? rowsEstab : rows;
        // Gate: all 3 snapshots must exist before RESUMO snapshot can be saved
        const allSnapshotsReady = !!(estimativaSnapshotMeta && expensesSnapshotMeta && receitaSnapshotMeta);
        return (
          <>
            {/* Mode toggle */}
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: "var(--gray-9)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Visão:</span>
              {["estimativa", "estabilizacao", "comparativo"].map(m => (
                <button key={m} type="button" onClick={() => setResumoMode(m)}
                  style={{ padding: "4px 14px", borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: "pointer", border: `1px solid ${resumoMode === m ? (m === "estabilizacao" ? "rgba(16,185,129,0.6)" : m === "comparativo" ? "rgba(99,102,241,0.7)" : "var(--indigo-7)") : "var(--gray-6)"}`, background: resumoMode === m ? (m === "estabilizacao" ? "rgba(16,185,129,0.15)" : m === "comparativo" ? "rgba(99,102,241,0.15)" : "var(--indigo-2)") : "transparent", color: resumoMode === m ? (m === "estabilizacao" ? "#34d399" : m === "comparativo" ? "#818cf8" : "var(--indigo-11)") : "var(--gray-11)", transition: "all 0.15s" }}>
                  {m === "estimativa" ? "📋 Estimativa" : m === "estabilizacao" ? "📊 Estabilização" : "⚖️ Comparativo"}
                </button>
              ))}
            </div>
            {/* Snapshot bar — only for estimativa mode */}
            {resumoMode === "estimativa" && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", background: "rgba(99,102,241,0.06)", borderRadius: 8, border: "1px solid rgba(99,102,241,0.2)", flexWrap: "wrap" }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: "var(--indigo-11)", textTransform: "uppercase", letterSpacing: "0.07em", whiteSpace: "nowrap" }}>📸 Snapshot Resumo</span>
                {resumoSnapshotMeta ? (
                  <span style={{ fontSize: 11, color: "var(--gray-8)", whiteSpace: "nowrap" }}>
                    Salvo em <strong style={{ color: "var(--gray-11)" }}>{resumoSnapshotMeta.capturedAt?.toDate ? resumoSnapshotMeta.capturedAt.toDate().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : resumoSnapshotMeta.capturedAt?.seconds ? new Date(resumoSnapshotMeta.capturedAt.seconds * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—"}</strong> por <strong style={{ color: "var(--indigo-11)" }}>{resumoSnapshotMeta.capturedBy || "—"}</strong>
                  </span>
                ) : (
                  <span style={{ fontSize: 11, color: "var(--gray-7)", fontStyle: "italic" }}>Nenhum snapshot salvo para este período</span>
                )}
                {!allSnapshotsReady && (
                  <span style={{ fontSize: 10, fontWeight: 700, color: "var(--amber-11)", background: "var(--amber-2)", border: "1px solid var(--amber-6)", padding: "2px 8px", borderRadius: 999, whiteSpace: "nowrap" }}>
                    ⚠ Requer snapshots de HORA{!estimativaSnapshotMeta ? " ✗" : " ✓"} · EXPENSES{!expensesSnapshotMeta ? " ✗" : " ✓"} · RECEITA{!receitaSnapshotMeta ? " ✗" : " ✓"}
                  </span>
                )}
                <button type="button" onClick={handleSaveResumoSnapshot}
                  disabled={resumoSnapshotSaving || !allSnapshotsReady}
                  title={!allSnapshotsReady ? "Salve os snapshots de HORA, EXPENSES e RECEITA antes de salvar o RESUMO" : (isClosed ? "Controle fechado — salva estado atual como snapshot corretivo" : undefined)}
                  style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 14px", borderRadius: 7, fontSize: 11, fontWeight: 700, border: `1px solid ${!allSnapshotsReady ? "var(--gray-5)" : isClosed ? "var(--amber-7)" : "var(--indigo-7)"}`, background: resumoSnapshotSaving ? "var(--gray-3)" : !allSnapshotsReady ? "var(--gray-2)" : (isClosed ? "var(--amber-3)" : "var(--indigo-3)"), color: resumoSnapshotSaving || !allSnapshotsReady ? "var(--gray-8)" : (isClosed ? "var(--amber-11)" : "var(--indigo-11)"), cursor: (resumoSnapshotSaving || !allSnapshotsReady) ? "not-allowed" : "pointer", opacity: (resumoSnapshotSaving || !allSnapshotsReady) ? 0.6 : 1, transition: "all 0.15s", whiteSpace: "nowrap" }}>
                  {resumoSnapshotSaving ? "Salvando…" : resumoSnapshotMeta ? "🔄 Atualizar Snapshot" : "📸 Salvar Snapshot"}
                </button>
              </div>
            )}
            <FinanceiroResumo
              rows={rowsForResumo}
              rowsEstab={rowsEstab}
              months={months}
              projectCodeOptions={projectCodeOptions}
              readOnly={isClosed}
              mode={resumoMode}
              horaAdicionais={resumoMode === "estabilizacao" ? horaAdicionaisEstab : horaAdicionaisEstima}
              horaAdicionaisEstab={horaAdicionaisEstab}
            />
          </>
        );
      })()}

      {/* ── EXPENSES TAB ── */}
      {activeTab === "expenses" && (
        <>
          {/* Mode toggle */}
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--gray-9)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Visão:</span>
            {["estimativa", "estabilizacao", "comparativo"].map(m => (
              <button key={m} type="button" onClick={() => setExpensesMode(m)}
                style={{ padding: "4px 14px", borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: "pointer", border: `1px solid ${expensesMode === m ? (m === "estabilizacao" ? "rgba(16,185,129,0.6)" : m === "comparativo" ? "rgba(99,102,241,0.7)" : "var(--indigo-7)") : "var(--gray-6)"}`, background: expensesMode === m ? (m === "estabilizacao" ? "rgba(16,185,129,0.15)" : m === "comparativo" ? "rgba(99,102,241,0.15)" : "var(--indigo-2)") : "transparent", color: expensesMode === m ? (m === "estabilizacao" ? "#34d399" : m === "comparativo" ? "#818cf8" : "var(--indigo-11)") : "var(--gray-11)", transition: "all 0.15s" }}>
                {m === "estimativa" ? "📋 Estimativa" : m === "estabilizacao" ? "📊 Estabilização" : "⚖️ Comparativo"}
              </button>
            ))}
          </div>
          {/* Snapshot bar — only for estimativa mode */}
          {expensesMode === "estimativa" && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", background: "rgba(249,115,22,0.06)", borderRadius: 8, border: "1px solid rgba(249,115,22,0.2)", flexWrap: "wrap" }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: "var(--orange-11)", textTransform: "uppercase", letterSpacing: "0.07em", whiteSpace: "nowrap" }}>📸 Snapshot</span>
              {/* Live/Histórico toggle — hidden for período encerrado */}
              {expensesSnapshotMeta && !(startMonth < todayYM() && expensesSnapshotMeta) && (
                <div style={{ display: "flex", borderRadius: 6, border: "1px solid var(--gray-6)", overflow: "hidden" }}>
                  <button type="button" onClick={() => setExpensesSubMode("live")} style={{ padding: "4px 12px", fontSize: 11, fontWeight: 700, border: "none", cursor: "pointer", background: expensesSubMode === "live" ? "var(--orange-9)" : "var(--gray-2)", color: expensesSubMode === "live" ? "white" : "var(--gray-10)", transition: "all 0.15s", whiteSpace: "nowrap" }}>📋 Live</button>
                  <button type="button" onClick={() => setExpensesSubMode("snapshot")} style={{ padding: "4px 12px", fontSize: 11, fontWeight: 700, border: "none", cursor: "pointer", background: expensesSubMode === "snapshot" ? "var(--orange-9)" : "var(--gray-2)", color: expensesSubMode === "snapshot" ? "white" : "var(--gray-10)", transition: "all 0.15s", whiteSpace: "nowrap" }}>📸 Histórico</button>
                </div>
              )}
              {expensesSnapshotMeta ? (
                <span style={{ fontSize: 11, color: "var(--gray-8)", whiteSpace: "nowrap" }}>
                  Salvo em <strong style={{ color: "var(--gray-11)" }}>{expensesSnapshotMeta.capturedAt?.toDate ? expensesSnapshotMeta.capturedAt.toDate().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : expensesSnapshotMeta.capturedAt?.seconds ? new Date(expensesSnapshotMeta.capturedAt.seconds * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—"}</strong> por <strong style={{ color: "var(--orange-11)" }}>{expensesSnapshotMeta.capturedBy || "—"}</strong>
                </span>
              ) : (
                <span style={{ fontSize: 11, color: "var(--gray-7)", fontStyle: "italic" }}>Nenhum snapshot salvo para este período</span>
              )}
              {expensesSubMode === "snapshot" && !(startMonth < todayYM() && expensesSnapshotMeta) && <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "rgba(249,115,22,0.2)", border: "1px solid rgba(249,115,22,0.5)", color: "var(--orange-11)", whiteSpace: "nowrap" }}>🕐 VISUALIZANDO SNAPSHOT</span>}
              {/* Past period with existing snapshot = locked (same as HORA logic) */}
              {startMonth < todayYM() && expensesSnapshotMeta ? (
                <span style={{ marginLeft: "auto", fontSize: 10, fontWeight: 700, color: "var(--gray-9)", background: "var(--gray-3)", border: "1px solid var(--gray-5)", padding: "3px 10px", borderRadius: 999, whiteSpace: "nowrap" }}>🔒 Período encerrado</span>
              ) : (
                <button type="button" onClick={handleSaveExpensesSnapshot} disabled={expensesSnapshotSaving}
                  title={isClosed ? "Controle fechado — salva estado atual como snapshot corretivo" : undefined}
                  style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 14px", borderRadius: 7, fontSize: 11, fontWeight: 700, border: `1px solid ${isClosed ? "var(--amber-7)" : "var(--orange-7)"}`, background: expensesSnapshotSaving ? "var(--gray-3)" : (isClosed ? "var(--amber-3)" : "var(--orange-3)"), color: expensesSnapshotSaving ? "var(--gray-9)" : (isClosed ? "var(--amber-11)" : "var(--orange-11)"), cursor: expensesSnapshotSaving ? "not-allowed" : "pointer", opacity: expensesSnapshotSaving ? 0.7 : 1, transition: "all 0.15s", whiteSpace: "nowrap" }}>
                  {expensesSnapshotSaving ? "Salvando…" : expensesSnapshotMeta ? "🔄 Atualizar Snapshot" : "📸 Salvar Snapshot"}
                </button>
              )}
            </div>
          )}
          <FinanceiroExpenses
            projectCodes={projectCodeOptions}
            months={months}
            readOnly={isClosed || expensesSubMode === "snapshot"}
            mode={expensesMode}
            snapshotData={expensesMode === "estimativa" && expensesSubMode === "snapshot" ? (expensesSnapshot?.allData || null) : null}
          />
        </>
      )}

      {/* ── RECEITA TAB ── */}
      {activeTab === "receita" && (
        <>
          {/* Mode toggle */}
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--gray-9)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Visão:</span>
            {["estimativa", "estabilizacao", "comparativo"].map(m => (
              <button key={m} type="button" onClick={() => setReceitaMode(m)}
                style={{ padding: "4px 14px", borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: "pointer", border: `1px solid ${receitaMode === m ? (m === "estabilizacao" ? "rgba(16,185,129,0.6)" : m === "comparativo" ? "rgba(99,102,241,0.7)" : "var(--indigo-7)") : "var(--gray-6)"}`, background: receitaMode === m ? (m === "estabilizacao" ? "rgba(16,185,129,0.15)" : m === "comparativo" ? "rgba(99,102,241,0.15)" : "var(--indigo-2)") : "transparent", color: receitaMode === m ? (m === "estabilizacao" ? "#34d399" : m === "comparativo" ? "#818cf8" : "var(--indigo-11)") : "var(--gray-11)", transition: "all 0.15s" }}>
                {m === "estimativa" ? "📋 Estimativa" : m === "estabilizacao" ? "📊 Estabilização" : "⚖️ Comparativo"}
              </button>
            ))}
          </div>
          {/* Snapshot bar — only for estimativa mode */}
          {receitaMode === "estimativa" && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", background: "rgba(16,185,129,0.06)", borderRadius: 8, border: "1px solid rgba(16,185,129,0.2)", flexWrap: "wrap" }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: "var(--green-11)", textTransform: "uppercase", letterSpacing: "0.07em", whiteSpace: "nowrap" }}>📸 Snapshot</span>
              {/* Live/Histórico toggle — hidden for período encerrado */}
              {receitaSnapshotMeta && !(startMonth < todayYM() && receitaSnapshotMeta) && (
                <div style={{ display: "flex", borderRadius: 6, border: "1px solid var(--gray-6)", overflow: "hidden" }}>
                  <button type="button" onClick={() => setReceitaSubMode("live")} style={{ padding: "4px 12px", fontSize: 11, fontWeight: 700, border: "none", cursor: "pointer", background: receitaSubMode === "live" ? "var(--green-9)" : "var(--gray-2)", color: receitaSubMode === "live" ? "white" : "var(--gray-10)", transition: "all 0.15s", whiteSpace: "nowrap" }}>📋 Live</button>
                  <button type="button" onClick={() => setReceitaSubMode("snapshot")} style={{ padding: "4px 12px", fontSize: 11, fontWeight: 700, border: "none", cursor: "pointer", background: receitaSubMode === "snapshot" ? "var(--green-9)" : "var(--gray-2)", color: receitaSubMode === "snapshot" ? "white" : "var(--gray-10)", transition: "all 0.15s", whiteSpace: "nowrap" }}>📸 Histórico</button>
                </div>
              )}
              {receitaSnapshotMeta ? (
                <span style={{ fontSize: 11, color: "var(--gray-8)", whiteSpace: "nowrap" }}>
                  Salvo em <strong style={{ color: "var(--gray-11)" }}>{receitaSnapshotMeta.capturedAt?.toDate ? receitaSnapshotMeta.capturedAt.toDate().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : receitaSnapshotMeta.capturedAt?.seconds ? new Date(receitaSnapshotMeta.capturedAt.seconds * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—"}</strong> por <strong style={{ color: "var(--green-11)" }}>{receitaSnapshotMeta.capturedBy || "—"}</strong>
                </span>
              ) : (
                <span style={{ fontSize: 11, color: "var(--gray-7)", fontStyle: "italic" }}>Nenhum snapshot salvo para este período</span>
              )}
              {receitaSubMode === "snapshot" && !(startMonth < todayYM() && receitaSnapshotMeta) && <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "rgba(16,185,129,0.2)", border: "1px solid rgba(16,185,129,0.5)", color: "var(--green-11)", whiteSpace: "nowrap" }}>🕐 VISUALIZANDO SNAPSHOT</span>}
              {/* Past period with existing snapshot = locked (same as HORA logic) */}
              {startMonth < todayYM() && receitaSnapshotMeta ? (
                <span style={{ marginLeft: "auto", fontSize: 10, fontWeight: 700, color: "var(--gray-9)", background: "var(--gray-3)", border: "1px solid var(--gray-5)", padding: "3px 10px", borderRadius: 999, whiteSpace: "nowrap" }}>🔒 Período encerrado</span>
              ) : (
                <button type="button" onClick={handleSaveReceitaSnapshot} disabled={receitaSnapshotSaving}
                  title={isClosed ? "Controle fechado — salva estado atual como snapshot corretivo" : undefined}
                  style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 14px", borderRadius: 7, fontSize: 11, fontWeight: 700, border: `1px solid ${isClosed ? "var(--amber-7)" : "var(--green-7)"}`, background: receitaSnapshotSaving ? "var(--gray-3)" : (isClosed ? "var(--amber-3)" : "var(--green-3)"), color: receitaSnapshotSaving ? "var(--gray-9)" : (isClosed ? "var(--amber-11)" : "var(--green-11)"), cursor: receitaSnapshotSaving ? "not-allowed" : "pointer", opacity: receitaSnapshotSaving ? 0.7 : 1, transition: "all 0.15s", whiteSpace: "nowrap" }}>
                  {receitaSnapshotSaving ? "Salvando…" : receitaSnapshotMeta ? "🔄 Atualizar Snapshot" : "📸 Salvar Snapshot"}
                </button>
              )}
            </div>
          )}
          <FinanceiroReceita
            projectCodes={projectCodeOptions}
            months={months}
            readOnly={isClosed || receitaSubMode === "snapshot"}
            mode={receitaMode}
            snapshotData={receitaMode === "estimativa" && receitaSubMode === "snapshot" ? (receitaSnapshot?.allData || null) : null}
          />
        </>
      )}

      {/* ── LOG TAB ── */}
      {activeTab === "log" && (() => {
        const TAB_COLORS = { HORA: "#38bdf8", EXPENSES: "#f97316", RECEITA: "#4ade80" };
        const ACTION_LABELS = {
          save_hora_estab: "Estabilização de Horas",
          save_hora_adicionais: "HE/HN Adicionais",
          save_hora_comparativo: "Comparativo (Obs.)",
          save_expenses: "Expenses (Estimativa)",
          save_expenses_estab: "Expenses (Estabilização)",
          save_revenue: "Receita (Estimativa)",
          save_revenue_estab: "Receita (Estabilização)",
        };
        const fmtTs = (ts) => {
          if (!ts) return "—";
          const d = ts?.toDate ? ts.toDate() : (ts?.seconds ? new Date(ts.seconds * 1000) : new Date(ts));
          return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
        };
        const filtered = changelogTabFilter
          ? changelogEntries.filter((e) => e.tab === changelogTabFilter)
          : changelogEntries;
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Header + filters */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--gray-12)" }}>📋 Log de Mudanças — Financeiro</span>
              <span style={{ fontSize: 11, color: "var(--gray-8)" }}>{filtered.length} registro(s)</span>
              <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                {[null, "HORA", "EXPENSES", "RECEITA"].map((tab) => (
                  <button key={tab ?? "todos"} type="button" onClick={() => setChangelogTabFilter(tab)}
                    style={{ padding: "4px 12px", borderRadius: 999, fontSize: 11, fontWeight: 700, cursor: "pointer", border: changelogTabFilter === tab ? `1px solid ${TAB_COLORS[tab] || "var(--indigo-7)"}` : "1px solid var(--gray-6)", background: changelogTabFilter === tab ? `${TAB_COLORS[tab] || "var(--indigo-9)"}22` : "transparent", color: changelogTabFilter === tab ? (TAB_COLORS[tab] || "var(--indigo-11)") : "var(--gray-10)", transition: "all 0.15s" }}>
                    {tab ?? "Todos"}
                  </button>
                ))}
              </div>
            </div>
            {/* Table */}
            <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid var(--gray-4)" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
                <thead>
                  <tr>
                    <th style={{ ...B, textAlign: "left", width: 140 }}>DATA/HORA</th>
                    <th style={{ ...B, textAlign: "left", width: 90 }}>ABA</th>
                    <th style={{ ...B, textAlign: "left" }}>AÇÃO</th>
                    <th style={{ ...B, textAlign: "left", width: 120 }}>CÓD. PROJETO</th>
                    <th style={{ ...B, textAlign: "left", width: 110 }}>PERÍODO</th>
                    <th style={{ ...B, textAlign: "left" }}>DETALHES</th>
                    <th style={{ ...B, textAlign: "left", width: 140 }}>DE</th>
                    <th style={{ ...B, textAlign: "left", width: 140 }}>PARA</th>
                    <th style={{ ...B, textAlign: "left", width: 170 }}>USUÁRIO</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 && (
                    <tr><td colSpan={7} style={{ ...TDL, padding: 32, textAlign: "center", color: "var(--gray-7)" }}>Nenhum registro encontrado.</td></tr>
                  )}
                  {filtered.map((entry, i) => {
                    const tabColor = TAB_COLORS[entry.tab] || "var(--gray-9)";
                    return (
                      <tr key={entry.id} style={{ background: i % 2 === 0 ? undefined : "var(--gray-1)" }}>
                        <td style={{ ...TDL, fontSize: 11, color: "var(--gray-9)", whiteSpace: "nowrap" }}>{fmtTs(entry.changedAt)}</td>
                        <td style={{ ...TDL }}>
                          <span style={{ fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: `${tabColor}22`, border: `1px solid ${tabColor}66`, color: tabColor, whiteSpace: "nowrap" }}>
                            {entry.tab || "—"}
                          </span>
                        </td>
                        <td style={{ ...TDL, fontSize: 12 }}>{ACTION_LABELS[entry.action] || entry.action || "—"}</td>
                        <td style={{ ...TDL }}>
                          {entry.projectCode
                            ? <span style={{ fontSize: 11, fontWeight: 700, color: "var(--amber-11)", background: "var(--amber-3)", border: "1px solid var(--amber-7)", borderRadius: 6, padding: "1px 6px" }}>{entry.projectCode}</span>
                            : <span style={{ color: "var(--gray-7)", fontSize: 11 }}>—</span>}
                        </td>
                        <td style={{ ...TDL, fontSize: 11, color: "var(--gray-9)", fontFamily: "monospace" }}>{entry.periodo || "—"}</td>
                        <td style={{ ...TDL, fontSize: 11, color: "var(--gray-10)", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis" }} title={entry.details}>{entry.details || "—"}</td>
                        <td style={{ ...TDL, maxWidth: 140 }}>
                          {entry.oldValue != null && entry.oldValue !== ""
                            ? <span style={{ fontSize: 11, fontWeight: 600, color: "#f87171", background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.3)", borderRadius: 5, padding: "1px 7px", display: "inline-block", maxWidth: 130, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={String(entry.oldValue)}>{String(entry.oldValue)}</span>
                            : <span style={{ color: "var(--gray-6)", fontSize: 11 }}>—</span>}
                        </td>
                        <td style={{ ...TDL, maxWidth: 140 }}>
                          {entry.newValue != null && entry.newValue !== ""
                            ? <span style={{ fontSize: 11, fontWeight: 600, color: "#4ade80", background: "rgba(74,222,128,0.1)", border: "1px solid rgba(74,222,128,0.3)", borderRadius: 5, padding: "1px 7px", display: "inline-block", maxWidth: 130, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={String(entry.newValue)}>{String(entry.newValue)}</span>
                            : <span style={{ color: "var(--gray-6)", fontSize: 11 }}>—</span>}
                        </td>
                        <td style={{ ...TDL }}>
                          <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--gray-12)" }}>{entry.changedBy || "—"}</span>
                            {entry.changedByEmail && entry.changedByEmail !== entry.changedBy && (
                              <span style={{ fontSize: 10, color: "var(--gray-8)" }}>{entry.changedByEmail}</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* ── WIP TAB ── */}
      {activeTab === "wip" && (
        <FinanceiroWip
          projectCodes={projectCodeOptions}
          months={months}
          startMonth={startMonth}
        />
      )}

      {/* ── TERMOS TAB ── */}
      {activeTab === "termos" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Sub-tab bar */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              { id: "gerenciar",  label: "📋 GERENCIAR TERMOS", color: "var(--indigo-9)", escopoKey: null },
              { id: "demanda",    label: "DEMANDAS",             color: "#3b82f6",          escopoKey: "DEMANDA" },
              { id: "fast",       label: "⚡ DEMANDAS FAST",      color: "#f59e0b",          escopoKey: "DEMANDA FAST" },
              { id: "catalogo",   label: "CATÁLOGO",             color: "#a855f7",          escopoKey: "CATALOGO" },
              { id: "alocacoes",  label: "👥 ALOCAÇÕES",         color: "#10b981",          escopoKey: null },
            ].map(sub => {
              const active = termosSubTab === sub.id;
              return (
                <button key={sub.id} type="button" onClick={() => setTermosSubTab(sub.id)}
                  style={{
                    padding: "8px 18px", borderRadius: 8, fontSize: 12, fontWeight: 700,
                    letterSpacing: "0.05em", cursor: "pointer", transition: "all 0.15s",
                    border: active ? `1.5px solid ${sub.color}` : "1.5px solid var(--gray-5)",
                    background: active ? `${sub.color}22` : "var(--gray-2)",
                    color: active ? sub.color : "var(--gray-10)",
                    boxShadow: active ? `0 0 0 2px ${sub.color}33` : "none",
                  }}>
                  {sub.label}
                </button>
              );
            })}
          </div>

          {/* Sub-tab content */}
          {termosSubTab === "gerenciar"  && <FinanceiroTermos />}
          {termosSubTab === "demanda"    && <FinanceiroHorasEvolutivos escopoFilter="DEMANDA" hideFilters={["dataAtividade","dataEncerramento","resolution"]} showStatusFilter={true} showCicloFilter={true} compactAvanco={true} colOrder={["termoFaturamento","dataInicioHml","pacote","status","avanco","squad","sistemaImpactado","estimativaTotal","fatPct","fatFaturadas","fatAFaturar"]} />}
          {termosSubTab === "fast"       && (() => {
            const now = new Date();
            const pm = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
            const py = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
            const pad = n => String(n).padStart(2, "0");
            const pFirst = `${py}-${pad(pm + 1)}-01`;
            const pLast  = `${py}-${pad(pm + 1)}-${pad(new Date(py, pm + 1, 0).getDate())}`;
            return (
              <FinanceiroHorasEvolutivos
                escopoFilter="DEMANDA FAST"
                hideIssueType={true}
                hideFilters={["dataAtividade"]}
                showContratoFilter={true}
                showStatusFilter={true}
                excludeIssueTypes={["[System] Incidente", "Incidente", "[System] Incident"]}
                defaultFilters={{
                  encerrDe: pFirst,
                  encerrAte: pLast,
                  statusFilter: ["Fechada"],
                  excludeResolutions: ["Cancelado pelo Solicitante"],
                }}
                colOrder={["termoFaturamento","status","resolution","demandaFast","dataEncerramento","plHrsFast","grupoSolucionador"]}
              />
            );
          })()}
          {termosSubTab === "catalogo"   && (() => {
            const now = new Date();
            const pm = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
            const py = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
            const pad = n => String(n).padStart(2, "0");
            const pFirst = `${py}-${pad(pm + 1)}-01`;
            const pLast  = `${py}-${pad(pm + 1)}-${pad(new Date(py, pm + 1, 0).getDate())}`;
            return (
              <FinanceiroHorasEvolutivos
                escopoFilter="CATALOGO"
                hideIssueType={true}
                hideFilters={["dataEncerramento"]}
                showStatusFilter={true}
                defaultFilters={{
                  ativDe: pFirst,
                  ativAte: pLast,
                  statusFilter: ["Aguardando Revisão Horas", "Horas Reprovadas", "Aguardando Aprovação Horas", "Horas Aprovadas"],
                  grupoAprovFilter: ["Aprovador Horas - EIC", "Aprovador Horas - ETS", "Aprovador Horas - EITS", "Aprovador Horas - EII"],
                }}
                showGrupoAprovFilter={true}
                colOrder={["termoFaturamento","status","resolution","dataAtividade","tempoEsforco","reporter","squad"]}
              />
            );
          })()}
          {termosSubTab === "alocacoes"  && <FinanceiroAlocacoes />}
        </div>
      )}

      {/* ── CUSTO TAB content — kept mounted with CSS to preserve BI uploaded data across tab navigation ── */}
      <div style={{ display: activeTab !== "custo" ? "none" : "flex", flexDirection: "column", gap: 16 }}>

      {/* ── HORA TABLE CONTROLS (view mode + export + mode toggle) ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        {/* Mode toggle */}
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: "var(--gray-9)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Visão:</span>
          {["estimativa", "estabilizacao", "comparativo", "comparativo-bi", "capacity"].map(m => (
            <button key={m} type="button" onClick={() => setHoraMode(m)}
              style={{ padding: "4px 14px", borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: "pointer", border: `1px solid ${horaMode === m ? (m === "estabilizacao" ? "rgba(16,185,129,0.6)" : m === "comparativo" ? "rgba(99,102,241,0.7)" : m === "comparativo-bi" ? "rgba(251,146,60,0.7)" : m === "capacity" ? "rgba(74,222,128,0.7)" : "var(--indigo-7)") : "var(--gray-6)"}`, background: horaMode === m ? (m === "estabilizacao" ? "rgba(16,185,129,0.15)" : m === "comparativo" ? "rgba(99,102,241,0.15)" : m === "comparativo-bi" ? "rgba(251,146,60,0.15)" : m === "capacity" ? "rgba(74,222,128,0.15)" : "var(--indigo-2)") : "transparent", color: horaMode === m ? (m === "estabilizacao" ? "#34d399" : m === "comparativo" ? "#818cf8" : m === "comparativo-bi" ? "#fb923c" : m === "capacity" ? "#4ade80" : "var(--indigo-11)") : "var(--gray-11)", transition: "all 0.15s" }}>
              {m === "estimativa" ? "📋 Estimativa" : m === "estabilizacao" ? "📊 Estabilização" : m === "comparativo" ? "⚖️ Comparativo" : m === "comparativo-bi" ? "📊 Comparativo BI" : "🏋️ Capacity"}
            </button>
          ))}
          {horaMode === "estabilizacao" && horaEstabMeta?.savedAt && (
            <span style={{ fontSize: 10, color: "var(--gray-8)", marginLeft: 4 }}>
              Salvo em {horaEstabMeta.savedAt?.toDate ? horaEstabMeta.savedAt.toDate().toLocaleDateString("pt-BR") : "—"} por {horaEstabMeta.savedBy || "—"}
            </span>
          )}
        </div>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
          {/* Salvar CSR Estimativa */}
          {horaMode === "estimativa" && csrEstimaDirty && startMonth === todayYM() && (
            <button type="button" disabled={csrEstimaSaving} onClick={async () => {
              setCsrEstimaSaving(true);
              try {
                const userName = (await import("../firebase")).auth?.currentUser?.displayName || (await import("../firebase")).auth?.currentUser?.email || "Usuário";
                await saveEstimaCSR(startMonth, csrEstimaOverrides, userName);
                setCsrEstimaDirty(false);
              } catch(e) { console.error(e); }
              finally { setCsrEstimaSaving(false); }
            }}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 14px", borderRadius: 7, fontSize: 12, fontWeight: 700, border: "none", background: "rgba(99,102,241,0.9)", color: "white", cursor: csrEstimaSaving ? "not-allowed" : "pointer", opacity: csrEstimaSaving ? 0.7 : 1 }}>
              {csrEstimaSaving ? "Salvando…" : "💾 Salvar CSR"}
            </button>
          )}
          {/* Salvar Estabilização de HORA */}
          {horaMode === "estabilizacao" && horaEstabDirty && !isClosed && (
            <button type="button" disabled={horaEstabSaving} onClick={async () => {
              setHoraEstabSaving(true);
              try {
                const userName = (await import("../firebase")).auth?.currentUser?.displayName || (await import("../firebase")).auth?.currentUser?.email || "Usuário";
                await saveHoraEstab(startMonth, horaEstabOverrides, userName, csrEstabOverrides, projectCodeEstabOverrides);
                setHoraEstabDirty(false);
              } catch(e) { console.error(e); }
              finally { setHoraEstabSaving(false); }
            }}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 14px", borderRadius: 7, fontSize: 12, fontWeight: 700, border: "none", background: "rgba(16,185,129,0.9)", color: "white", cursor: horaEstabSaving ? "not-allowed" : "pointer", opacity: horaEstabSaving ? 0.7 : 1 }}>
              {horaEstabSaving ? "Salvando…" : "💾 Salvar Estabilização"}
            </button>
          )}
          <div style={{ display: "flex", borderRadius: 7, border: "1px solid var(--gray-6)", overflow: "hidden" }}>
            <button type="button" onClick={() => setViewMode("horas")} style={{ padding: "5px 14px", fontSize: 12, fontWeight: 700, border: "none", cursor: "pointer", background: viewMode === "horas" ? "var(--indigo-9)" : "var(--gray-2)", color: viewMode === "horas" ? "white" : "var(--gray-10)", transition: "all 0.15s", letterSpacing: "0.04em" }}>Horas</button>
            <button type="button" onClick={() => setViewMode("valor")} style={{ padding: "5px 14px", fontSize: 12, fontWeight: 700, border: "none", cursor: "pointer", background: viewMode === "valor" ? "var(--green-9)" : "var(--gray-2)", color: viewMode === "valor" ? "white" : "var(--gray-10)", transition: "all 0.15s", letterSpacing: "0.04em" }}>R$</button>
          </div>
          <button type="button" onClick={() => setFilterHEHN(v => !v)} title="Filtrar apenas membros com HE ou HN preenchido"
            style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 12px", borderRadius: 7, fontSize: 11, fontWeight: 700, border: filterHEHN ? "1px solid rgba(251,146,60,0.9)" : "1px solid var(--gray-6)", background: filterHEHN ? "rgba(251,146,60,0.2)" : "var(--gray-2)", color: filterHEHN ? "#fb923c" : "var(--gray-10)", cursor: "pointer", letterSpacing: "0.04em", transition: "all 0.15s" }}>
            🔍 HE/HN
          </button>
          <button type="button" onClick={() => setShowAdicionais(v => !v)} title="Habilitar linhas de Hora Extra e Hora Noturna"
            style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 12px", borderRadius: 7, fontSize: 11, fontWeight: 700, border: showAdicionais ? "1px solid rgba(251,146,60,0.7)" : "1px solid var(--gray-6)", background: showAdicionais ? "rgba(251,146,60,0.12)" : "var(--gray-2)", color: showAdicionais ? "#fb923c" : "var(--gray-10)", cursor: "pointer", letterSpacing: "0.04em", transition: "all 0.15s" }}>
            ⚡ HE / HN
          </button>
          {showAdicionais && (horaMode === "estabilizacao" ? horaAdicionaisEstabDirty : horaAdicionaisEstimaDirty) && !isClosed && (
            <button type="button" disabled={horaAdicionaisSaving} onClick={async () => {
              setHoraAdicionaisSaving(true);
              try {
                const userName = (await import("../firebase")).auth?.currentUser?.displayName || (await import("../firebase")).auth?.currentUser?.email || "Usuário";
                const ovr = horaMode === "estabilizacao" ? horaAdicionaisEstab : horaAdicionaisEstima;
                await saveHoraAdicionais(startMonth, horaMode, ovr, userName);
                if (horaMode === "estabilizacao") setHoraAdicionaisEstabDirty(false);
                else setHoraAdicionaisEstimaDirty(false);
              } catch(e) { console.error(e); }
              finally { setHoraAdicionaisSaving(false); }
            }}
              style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 12px", borderRadius: 7, fontSize: 11, fontWeight: 700, border: "none", background: "rgba(251,146,60,0.9)", color: "white", cursor: horaAdicionaisSaving ? "not-allowed" : "pointer", opacity: horaAdicionaisSaving ? 0.7 : 1 }}>
              {horaAdicionaisSaving ? "Salvando…" : "💾 Salvar HE/HN"}
            </button>
          )}
          <button type="button" onClick={exportXlsx} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 14px", borderRadius: 7, fontSize: 12, fontWeight: 700, border: "1px solid var(--green-7)", background: "var(--green-3)", color: "var(--green-11)", cursor: "pointer", letterSpacing: "0.04em", transition: "all 0.15s" }} onMouseEnter={(e) => { e.currentTarget.style.background = "var(--green-4)"; }} onMouseLeave={(e) => { e.currentTarget.style.background = "var(--green-3)"; }}>
            <Download size={14} />
            Exportar Excel
          </button>
        </div>
      </div>


      {/* ── ESTIMATIVA SNAPSHOT BAR ── */}
      {horaMode === "estimativa" && (() => {
        const currentYM = todayYM();
        const isPastPeriod = startMonth < currentYM;
        const isFuturePeriod = startMonth > currentYM;
        // Rule 2: future period with no snapshot → show prev period's snapshot for viewing
        const showPrevAsFallback = isFuturePeriod && !estimativaSnapshotMeta && !!prevEstimativaSnapshotMeta;
        const activeMeta = showPrevAsFallback ? prevEstimativaSnapshotMeta : estimativaSnapshotMeta;
        // Past period with snapshot = período encerrado: only show historical, no Live toggle
        const isPeriodoEncerrado = isPastPeriod && !!estimativaSnapshotMeta;
        return (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", background: "rgba(99,102,241,0.06)", borderRadius: 8, border: "1px solid rgba(99,102,241,0.2)", flexWrap: "wrap" }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: "var(--indigo-11)", textTransform: "uppercase", letterSpacing: "0.07em", whiteSpace: "nowrap" }}>📸 Snapshot</span>

            {/* Live / Snapshot toggle — hidden for período encerrado (only historical); shown for current/future */}
            {activeMeta && !isPeriodoEncerrado && (
              <div style={{ display: "flex", borderRadius: 6, border: "1px solid var(--gray-6)", overflow: "hidden" }}>
                <button type="button" onClick={() => setEstimativaSubMode("live")}
                  style={{ padding: "4px 12px", fontSize: 11, fontWeight: 700, border: "none", cursor: "pointer", background: estimativaSubMode === "live" ? "var(--indigo-9)" : "var(--gray-2)", color: estimativaSubMode === "live" ? "white" : "var(--gray-10)", transition: "all 0.15s", whiteSpace: "nowrap" }}>
                  📋 Live
                </button>
                <button type="button" onClick={() => setEstimativaSubMode("snapshot")}
                  style={{ padding: "4px 12px", fontSize: 11, fontWeight: 700, border: "none", cursor: "pointer", background: estimativaSubMode === "snapshot" ? "var(--indigo-9)" : "var(--gray-2)", color: estimativaSubMode === "snapshot" ? "white" : "var(--gray-10)", transition: "all 0.15s", whiteSpace: "nowrap" }}>
                  📸 Histórico{showPrevAsFallback ? " ◂ mês ant." : ""}
                </button>
              </div>
            )}

            {/* Snapshot meta info */}
            {activeMeta ? (
              <span style={{ fontSize: 11, color: "var(--gray-8)", whiteSpace: "nowrap" }}>
                {showPrevAsFallback && <span style={{ fontSize: 10, fontWeight: 700, color: "var(--amber-11)", background: "var(--amber-2)", border: "1px solid var(--amber-6)", padding: "1px 7px", borderRadius: 999, marginRight: 4 }}>◂ {prevEstimativaSnapshotMeta.period}</span>}
                Salvo em{" "}
                <strong style={{ color: "var(--gray-11)" }}>
                  {activeMeta.capturedAt?.toDate ? activeMeta.capturedAt.toDate().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : activeMeta.capturedAt?.seconds ? new Date(activeMeta.capturedAt.seconds * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—"}
                </strong>
                {" "}por{" "}
                <strong style={{ color: "var(--indigo-11)" }}>{activeMeta.capturedBy || "—"}</strong>
              </span>
            ) : (
              <span style={{ fontSize: 11, color: "var(--gray-7)", fontStyle: "italic" }}>Nenhum snapshot salvo para este período</span>
            )}

            {/* Snapshot indicator badge when viewing historical */}
            {estimativaSubMode === "snapshot" && (
              <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "rgba(99,102,241,0.2)", border: "1px solid rgba(99,102,241,0.5)", color: "var(--indigo-11)", whiteSpace: "nowrap" }}>
                🕐 {showPrevAsFallback ? "SNAPSHOT MÊS ANTERIOR" : "VISUALIZANDO SNAPSHOT"}
              </span>
            )}

            {/* Save button:
                Rule 1 — past period with existing snapshot: hide update button (read-only history)
                Rule 2 — future period using prev fallback: no save button (we're browsing prev period)
                Default — allow save/update */}
            {rows.length > 0 && !showPrevAsFallback && !(isPastPeriod && estimativaSnapshotMeta) && (
              <button type="button" onClick={handleSaveEstimativaSnapshot} disabled={estimativaSnapshotSaving}
                title={isClosed ? "Controle fechado — salva o estado atual como snapshot corretivo para este período" : isPastPeriod ? "Salva snapshot para este período passado pela primeira vez" : undefined}
                style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 14px", borderRadius: 7, fontSize: 11, fontWeight: 700, border: `1px solid ${isClosed ? "var(--amber-7)" : "var(--indigo-7)"}`, background: estimativaSnapshotSaving ? "var(--gray-3)" : (isClosed ? "var(--amber-3)" : "var(--indigo-3)"), color: estimativaSnapshotSaving ? "var(--gray-9)" : (isClosed ? "var(--amber-11)" : "var(--indigo-11)"), cursor: estimativaSnapshotSaving ? "not-allowed" : "pointer", opacity: estimativaSnapshotSaving ? 0.7 : 1, transition: "all 0.15s", whiteSpace: "nowrap" }}>
                {estimativaSnapshotSaving ? "Salvando…" : "📸 Salvar Snapshot"}
              </button>
            )}

            {/* Past period with snapshot: show lock indicator instead of update button */}
            {isPeriodoEncerrado && (
              <span style={{ marginLeft: "auto", fontSize: 10, fontWeight: 700, color: "var(--gray-9)", background: "var(--gray-3)", border: "1px solid var(--gray-5)", padding: "3px 10px", borderRadius: 999, whiteSpace: "nowrap" }}>
                🔒 Período encerrado
              </span>
            )}
          </div>
        );
      })()}

      {/* ── COMPARATIVO VIEW ── */}
      {horaMode === "comparativo" && (() => {
        const mk = months[0].ps.slice(0, 7);
        const moLabel = months[0].label;
        const B2 = { padding: "6px 8px", fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", borderBottom: "2px solid var(--gray-4)", whiteSpace: "nowrap", background: "var(--gray-2)", position: "sticky", top: 0, zIndex: 2, textAlign: "right" };
        const D2 = { padding: "6px 8px", fontSize: 12, borderBottom: "1px solid var(--gray-3)", whiteSpace: "nowrap", verticalAlign: "middle", textAlign: "right" };
        const filteredRows = rows.filter(r => {
          const estimativaH = r.monthHours[0] + (horaAdicionaisEstima[r.id]?.[mk]?.he || 0) + (horaAdicionaisEstima[r.id]?.[mk]?.hn || 0);
          const estabH = (horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[0]) + (horaAdicionaisEstab[r.id]?.[mk]?.he || 0) + (horaAdicionaisEstab[r.id]?.[mk]?.hn || 0);
          const diff = estabH - estimativaH;
          if (comparativoDiffFilter === "positive") return diff > 0.1;
          if (comparativoDiffFilter === "negative") return diff < -0.1;
          if (comparativoDiffFilter === "changed") return Math.abs(diff) >= 0.1;
          return true;
        });
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#818cf8", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                ⚖️ COMPARATIVO — {moLabel.toUpperCase()}
                <span style={{ fontSize: 10, fontWeight: 400, color: "var(--gray-7)", textTransform: "none", letterSpacing: 0, marginLeft: 8 }}>Estimativa vs Estabilização · {filteredRows.length} de {rows.length} membros</span>
              </div>
              {/* Filtro diferença */}
              <div style={{ display: "flex", gap: 4, marginLeft: 8 }}>
                {[{ id: "all", label: "Todos" }, { id: "changed", label: "⚡ Com diferença" }, { id: "positive", label: "▲ Positivo" }, { id: "negative", label: "▼ Negativo" }].map(f => (
                  <button key={f.id} type="button" onClick={() => setComparativoDiffFilter(f.id)}
                    style={{ padding: "3px 10px", borderRadius: 999, fontSize: 11, fontWeight: 700, cursor: "pointer", border: comparativoDiffFilter === f.id ? "1px solid #818cf8" : "1px solid var(--gray-6)", background: comparativoDiffFilter === f.id ? "rgba(99,102,241,0.15)" : "transparent", color: comparativoDiffFilter === f.id ? "#818cf8" : "var(--gray-10)", transition: "all 0.15s" }}>
                    {f.label}
                  </button>
                ))}
              </div>
              {comparativoDirty && !isClosed && (
                <button type="button" disabled={comparativoSaving} onClick={async () => {
                  setComparativoSaving(true);
                  try {
                    const userName = (await import("../firebase")).auth?.currentUser?.displayName || (await import("../firebase")).auth?.currentUser?.email || "Usuário";
                    await saveHoraComparativo(startMonth, comparativoObs, userName);
                    setComparativoDirty(false);
                  } catch(e) { console.error(e); }
                  finally { setComparativoSaving(false); }
                }} style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 14px", borderRadius: 7, fontSize: 12, fontWeight: 700, border: "none", background: "rgba(99,102,241,0.9)", color: "white", cursor: comparativoSaving ? "not-allowed" : "pointer", opacity: comparativoSaving ? 0.7 : 1 }}>
                  {comparativoSaving ? "Salvando…" : "💾 Salvar Observações"}
                </button>
              )}
            </div>
            <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid rgba(99,102,241,0.3)" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1100 }}>
                {(() => {
                  // Compute comparativo column totals from filteredRows
                  let totEstimaH = 0, totEstabH = 0, totEstimaR = 0, totEstabR = 0;
                  for (const r of filteredRows) {
                    const eH = r.monthHours[0] + (horaAdicionaisEstima[r.id]?.[mk]?.he || 0) + (horaAdicionaisEstima[r.id]?.[mk]?.hn || 0);
                    const aH = (horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[0]) + (horaAdicionaisEstab[r.id]?.[mk]?.he || 0) + (horaAdicionaisEstab[r.id]?.[mk]?.hn || 0);
                    const effCsr = csrEstabOverrides[r.id] ?? r.csrRate;
                    totEstimaH += eH;
                    totEstabH += aH;
                    totEstimaR += r2(eH * r.csrRate);
                    totEstabR += r2(aH * effCsr);
                  }
                  totEstimaR = r2(totEstimaR);
                  totEstabR = r2(totEstabR);
                  const totDiffH = r1(totEstabH - totEstimaH);
                  const totDiffR = r2(totEstabR - totEstimaR);
                  const diffColor = Math.abs(totDiffR) < 0.01 ? "var(--gray-7)" : totDiffR > 0 ? "var(--green-11)" : "var(--red-11)";
                  const diffHColor = Math.abs(totDiffH) < 0.1 ? "var(--gray-7)" : totDiffH > 0 ? "var(--green-11)" : "var(--red-11)";
                  const fmtTot = (h, r) => viewMode === "horas" ? `${r1(h)}h` : fmtCurrency(r);
                  return (
                <thead>
                  <tr style={{ background: "rgba(99,102,241,0.08)" }}>
                    <th style={{ ...B2, textAlign: "left", width: 160 }}>MEMBRO</th>
                    <th style={{ ...B2, textAlign: "left" }}>SAP</th>
                    <th style={{ ...B2, textAlign: "center" }}>STATUS</th>
                    <th style={{ ...B2, textAlign: "left" }}>CÓD. PROJETO</th>
                    <th style={{ ...B2, textAlign: "left" }}>SQUAD</th>
                    <th style={{ ...B2, textAlign: "left" }}>CONTRATO</th>
                    <th style={{ ...B2, textAlign: "right" }}>CSR</th>
                    <th style={{ ...B2, textAlign: "right", color: "var(--indigo-11)", background: "rgba(99,102,241,0.08)", lineHeight: 1.3 }}>
                      <div>ESTIMATIVA</div>
                      {filteredRows.length > 0 && <div style={{ fontSize: 11, fontWeight: 600, color: "var(--indigo-11)", marginTop: 2 }}>{fmtTot(totEstimaH, totEstimaR)}</div>}
                    </th>
                    <th style={{ ...B2, textAlign: "right", color: "#a78bfa", background: "rgba(16,185,129,0.06)" }}>CSR ESTAB</th>
                    <th style={{ ...B2, textAlign: "right", color: "#34d399", background: "rgba(16,185,129,0.06)", lineHeight: 1.3 }}>
                      <div>ESTABILIZAÇÃO</div>
                      {filteredRows.length > 0 && <div style={{ fontSize: 11, fontWeight: 600, color: "#34d399", marginTop: 2 }}>{fmtTot(totEstabH, totEstabR)}</div>}
                    </th>
                    <th style={{ ...B2, textAlign: "right", color: "#818cf8", lineHeight: 1.3 }}>
                      <div>DIFERENÇA</div>
                      {filteredRows.length > 0 && (
                        <div style={{ fontSize: 11, fontWeight: 700, color: viewMode === "horas" ? diffHColor : diffColor, marginTop: 2 }}>
                          {viewMode === "horas"
                            ? (Math.abs(totDiffH) < 0.1 ? "=" : totDiffH > 0 ? `+${totDiffH}h` : `${totDiffH}h`)
                            : (Math.abs(totDiffR) < 0.01 ? "=" : totDiffR > 0 ? `+${fmtCurrency(totDiffR)}` : fmtCurrency(totDiffR))}
                        </div>
                      )}
                    </th>
                    <th style={{ ...B2, textAlign: "left", width: 280, color: "var(--gray-10)" }}>OBSERVAÇÃO</th>
                  </tr>
                </thead>
                  );
                })()}
                <tbody>
                  {filteredRows.map((r, i) => {
                    const estimativaH = r.monthHours[0] + (horaAdicionaisEstima[r.id]?.[mk]?.he || 0) + (horaAdicionaisEstima[r.id]?.[mk]?.hn || 0);
                    const estabH = (horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[0]) + (horaAdicionaisEstab[r.id]?.[mk]?.he || 0) + (horaAdicionaisEstab[r.id]?.[mk]?.hn || 0);
                    const diff = estabH - estimativaH;
                    const diffColor = Math.abs(diff) < 0.1 ? "var(--gray-7)" : diff > 0 ? "var(--green-11)" : "var(--red-11)";
                    const obs = comparativoObs[r.id] || "";
                    return (
                      <tr key={r.id} style={{ background: i % 2 === 0 ? undefined : "var(--gray-1)" }}>
                        <td style={{ ...D2, textAlign: "left", maxWidth: 160 }}>
                          <span style={{ fontWeight: 600, color: "var(--gray-12)", display: "block", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 160 }} title={getUserLabel(r.user)}>{getUserLabel(r.user)}</span>
                        </td>
                        <td style={{ ...D2, textAlign: "left" }}>
                          {r.user?.sapId ? <span style={{ fontSize: 11, fontWeight: 700, color: "var(--violet-11)", background: "var(--violet-3)", border: "1px solid var(--violet-7)", borderRadius: 6, padding: "2px 7px", fontFamily: "monospace" }}>{r.user.sapId}</span> : <span style={{ color: "var(--gray-7)", fontSize: 11 }}>—</span>}
                        </td>
                        <td style={{ ...D2, textAlign: "center" }}>
                          {r.user?.status ? <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: r.user.status.toLowerCase() === "inativo" ? "var(--gray-3)" : "var(--green-3)", border: `1px solid ${r.user.status.toLowerCase() === "inativo" ? "var(--gray-6)" : "var(--green-7)"}`, color: r.user.status.toLowerCase() === "inativo" ? "var(--gray-9)" : "var(--green-11)", whiteSpace: "nowrap" }}>{r.user.status}</span> : <span style={{ color: "var(--gray-7)", fontSize: 10 }}>—</span>}
                        </td>
                        <td style={{ ...D2, textAlign: "left" }}>
                          {r.user?.projectCode ? <span style={{ fontSize: 11, fontWeight: 700, color: "var(--amber-11)", background: "var(--amber-3)", border: "1px solid var(--amber-7)", borderRadius: 6, padding: "1px 6px" }}>{r.user.projectCode}</span> : <span style={{ color: "var(--gray-7)", fontSize: 11 }}>—</span>}
                        </td>
                        <td style={{ ...D2, textAlign: "left" }}>
                          <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>{r.userSquads.length > 0 ? r.userSquads.map((sq) => <span key={sq.id} style={{ fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 999, background: "var(--cyan-3)", border: "1px solid var(--cyan-7)", color: "var(--cyan-11)", whiteSpace: "nowrap" }}>{sq.label.toUpperCase()}</span>) : <span style={{ color: "var(--gray-7)", fontSize: 11 }}>—</span>}</div>
                        </td>
                        <td style={{ ...D2, textAlign: "left" }}>
                          {r.user?.contract ? <span style={{ fontSize: 11, fontWeight: 600, color: "var(--gray-10)" }}>{r.user.contract}</span> : <span style={{ color: "var(--gray-7)", fontSize: 11 }}>—</span>}
                        </td>
                        <td style={{ ...D2 }}>
                          {r.csrRate > 0 ? <span style={{ fontSize: 11, fontWeight: 600, color: "var(--violet-11)", fontVariantNumeric: "tabular-nums" }}>{fmtCurrency(r.csrRate)}</span> : <span style={{ color: "var(--gray-7)", fontSize: 11 }}>—</span>}
                        </td>
                        {(() => {
                          const csrOvr = csrEstabOverrides[r.id];
                          const effCsr = csrOvr ?? r.csrRate;
                          const isCsrModified = csrOvr !== undefined && csrOvr !== r.csrRate;
                          const estimativaR = r1(estimativaH * r.csrRate);
                          const estabR = r1(estabH * effCsr);
                          const diffR = r1(estabR - estimativaR);
                          const diffRColor = Math.abs(diffR) < 0.01 ? 'var(--gray-7)' : diffR > 0 ? 'var(--green-11)' : 'var(--red-11)';
                          return (<>
                            <td style={{ ...D2, background: "rgba(99,102,241,0.04)" }}>
                              <span style={{ fontWeight: 600, color: "#818cf8", fontVariantNumeric: "tabular-nums" }}>
                                {viewMode === "horas" ? (estimativaH > 0 ? `${estimativaH}h` : "—") : (estimativaR > 0 ? fmtCurrency(estimativaR) : "—")}
                              </span>
                            </td>
                            <td style={{ ...D2, textAlign: "right", background: "rgba(16,185,129,0.04)" }}>
                              <span style={{ fontSize: 11, fontWeight: isCsrModified ? 800 : 600, color: isCsrModified ? "#a78bfa" : "var(--violet-11)", fontVariantNumeric: "tabular-nums" }} title={isCsrModified ? `Original: ${fmtCurrency(r.csrRate)}` : undefined}>
                                {effCsr > 0 ? fmtCurrency(effCsr) : "—"}
                                {isCsrModified && <span style={{ marginLeft: 3, fontSize: 8, color: "#a78bfa" }}>✎</span>}
                              </span>
                            </td>
                            <td style={{ ...D2, background: "rgba(16,185,129,0.04)" }}>
                              <span style={{ fontWeight: 600, color: "#34d399", fontVariantNumeric: "tabular-nums" }}>
                                {viewMode === "horas" ? (estabH > 0 ? `${estabH}h` : "—") : (estabR > 0 ? fmtCurrency(estabR) : "—")}
                              </span>
                            </td>
                            <td style={{ ...D2, color: viewMode === "horas" ? diffColor : diffRColor, fontWeight: 700 }}>
                              {viewMode === "horas"
                                ? (Math.abs(diff) < 0.1 ? "=" : diff > 0 ? `+${diff.toFixed(1)}h` : `${diff.toFixed(1)}h`)
                                : (Math.abs(diffR) < 0.01 ? "=" : diffR > 0 ? `+${fmtCurrency(diffR)}` : fmtCurrency(diffR))}
                            </td>
                          </>);
                        })()}
                        <td style={{ ...D2, textAlign: "left", padding: "4px 6px" }}>
                          <input type="text" value={obs} placeholder="Observação…" disabled={isClosed}
                            onChange={e => { setComparativoObs(prev => ({ ...prev, [r.id]: e.target.value })); setComparativoDirty(true); }}
                            style={{ width: "100%", padding: "4px 8px", fontSize: 12, borderRadius: 5, border: "1px solid var(--gray-5)", background: obs ? "rgba(99,102,241,0.06)" : "transparent", color: "var(--gray-12)", outline: "none", cursor: isClosed ? "not-allowed" : undefined, opacity: isClosed ? 0.6 : 1 }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* ── TABLE (grouped) ── */}
      {horaMode !== "comparativo" && horaMode !== "comparativo-bi" && horaMode !== "capacity" && <>
      <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid var(--gray-4)" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 860 }}>
          <thead>
            <tr>
              <th style={THL}>MEMBRO</th>
              <th style={THL}>SAP</th>
              <th style={{ ...B, textAlign: "center" }}>STATUS</th>
              <th style={THL}>CÓD. PROJETO</th>
              <th style={THL}>SQUAD</th>
              <th style={THL}>CONTRATO</th>
              <th style={THR}>CSR</th>
              {months.map((mo, i) => {
                // Always use colTotalsDisplay for column headers — it includes live HE/HN addons.
                // snapshotColTotals lacks HE/HN since they are never snapshotted.
                const effTots = colTotalsDisplay;
                return (
                <th key={mo.ps} style={{ ...THR, lineHeight: 1.3 }}>
                  <div>{mo.label.toUpperCase()}</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: viewMode === "horas" ? "var(--green-11)" : "var(--teal-11)", marginTop: 2 }}>
                    {viewMode === "horas" ? (effTots.tots[i] > 0 ? `${r1(effTots.tots[i])}h` : "—") : fmtCurrency(effTots.totVals[i])}
                  </div>
                </th>
                );
              })}
              <th style={{ ...THR, color: "var(--indigo-11)", lineHeight: 1.3 }}>
                <div>AÇÕES</div>
                <div style={{ fontSize: 10 }}>&nbsp;</div>
              </th>
              <th style={{ ...THR, color: "var(--indigo-11)", lineHeight: 1.3 }}>
                <div>TOTAL</div>
                <div style={{ fontSize: 11, fontWeight: 600, color: viewMode === "horas" ? "var(--indigo-11)" : "var(--teal-11)", marginTop: 2 }}>
                  {viewMode === "horas" ? `${r1(colTotalsDisplay.grand)}h` : fmtCurrency(colTotalsDisplay.grandVal)}
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {(() => {
              // Use snapshot rows when in snapshot sub-mode (Estimativa only)
              // For future periods with no snapshot, use prev period's snapshot rows as fallback
              const isFuturePeriodFallback = startMonth > todayYM() && !estimativaSnapshotMeta && !!prevEstimativaSnapshotMeta;
              const activeSnapshotRows = isFuturePeriodFallback ? prevSnapshotDisplayRows : filteredSnapshotDisplayRows;
              const sourceRows = (horaMode === "estimativa" && estimativaSubMode === "snapshot" && activeSnapshotRows.length > 0) ? activeSnapshotRows : rows;
              return sourceRows.length === 0 ? (
                <tr><td colSpan={8 + months.length + 1} style={{ ...TDL, padding: 32, textAlign: "center", color: "var(--gray-8)" }}>
                  {horaMode === "estimativa" && estimativaSubMode === "snapshot" ? "Nenhum dado no snapshot." : "Nenhum membro encontrado."}
                </td></tr>
              ) : null;
            })()}
            {(() => {
              const isFuturePeriodFallback2 = startMonth > todayYM() && !estimativaSnapshotMeta && !!prevEstimativaSnapshotMeta;
              const activeSnapshotRows2 = isFuturePeriodFallback2 ? prevSnapshotDisplayRows : filteredSnapshotDisplayRows;
              const sourceRows = (horaMode === "estimativa" && estimativaSubMode === "snapshot" && activeSnapshotRows2.length > 0) ? activeSnapshotRows2 : rows;
              const activeAdicionaisForFilter = horaMode === "estabilizacao" ? horaAdicionaisEstab : horaAdicionaisEstima;
              const displayedRows = filterHEHN
                ? sourceRows.filter(r => months.some(({ ps }) => { const mk = ps.slice(0,7); return (activeAdicionaisForFilter[r.id]?.[mk]?.he || 0) > 0 || (activeAdicionaisForFilter[r.id]?.[mk]?.hn || 0) > 0; }))
                : sourceRows;
              return displayedRows.map((r, i) => {
              const name = getUserLabel(r.user);
              return (
                <React.Fragment key={r.id}>
                <tr style={{ background: i % 2 === 0 ? undefined : "var(--gray-1)" }}>
                  <td style={{ ...TDL, maxWidth: 160 }}>
                    <span style={{ fontWeight: 600, color: "var(--gray-12)", display: "block", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 160 }} title={name}>{name}</span>
                  </td>
                  <td style={TDL}>
                    {r.user?.sapId
                      ? <span style={{ fontSize: 11, fontWeight: 700, color: "var(--violet-11)", background: "var(--violet-3)", border: "1px solid var(--violet-7)", borderRadius: 6, padding: "2px 7px", fontFamily: "monospace" }}>{r.user.sapId}</span>
                      : <span style={{ color: "var(--gray-7)", fontSize: 11 }}>—</span>}
                  </td>
                  <td style={{ ...D, textAlign: "center" }}>
                    {r.user?.status
                      ? <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: r.user.status.toLowerCase() === "inativo" ? "var(--gray-3)" : "var(--green-3)", border: `1px solid ${r.user.status.toLowerCase() === "inativo" ? "var(--gray-6)" : "var(--green-7)"}`, color: r.user.status.toLowerCase() === "inativo" ? "var(--gray-9)" : "var(--green-11)", whiteSpace: "nowrap" }}>{r.user.status}</span>
                      : <span style={{ color: "var(--gray-7)", fontSize: 10 }}>—</span>}
                  </td>
                  <td style={TDL}>
                    {r.user?.projectCode
                      ? (horaMode === "estabilizacao"
                          ? (() => {
                              const curVal = projectCodeEstabOverrides[r.id] ?? r.user.projectCode ?? "";
                              const isModified = projectCodeEstabOverrides[r.id] !== undefined && projectCodeEstabOverrides[r.id] !== r.user?.projectCode;
                              const extraCodes = curVal && !projectCodeOptions.includes(curVal) ? [curVal] : [];
                              return (
                                <select
                                  value={curVal}
                                  onChange={e => { setProjectCodeEstabOverrides(prev => ({ ...prev, [r.id]: e.target.value })); setHoraEstabDirty(true); }}
                                  disabled={isClosed}
                                  title="CÓD. PROJETO (apenas nesta matriz de estabilização)"
                                  style={{ width: 134, padding: "2px 4px", fontSize: 11, fontWeight: 700, borderRadius: 6, border: `1px solid ${isModified ? "var(--amber-9)" : "var(--amber-7)"}`, background: isModified ? "var(--amber-3)" : "var(--gray-2)", color: "var(--amber-11)", outline: "none", cursor: isClosed ? "not-allowed" : "pointer" }}
                                >
                                  <option value="">— sem código —</option>
                                  {[...projectCodeOptions, ...extraCodes].map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                              );
                            })()
                          : <span style={{ fontSize: 11, fontWeight: 700, color: "var(--amber-11)", background: "var(--amber-3)", border: "1px solid var(--amber-7)", borderRadius: 6, padding: "2px 7px" }}>{r.user.projectCode}</span>
                        )
                      : (horaMode === "estabilizacao"
                          ? (() => {
                              const curVal2 = projectCodeEstabOverrides[r.id] ?? "";
                              return (
                                <select
                                  value={curVal2}
                                  onChange={e => { setProjectCodeEstabOverrides(prev => ({ ...prev, [r.id]: e.target.value })); setHoraEstabDirty(true); }}
                                  disabled={isClosed}
                                  title="CÓD. PROJETO (apenas nesta matriz de estabilização)"
                                  style={{ width: 134, padding: "2px 4px", fontSize: 11, fontWeight: 700, borderRadius: 6, border: curVal2 ? "1px solid var(--amber-9)" : "1px solid var(--gray-6)", background: curVal2 ? "var(--amber-3)" : "var(--gray-2)", color: curVal2 ? "var(--amber-11)" : "var(--gray-9)", outline: "none", cursor: isClosed ? "not-allowed" : "pointer" }}
                                >
                                  <option value="">— sem código —</option>
                                  {projectCodeOptions.map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                              );
                            })()
                          : <span style={{ color: "var(--gray-7)", fontSize: 11 }}>—</span>
                        )}
                  </td>
                  <td style={TDL}>
                    <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
                      {r.userSquads.length > 0 ? r.userSquads.map((sq) => <span key={sq.id} style={{ fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 999, background: "var(--cyan-3)", border: "1px solid var(--cyan-7)", color: "var(--cyan-11)", whiteSpace: "nowrap" }}>{sq.label.toUpperCase()}</span>) : <span style={{ color: "var(--gray-7)", fontSize: 11 }}>—</span>}
                    </div>
                  </td>
                  <td style={TDL}>
                    {r.user?.contract ? <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "var(--gray-3)", border: "1px solid var(--gray-6)", color: "var(--gray-11)" }}>{r.user.contract}</span> : <span style={{ color: "var(--gray-7)", fontSize: 11 }}>—</span>}
                  </td>
                  {(() => {
                    // Estimativa mode + current month → allow CSR editing (independent of control state)
                    const canEditEstimaCSR = horaMode === "estimativa" && startMonth === todayYM();
                    if (horaMode === "estabilizacao") {
                      const csrOverride = csrEstabOverrides[r.id];
                      const csrDisplay = csrOverride ?? r.csrRate;
                      const isCsrModified = csrOverride !== undefined && csrOverride !== r.csrRate;
                      return (
                        <td style={{ ...TDR, background: "rgba(167,139,250,0.06)", position: "relative" }}>
                          {isCsrModified && <span title={`CSR original: R$ ${r.csrRate}/h`} style={{ position: "absolute", top: 2, right: 3, fontSize: 8, fontWeight: 900, color: "#a78bfa", lineHeight: 1 }}>✎</span>}
                          <input type="number" min={0} step={0.01} value={csrDisplay === 0 ? "" : csrDisplay} placeholder="0" disabled={isClosed}
                            onChange={e => { const v = parseFloat(e.target.value) || 0; setCsrEstabOverrides(prev => ({ ...prev, [r.id]: v })); setHoraEstabDirty(true); }}
                            style={{ width: 72, padding: "2px 5px", textAlign: "right", fontSize: 11, fontWeight: 700, borderRadius: 5, border: isCsrModified ? "1px solid rgba(167,139,250,0.7)" : "1px solid rgba(167,139,250,0.4)", background: "transparent", color: isCsrModified ? "#a78bfa" : "var(--violet-11)", outline: "none", fontVariantNumeric: "tabular-nums" }}
                          />
                          {isCsrModified && <div style={{ fontSize: 9, color: "var(--gray-7)", textAlign: "right", marginTop: 1, lineHeight: 1 }} title={`CSR original: R$ ${r.csrRate}/h`}>{fmtCurrency(r.csrRate)} ▸</div>}
                        </td>
                      );
                    }
                    if (canEditEstimaCSR) {
                      const csrOvrE = csrEstimaOverrides[r.id];
                      const csrDisplayE = csrOvrE ?? r.csrRate;
                      const isCsrModifiedE = csrOvrE !== undefined && csrOvrE !== r.csrRate;
                      return (
                        <td style={{ ...TDR, background: isCsrModifiedE ? "rgba(99,102,241,0.08)" : "rgba(99,102,241,0.03)", position: "relative" }}>
                          {isCsrModifiedE && <span title={`CSR original: R$ ${r.csrRate}/h`} style={{ position: "absolute", top: 2, right: 3, fontSize: 8, fontWeight: 900, color: "#818cf8", lineHeight: 1 }}>✎</span>}
                          <input type="number" min={0} step={0.01} value={csrDisplayE === 0 ? "" : csrDisplayE} placeholder="0"
                            onChange={e => { const v = parseFloat(e.target.value) || 0; setCsrEstimaOverrides(prev => ({ ...prev, [r.id]: v })); setCsrEstimaDirty(true); }}
                            style={{ width: 72, padding: "2px 5px", textAlign: "right", fontSize: 11, fontWeight: 700, borderRadius: 5, border: isCsrModifiedE ? "1px solid rgba(99,102,241,0.7)" : "1px solid rgba(99,102,241,0.3)", background: "transparent", color: isCsrModifiedE ? "#818cf8" : "var(--violet-11)", outline: "none", fontVariantNumeric: "tabular-nums" }}
                          />
                          {isCsrModifiedE && <div style={{ fontSize: 9, color: "var(--gray-7)", textAlign: "right", marginTop: 1, lineHeight: 1 }} title={`CSR original: R$ ${r.csrRate}/h`}>{fmtCurrency(r.csrRate)} ▸</div>}
                        </td>
                      );
                    }
                    return (
                      <td style={{ ...TDR }}>
                        {r.csrRate > 0 ? <span style={{ fontSize: 11, fontWeight: 600, color: "var(--violet-11)", fontVariantNumeric: "tabular-nums" }}>{fmtCurrency(r.csrRate)}</span> : <span style={{ color: "var(--gray-7)", fontSize: 11 }}>—</span>}
                      </td>
                    );
                  })()}
                  {r.monthHours.map((h, mi) => {
                    const mk = months[mi].ps.slice(0, 7);
                    const hasOverride = horaEstabOverrides[r.id]?.[mk] !== undefined;
                    const estabH = horaMode === "estabilizacao" ? (hasOverride ? horaEstabOverrides[r.id][mk] : h) : h;
                    const isModified = horaMode === "estabilizacao" && hasOverride && estabH !== h;
                    const displayH = horaMode === "estabilizacao" ? estabH : h;
                    const aEM = horaMode === "estabilizacao" ? horaAdicionaisEstab : horaAdicionaisEstima;
                    const heM = aEM[r.id]?.[mk]?.he || 0;
                    const hnM = aEM[r.id]?.[mk]?.hn || 0;
                    const hasAdicionaisM = heM > 0 || hnM > 0;
                    const displayHTotal = displayH + heM + hnM;
                    const effectiveCsr = horaMode === "estabilizacao"
                      ? (csrEstabOverrides[r.id] ?? r.csrRate)
                      : (csrEstimaOverrides[r.id] ?? r.csrRate);
                    // Use hours × effective CSR as base value
                    const baseVal = horaMode === "estabilizacao" ? r2(estabH * effectiveCsr) : r2(h * effectiveCsr);
                    const val = r2(baseVal + r2((heM + hnM) * effectiveCsr));
                    if (horaMode === "estabilizacao" && viewMode === "horas") {
                      return (
                        <td key={mi} style={{ ...TDR, background: isModified ? "rgba(251,146,60,0.1)" : "rgba(16,185,129,0.06)", position: "relative" }}>
                          {isModified && (
                            <span title={`Estimativa: ${h}h`} style={{ position: "absolute", top: 2, right: 3, fontSize: 8, fontWeight: 900, color: "#fb923c", lineHeight: 1 }}>✎</span>
                          )}
                          <input type="number" min={0} step={0.5}
                            value={estabH === 0 ? "" : estabH}
                            placeholder="0"
                            disabled={isClosed}
                            onChange={e => {
                              const v = parseFloat(e.target.value) || 0;
                              setHoraEstabOverrides(prev => ({
                                ...prev,
                                [r.id]: { ...(prev[r.id] || {}), [mk]: v }
                              }));
                              setHoraEstabDirty(true);
                            }}
                            style={{ width: 72, padding: "2px 5px", textAlign: "right", fontSize: 12, fontWeight: 700, borderRadius: 5, border: isModified ? "1px solid rgba(251,146,60,0.7)" : "1px solid rgba(16,185,129,0.4)", background: "transparent", color: isModified ? "#fb923c" : "#34d399", outline: "none", fontVariantNumeric: "tabular-nums" }}
                          />
                          {isModified && (
                            <div style={{ fontSize: 9, color: "var(--gray-7)", textAlign: "right", marginTop: 1, lineHeight: 1 }} title={`Estimativa original: ${h}h`}>{h}h ▸</div>
                          )}
                          {hasAdicionaisM && <div style={{ fontSize: 8, color: "#fb923c", textAlign: "right", lineHeight: 1, marginTop: 1 }} title={`HE: ${heM}h, HN: ${hnM}h`}>⚡+{heM+hnM}h</div>}
                        </td>
                      );
                    }
                    const display = viewMode === "horas" ? (displayHTotal > 0 ? `${displayHTotal}h` : "—") : (val > 0 ? fmtCurrency(val) : "—");
                    const color = viewMode === "horas" ? (displayHTotal > 0 ? (isModified ? "#fb923c" : "var(--green-11)") : "var(--gray-7)") : (val > 0 ? (isModified ? "#fb923c" : "var(--teal-11)") : "var(--gray-7)");
                    return (
                      <td key={mi} style={{ ...TDR, background: isModified ? "rgba(251,146,60,0.1)" : (hasAdicionaisM ? "rgba(251,146,60,0.05)" : (horaMode === "estabilizacao" ? "rgba(16,185,129,0.06)" : undefined)), position: "relative" }}>
                        {isModified && <span title={`Estimativa: ${h}h`} style={{ position: "absolute", top: 2, right: 3, fontSize: 8, fontWeight: 900, color: "#fb923c", lineHeight: 1 }}>✎</span>}
                        {hasAdicionaisM && !isModified && <span title={`HE: ${heM}h, HN: ${hnM}h`} style={{ position: "absolute", top: 1, right: 3, fontSize: 8, fontWeight: 900, color: "#fb923c", lineHeight: 1 }}>⚡</span>}
                        <span style={{ fontVariantNumeric: "tabular-nums", color, fontWeight: (displayHTotal > 0 || val > 0) ? 600 : 400 }}>{display}</span>
                        {isModified && viewMode === "horas" && <div style={{ fontSize: 9, color: "var(--gray-7)", lineHeight: 1, marginTop: 1 }} title={`Estimativa original: ${h}h`}>{h}h ▸</div>}
                        {hasAdicionaisM && viewMode === "horas" && <div style={{ fontSize: 8, color: "#fb923c", lineHeight: 1, marginTop: 1 }} title={`HE: ${heM}h, HN: ${hnM}h`}>+{heM+hnM}h</div>}
                      </td>
                    );
                  })}
                  <td style={{ ...TDR }}>
                    <button
                      type="button"
                      title="Ver detalhes do membro"
                      onClick={() => setSelectedUser(r.user)}
                      style={{ padding: "2px 8px", borderRadius: 6, border: "1px solid var(--gray-6)", background: "var(--gray-2)", color: "var(--gray-10)", fontSize: 11, cursor: "pointer", fontWeight: 600, whiteSpace: "nowrap" }}
                    >
                      👤
                    </button>
                  </td>
                  <td style={{ ...TDR, background: "var(--indigo-2)" }}>
                    {(() => {
                      const aE = horaMode === "estabilizacao" ? horaAdicionaisEstab : horaAdicionaisEstima;
                      const baseH = horaMode === "estabilizacao" ? r1(months.reduce((acc, { ps }, idx) => { const mk = ps.slice(0,7); return acc + (horaEstabOverrides[r.id]?.[mk] ?? r.monthHours[idx]); }, 0)) : r.total;
                      const addHE = months.reduce((acc, { ps }) => acc + (aE[r.id]?.[ps.slice(0,7)]?.he || 0), 0);
                      const addHN = months.reduce((acc, { ps }) => acc + (aE[r.id]?.[ps.slice(0,7)]?.hn || 0), 0);
                      const totalH = baseH + addHE + addHN;
                      const totalV = r1(totalH * r.csrRate);
                      const effectiveCsrTotal = horaMode === "estabilizacao"
                        ? (csrEstabOverrides[r.id] ?? r.csrRate)
                        : (csrEstimaOverrides[r.id] ?? r.csrRate);
                      const totalV2 = r1(totalH * effectiveCsrTotal);
                      return <span style={{ fontWeight: 700, color: "var(--indigo-11)", fontVariantNumeric: "tabular-nums" }}>{viewMode === "horas" ? `${totalH}h` : fmtCurrency(totalV2)}</span>;
                    })()}
                  </td>
                </tr>
                {showAdicionais && (
                  <tr style={{ background: "rgba(251,146,60,0.04)" }}>
                    <td style={{ ...TDL, padding: "2px 8px", fontSize: 10, color: "#fb923c", fontWeight: 700, whiteSpace: "nowrap" }} colSpan={7}>⚡ Hora Extra</td>
                    {months.map((mo, mi) => { const aE = horaMode === "estabilizacao" ? horaAdicionaisEstab : horaAdicionaisEstima; const setAE = horaMode === "estabilizacao" ? setHoraAdicionaisEstab : setHoraAdicionaisEstima; const setAD = horaMode === "estabilizacao" ? setHoraAdicionaisEstabDirty : setHoraAdicionaisEstimaDirty; const mk = mo.ps.slice(0, 7); const he = aE[r.id]?.[mk]?.he ?? 0; return (<td key={mi} style={{ ...TDR, padding: "2px 4px", background: "rgba(251,146,60,0.04)" }}><input type="number" min={0} step={0.5} value={he === 0 ? "" : he} placeholder="0" disabled={isClosed} onChange={e => { const v = parseFloat(e.target.value) || 0; setAE(prev => ({ ...prev, [r.id]: { ...(prev[r.id] || {}), [mk]: { ...(prev[r.id]?.[mk] || {}), he: v } } })); setAD(true); }} style={{ width: 60, padding: "1px 4px", textAlign: "right", fontSize: 11, fontWeight: 700, borderRadius: 4, border: "1px solid rgba(251,146,60,0.4)", background: "transparent", color: "#fb923c", outline: "none" }} /></td>); })}
                    <td style={{ ...TDR, padding: "2px 4px" }} colSpan={2} />
                  </tr>
                )}
                {showAdicionais && (
                  <tr style={{ background: "rgba(167,139,250,0.04)" }}>
                    <td style={{ ...TDL, padding: "2px 8px", fontSize: 10, color: "#a78bfa", fontWeight: 700, whiteSpace: "nowrap" }} colSpan={7}>🌙 Hora Noturna</td>
                    {months.map((mo, mi) => { const aE = horaMode === "estabilizacao" ? horaAdicionaisEstab : horaAdicionaisEstima; const setAE = horaMode === "estabilizacao" ? setHoraAdicionaisEstab : setHoraAdicionaisEstima; const setAD = horaMode === "estabilizacao" ? setHoraAdicionaisEstabDirty : setHoraAdicionaisEstimaDirty; const mk = mo.ps.slice(0, 7); const hn = aE[r.id]?.[mk]?.hn ?? 0; return (<td key={mi} style={{ ...TDR, padding: "2px 4px", background: "rgba(167,139,250,0.04)" }}><input type="number" min={0} step={0.5} value={hn === 0 ? "" : hn} placeholder="0" disabled={isClosed} onChange={e => { const v = parseFloat(e.target.value) || 0; setAE(prev => ({ ...prev, [r.id]: { ...(prev[r.id] || {}), [mk]: { ...(prev[r.id]?.[mk] || {}), hn: v } } })); setAD(true); }} style={{ width: 60, padding: "1px 4px", textAlign: "right", fontSize: 11, fontWeight: 700, borderRadius: 4, border: "1px solid rgba(167,139,250,0.4)", background: "transparent", color: "#a78bfa", outline: "none" }} /></td>); })}
                    <td style={{ ...TDR, padding: "2px 4px" }} colSpan={2} />
                  </tr>
                )}
                </React.Fragment>
              );
              });
            })()}
          </tbody>
        </table>
      </div>
      </>}
      {/* ── CAPACITY VIEW ── */}
      {horaMode === "capacity" && (
        <FinanceiroHorasCapacity
          rows={rows}
          months={months}
          viewMode={viewMode}
          startMonth={startMonth}
          setSelectedUser={setSelectedUser}
        />
      )}

      {/* ── COMPARATIVO BI VIEW — inside CUSTO block, hidden when not active ── */}
      <div style={{ display: horaMode === "comparativo-bi" ? "block" : "none" }}>
        <FinanceiroComparativoBI
          rows={rows}
          months={months}
          horaEstabOverrides={horaEstabOverrides}
          csrEstabOverrides={csrEstabOverrides}
          horaAdicionaisEstima={horaAdicionaisEstima}
          viewMode={viewMode}
        />
      </div>

      </div>
    </div>
  );
}
