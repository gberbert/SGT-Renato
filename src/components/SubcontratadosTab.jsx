import React, { useState, useEffect, useMemo, useCallback } from "react";
import { db, auth } from "../firebase";
import {
  collection, onSnapshot, addDoc, updateDoc, deleteDoc,
  doc, serverTimestamp, query, orderBy, getDocs,
} from "firebase/firestore";
import { subscribeToUsers } from "../services/settingsService";
import { Plus, Pencil, Trash2, X, Check, ShoppingBag, Bell, AlertTriangle, History, ChevronDown, ChevronRight } from "lucide-react";
import { FOUNDATION_OPTIONS } from "../utils/userFieldOptions";
import UserDetailsModal from "./UserDetailsModal";

/* ── currency helpers ── */
const fmtBRL = (v) => {
  if (v == null || v === "") return "—";
  const n = parseFloat(v);
  return isNaN(n) ? "—" : "R$ " + n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const parseBRL = (s) => {
  if (!s) return null;
  const clean = String(s).replace(/\./g, "").replace(",", ".");
  const n = parseFloat(clean);
  return isNaN(n) ? null : n;
};

/* ── date helpers ── */
const toLocalDate = (v) => {
  if (!v) return null;
  if (typeof v?.toDate === "function") return v.toDate();
  if (v instanceof Date) return v;
  if (typeof v === "object" && typeof v.seconds === "number") return new Date(v.seconds * 1000);
  if (typeof v === "string") return new Date(v.length === 10 ? v + "T00:00:00" : v);
  return null;
};
const toYMD = (d) => {
  if (!d || isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fmtDatePT = (d) => {
  if (!d || isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
};
const MONTHS_PT = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const DAYS_PT  = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];

/* ── styles ── */
const S = {
  lbl: { fontSize: 10, fontWeight: 700, color: "var(--gray-9)", letterSpacing: "0.07em", textTransform: "uppercase", display: "block", marginBottom: 3 },
  inp: { width: "100%", height: 34, borderRadius: 8, background: "var(--gray-3)", border: "1px solid var(--gray-6)", color: "var(--gray-12)", padding: "0 10px", fontSize: 13, boxSizing: "border-box" },
};
const TH = { padding: "9px 14px", textAlign: "left", fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", borderBottom: "1px solid var(--gray-5)", whiteSpace: "nowrap" };
const TD = { padding: "10px 14px", fontSize: 13, borderBottom: "1px solid rgba(255,255,255,0.04)", verticalAlign: "middle" };

/* ── CurrencyInput ── */
function CurrencyInput({ value, onChange }) {
  const [focused, setFocused] = useState(false);
  const [raw, setRaw] = useState("");
  const onFocus = () => { setFocused(true); setRaw(value != null && value !== "" ? String(value).replace(".", ",") : ""); };
  const onBlur  = () => { setFocused(false); const n = parseBRL(raw); onChange(n != null ? n : ""); };
  const displayVal = focused ? raw : (value != null && value !== "" ? fmtBRL(value).replace("R$ ", "") : "");
  return (
    <input type="text" inputMode="decimal" value={displayVal}
      onFocus={onFocus} onBlur={onBlur}
      onChange={(e) => setRaw(e.target.value.replace(/[^0-9.,]/g, ""))}
      placeholder="0,00" style={S.inp} />
  );
}

/* ── urgency → style mapping ── */
const URGENCY_STYLE = {
  expired:  { bg: "rgba(239,68,68,0.92)",  color: "white",             border: "1px solid #ef4444",          shadow: "0 0 8px rgba(239,68,68,0.9)",  legendBg: "rgba(239,68,68,0.12)", legendBorder: "#ef4444",          legendColor: "#ef4444",          label: "VENCIDO"   },
  critical: { bg: "rgba(239,68,68,0.85)",  color: "white",             border: "1px solid #ef4444",          shadow: "0 0 8px rgba(239,68,68,0.8)",  legendBg: "rgba(239,68,68,0.10)", legendBorder: "#ef4444",          legendColor: "#ef4444",          label: "<=15 dias" },
  warning:  { bg: "rgba(245,158,11,0.88)", color: "white",             border: "1px solid #f59e0b",          shadow: "0 0 6px rgba(245,158,11,0.6)", legendBg: "rgba(245,158,11,0.10)", legendBorder: "#f59e0b",          legendColor: "#f59e0b",          label: "<=20 dias" },
  normal:   { bg: "rgba(99,102,241,0.25)", color: "var(--indigo-11)",  border: "1px solid var(--indigo-6)",  shadow: "none",                         legendBg: "rgba(99,102,241,0.08)",legendBorder: "var(--indigo-6)", legendColor: "var(--indigo-11)", label: ">20 dias"  },
};

/* ── MiniCalendar ── */
function MiniCalendar({ year, month, markedDates, markedUsers }) {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay    = new Date(year, month, 1).getDay(); // 0=Sun
  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  // Check if any marked dates fall in this month
  const hasAnyThisMonth = Object.keys(markedUsers).some(ymd => {
    const [y, m] = ymd.split("-").map(Number);
    return y === year && m === month + 1;
  });

  return (
    <div style={{ background: "var(--gray-2)", border: "1px solid var(--gray-5)", borderRadius: 10, padding: "12px 10px", minWidth: 220 }}>
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: 13, color: "var(--gray-12)", marginBottom: 10, letterSpacing: "0.04em" }}>
        {MONTHS_PT[month]} {year}
        {hasAnyThisMonth && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: "var(--amber-11)", background: "var(--amber-3)", border: "1px solid var(--amber-6)", borderRadius: 999, padding: "1px 6px" }}>!</span>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2, marginBottom: 4 }}>
        {DAYS_PT.map((d) => (
          <div key={d} style={{ textAlign: "center", fontSize: 9, fontWeight: 700, color: "var(--gray-8)", padding: "2px 0", letterSpacing: "0.04em" }}>{d}</div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }}>
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const ymd = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          const urgency  = markedDates.get(ymd);
          const isMarked = !!urgency;
          const usersOnDay = isMarked ? (markedUsers[ymd] || []) : [];
          const today = new Date();
          const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === d;
          const us = urgency ? URGENCY_STYLE[urgency] : null;
          const tooltipText = usersOnDay.map((u) => {
            const days = u.daysUntil;
            const suffix = days < 0 ? " (VENCIDO)" : days === 0 ? " (hoje)" : " (" + days + " dias)";
            return (u.displayName || u.email) + suffix;
          }).join(", ");
          return (
            <div key={i} title={tooltipText} style={{
              textAlign: "center", fontSize: 11, padding: "3px 2px", borderRadius: 6, cursor: isMarked ? "help" : "default",
              background: isMarked ? us.bg : isToday ? "var(--indigo-3)" : "transparent",
              color: isMarked ? us.color : isToday ? "var(--indigo-11)" : "var(--gray-11)",
              fontWeight: isMarked || isToday ? 700 : 400,
              border: isMarked ? us.border : isToday ? "1px solid var(--indigo-6)" : "1px solid transparent",
              boxShadow: isMarked ? us.shadow : "none",
              textDecoration: urgency === "expired" ? "line-through" : "none",
            }}>{d}</div>
          );
        })}
      </div>
    </div>
  );
}

/* ── POSaldoList ── */
function POSaldoList({ pos }) {
  // Group by empresa
  const byEmpresa = useMemo(() => {
    const map = {};
    for (const po of pos) {
      const emp = po.empresa || "Sem Empresa";
      if (!map[emp]) map[emp] = { total: 0, utilizado: 0, pos: [] };
      map[emp].total     += parseFloat(po.saldoTotal)     || 0;
      map[emp].utilizado += parseFloat(po.saldoUtilizado) || 0;
      map[emp].pos.push(po);
    }
    return Object.entries(map).sort((a, b) => b[1].total - a[1].total);
  }, [pos]);

  if (byEmpresa.length === 0) {
    return <div style={{ color: "var(--gray-7)", fontSize: 13, padding: "16px 0" }}>Nenhuma PO cadastrada.</div>;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {byEmpresa.map(([empresa, data]) => {
        const pct = data.total > 0 ? Math.round((data.utilizado / data.total) * 100) : 0;
        const isAlerta = pct >= 80;
        const restante = data.total - data.utilizado;
        return (
          <div key={empresa} style={{
            padding: "12px 16px", borderRadius: 10,
            background: isAlerta ? "rgba(239,68,68,0.08)" : "var(--gray-2)",
            border: isAlerta ? "1.5px solid #ef4444" : "1px solid var(--gray-5)",
            boxShadow: isAlerta ? "0 0 12px rgba(239,68,68,0.35), inset 0 0 8px rgba(239,68,68,0.06)" : "none",
            transition: "all 0.15s",
          }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {isAlerta && <AlertTriangle size={14} style={{ color: "#ef4444", flexShrink: 0 }} />}
                <span style={{
                  fontSize: 12, fontWeight: 700,
                  padding: "2px 10px", borderRadius: 999,
                  background: isAlerta ? "rgba(239,68,68,0.15)" : "var(--violet-3)",
                  border: isAlerta ? "1px solid #ef4444" : "1px solid var(--violet-7)",
                  color: isAlerta ? "#ef4444" : "var(--violet-11)",
                  letterSpacing: "0.04em",
                }}>{empresa}</span>
              </div>
              <span style={{ fontSize: 13, fontWeight: 800, color: isAlerta ? "#ef4444" : "var(--gray-12)" }}>
                {pct}%
              </span>
            </div>
            {/* Progress bar */}
            <div style={{ height: 8, borderRadius: 999, background: "var(--gray-4)", overflow: "hidden", marginBottom: 6 }}>
              <div style={{
                height: "100%", borderRadius: 999,
                width: Math.min(pct, 100) + "%",
                background: isAlerta
                  ? "linear-gradient(90deg, #ef4444, #ff2d2d)"
                  : pct >= 60 ? "var(--amber-9)" : "var(--green-9)",
                boxShadow: isAlerta ? "0 0 8px rgba(239,68,68,0.8)" : "none",
                transition: "width 0.3s ease",
              }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--gray-9)" }}>
              <span>Utilizado: <strong style={{ color: "var(--amber-11)" }}>{fmtBRL(data.utilizado)}</strong></span>
              <span>Total: <strong style={{ color: "var(--green-11)" }}>{fmtBRL(data.total)}</strong></span>
              <span>Restante: <strong style={{ color: restante < 0 ? "#ef4444" : "var(--cyan-11)" }}>{fmtBRL(restante)}</strong></span>
            </div>
            {isAlerta && (
              <div style={{ marginTop: 6, fontSize: 11, fontWeight: 700, color: "#ef4444", display: "flex", alignItems: "center", gap: 4 }}>
                <AlertTriangle size={11} /> Atencao: {pct}% do saldo utilizado — limite de 80% excedido
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ── PO field labels ── */
const PO_FIELD_LABELS = {
  codigoPO: "Código PO",
  empresa: "Empresa",
  codigoProjeto: "Cod. Projeto (EXT)",
  saldoTotal: "Saldo Total",
  saldoUtilizado: "Saldo Utilizado",
};

const fmtFieldVal = (k, v) => {
  if (v == null || v === "") return "—";
  if (k === "saldoTotal" || k === "saldoUtilizado") return fmtBRL(v);
  return String(v);
};

/* ── Empty form ── */
const emptyForm = () => ({ codigoPO: "", empresa: "", codigoProjeto: "", saldoTotal: "", saldoUtilizado: "" });

export default function SubcontratadosTab({ currentUser }) {
  const [subView, setSubView]   = useState("alertas"); // "alertas" | "gerenciar"
  const [selectedUser, setSelectedUser] = useState(null);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [pos, setPos]           = useState([]);
  const [users, setUsers]       = useState([]);
  const [projectCodes, setProjectCodes] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm]         = useState(emptyForm());
  const [editingId, setEditingId]   = useState(null);
  const [saving, setSaving]         = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [errorMsg, setErrorMsg]     = useState("");
  const [expandedLogId, setExpandedLogId] = useState(null);
  const [poLogs, setPoLogs]             = useState({});
  const [logsLoading, setLogsLoading]   = useState({});

  /* Firestore subscriptions */
  useEffect(() => {
    const q = query(collection(db, "purchase_orders"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(q, (snap) => { setPos(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); setLoading(false); }, () => setLoading(false));
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = subscribeToUsers((data) => setUsers(data || []));
    return () => unsub();
  }, []);

  /* Load EXT codes from projects/{id}/codigosProjeto */
  useEffect(() => {
    import("firebase/firestore").then(({ getDocs, collection }) => {
      getDocs(collection(db, "projects")).then(async projectsSnap => {
        const codeSet = new Set();
        await Promise.all(
          projectsSnap.docs.map(pd =>
            getDocs(collection(db, "projects", pd.id, "codigosProjeto"))
              .then(snap => snap.docs.forEach(d => { const v = d.data().projeto; if (v) codeSet.add(v); }))
              .catch(() => {})
          )
        );
        setProjectCodes([...codeSet].sort((a, b) => a.localeCompare(b, "pt-BR")));
      }).catch(() => {});
    });
  }, []);

  /* Subcontracted users with dataFimContrato */
  const subcontratados = useMemo(() => users.filter((u) => {
    const c = (u?.contract || "").toLowerCase();
    return c.includes("sub") || c === "subcontratado";
  }), [users]);

  /* Build marked dates map for the 6 calendars — with urgency level */
  const { markedDates, markedUsers } = useMemo(() => {
    // markedDates: Map<ymd, "expired"|"critical"|"warning"|"normal">
    const dates  = new Map();
    const usersM = {};
    const now    = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfRange  = new Date(now.getFullYear(), now.getMonth(), 1);
    const limit         = new Date(now.getFullYear(), now.getMonth() + 6, 0); // end of +5 months
    for (const u of subcontratados) {
      const d = toLocalDate(u.dataFimContrato);
      if (!d || isNaN(d.getTime())) continue;
      const contractDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      if (contractDay < startOfRange) continue; // only from current month forward
      if (contractDay > limit) continue;
      const ymd = toYMD(contractDay);
      if (!ymd) continue;
      const daysUntil = Math.ceil((contractDay - todayMidnight) / 86400000);
      let urgency;
      if (daysUntil < 0)       urgency = "expired";   // already expired
      else if (daysUntil <= 15) urgency = "critical";  // neon red
      else if (daysUntil <= 20) urgency = "warning";   // amber
      else                      urgency = "normal";    // subtle
      // Keep highest urgency if multiple users on same date
      const prev = dates.get(ymd);
      const rank = { expired: 4, critical: 3, warning: 2, normal: 1 };
      if (!prev || rank[urgency] > rank[prev]) dates.set(ymd, urgency);
      if (!usersM[ymd]) usersM[ymd] = [];
      usersM[ymd].push({ ...u, daysUntil });
    }
    return { markedDates: dates, markedUsers: usersM };
  }, [subcontratados]);

  /* Selected month for calendar view */
  const today = new Date();
  const [calYear,  setCalYear]  = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth());

  const goCalPrev = () => {
    if (calMonth === 0) { setCalMonth(11); setCalYear(y => y - 1); }
    else setCalMonth(m => m - 1);
  };
  const goCalNext = () => {
    if (calMonth === 11) { setCalMonth(0); setCalYear(y => y + 1); }
    else setCalMonth(m => m + 1);
  };

  /* Contractors with expirations in the selected month */
  const contractorsInMonth = useMemo(() => {
    return subcontratados
      .map(u => {
        const d = toLocalDate(u.dataFimContrato);
        if (!d || isNaN(d.getTime())) return null;
        if (d.getFullYear() !== calYear || d.getMonth() !== calMonth) return null;
        const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        const contractDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        const daysUntil = Math.ceil((contractDay - todayMidnight) / 86400000);
        let urgency;
        if (daysUntil < 0)       urgency = "expired";
        else if (daysUntil <= 15) urgency = "critical";
        else if (daysUntil <= 20) urgency = "warning";
        else                      urgency = "normal";
        return { ...u, daysUntil, urgency };
      })
      .filter(Boolean)
      .sort((a, b) => a.daysUntil - b.daysUntil);
  }, [subcontratados, calYear, calMonth]);

  /* PO form handlers */
  const setField    = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const startNew    = () => { setForm(emptyForm()); setEditingId(null); setErrorMsg(""); setShowForm(true); };
  const startEdit   = (po) => { setForm({ codigoPO: po.codigoPO || "", empresa: po.empresa || "", codigoProjeto: po.codigoProjeto || "", saldoTotal: po.saldoTotal ?? "", saldoUtilizado: po.saldoUtilizado ?? "" }); setEditingId(po.id); setErrorMsg(""); setShowForm(true); };
  const cancelForm  = () => { setShowForm(false); setEditingId(null); setForm(emptyForm()); setErrorMsg(""); };

  const handleSave = async () => {
    if (!form.codigoPO.trim()) { setErrorMsg("Codigo PO e obrigatorio."); return; }
    setSaving(true); setErrorMsg("");
    try {
      const changedBy = auth?.currentUser?.displayName || auth?.currentUser?.email || currentUser?.email || "sistema";
      const payload = {
        codigoPO: form.codigoPO.trim(), empresa: form.empresa || "",
        codigoProjeto: form.codigoProjeto || "",
        saldoTotal:     form.saldoTotal     !== "" && form.saldoTotal     != null ? parseFloat(form.saldoTotal)     : null,
        saldoUtilizado: form.saldoUtilizado !== "" && form.saldoUtilizado != null ? parseFloat(form.saldoUtilizado) : null,
        updatedAt: serverTimestamp(), updatedBy: currentUser?.uid || "",
      };
      if (editingId) {
        const oldPo = pos.find(p => p.id === editingId);
        await updateDoc(doc(db, "purchase_orders", editingId), payload);
        // Log changed fields
        const logRef = collection(db, "purchase_orders", editingId, "changeLog");
        for (const k of Object.keys(PO_FIELD_LABELS)) {
          const oldVal = oldPo?.[k] ?? null;
          const newVal = payload[k] ?? null;
          const oldStr = fmtFieldVal(k, oldVal);
          const newStr = fmtFieldVal(k, newVal);
          if (oldStr !== newStr) {
            await addDoc(logRef, {
              field: k, fieldLabel: PO_FIELD_LABELS[k],
              oldValue: oldStr === "—" ? null : oldStr,
              newValue: newStr === "—" ? null : newStr,
              changedBy, changedAt: serverTimestamp(),
            });
          }
        }
        // Refresh log if expanded
        if (expandedLogId === editingId) loadLog(editingId);
      } else {
        const ref = await addDoc(collection(db, "purchase_orders"), { ...payload, createdAt: serverTimestamp() });
        // Log creation
        await addDoc(collection(db, "purchase_orders", ref.id, "changeLog"), {
          field: "_created", fieldLabel: "PO Criada",
          oldValue: null,
          newValue: payload.codigoPO,
          changedBy, changedAt: serverTimestamp(),
        });
      }
      cancelForm();
    } catch (err) { setErrorMsg("Erro ao salvar: " + (err?.message || "Tente novamente")); }
    finally { setSaving(false); }
  };

  const loadLog = useCallback(async (id) => {
    setLogsLoading(p => ({ ...p, [id]: true }));
    try {
      const snap = await getDocs(query(collection(db, "purchase_orders", id, "changeLog"), orderBy("changedAt", "desc")));
      setPoLogs(p => ({ ...p, [id]: snap.docs.map(d => ({ id: d.id, ...d.data() })) }));
    } catch (e) { console.error(e); }
    finally { setLogsLoading(p => ({ ...p, [id]: false })); }
  }, []);

  const toggleLog = useCallback((id) => {
    if (expandedLogId === id) { setExpandedLogId(null); return; }
    setExpandedLogId(id);
    loadLog(id);
  }, [expandedLogId, loadLog]);

  const handleDelete = async (id) => {
    if (!window.confirm("Excluir esta PO?")) return;
    setDeletingId(id);
    try { await deleteDoc(doc(db, "purchase_orders", id)); } catch (err) { alert("Erro ao excluir: " + err.message); }
    finally { setDeletingId(null); }
  };

  const totalSaldo     = pos.reduce((a, p) => a + (parseFloat(p.saldoTotal)     || 0), 0);
  const totalUtilizado = pos.reduce((a, p) => a + (parseFloat(p.saldoUtilizado) || 0), 0);
  const totalRestante  = totalSaldo - totalUtilizado;
  const alertCount     = [...markedDates.values()].filter((v) => v === "expired" || v === "critical").length
                       + pos.filter((p) => p.saldoTotal > 0 && ((p.saldoUtilizado || 0) / p.saldoTotal) >= 0.8).length;

  const btnStyle = (active, color) => ({
    display: "inline-flex", alignItems: "center", gap: 8,
    padding: "7px 16px", borderRadius: 8, fontSize: 12, fontWeight: 700,
    letterSpacing: "0.05em", cursor: "pointer", transition: "all 0.15s",
    border: active ? "2px solid var(--" + color + "-9)" : "1px solid var(--gray-6)",
    background: active ? "var(--" + color + "-3)" : "var(--gray-2)",
    color: active ? "var(--" + color + "-11)" : "var(--gray-11)",
  });

  return (
    <>
    <UserDetailsModal
      open={userModalOpen}
      onOpenChange={setUserModalOpen}
      user={selectedUser}
      currentUser={currentUser}
    />
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

      {/* Toolbar */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button type="button" onClick={() => setSubView("alertas")} style={btnStyle(subView === "alertas", "amber")}>
          <Bell size={14} />
          ALERTAS
          {alertCount > 0 && (
            <span style={{ fontSize: 10, fontWeight: 800, padding: "1px 6px", borderRadius: 999, background: "#ef4444", color: "white" }}>{alertCount}</span>
          )}
        </button>
        <button type="button" onClick={() => { setSubView("gerenciar"); setShowForm(false); }} style={btnStyle(subView === "gerenciar", "indigo")}>
          <ShoppingBag size={14} />
          GERENCIAR PURCHASE ORDERS (POs)
        </button>

        {/* Summary strip */}
        {pos.length > 0 && subView === "gerenciar" && (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 14px", borderRadius: 8, background: "var(--green-2)", border: "1px solid var(--green-6)" }}>
              <span style={{ fontSize: 11, color: "var(--green-9)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>Total</span>
              <span style={{ fontSize: 13, fontWeight: 800, color: "var(--green-11)" }}>{fmtBRL(totalSaldo)}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 14px", borderRadius: 8, background: "var(--amber-2)", border: "1px solid var(--amber-6)" }}>
              <span style={{ fontSize: 11, color: "var(--amber-9)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>Utilizado</span>
              <span style={{ fontSize: 13, fontWeight: 800, color: "var(--amber-11)" }}>{fmtBRL(totalUtilizado)}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 14px", borderRadius: 8, background: totalRestante < 0 ? "var(--red-2)" : "var(--cyan-2)", border: totalRestante < 0 ? "1px solid var(--red-6)" : "1px solid var(--cyan-6)" }}>
              <span style={{ fontSize: 11, color: totalRestante < 0 ? "var(--red-9)" : "var(--cyan-9)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>Restante</span>
              <span style={{ fontSize: 13, fontWeight: 800, color: totalRestante < 0 ? "var(--red-11)" : "var(--cyan-11)" }}>{fmtBRL(totalRestante)}</span>
            </div>
          </>
        )}
      </div>

      {/* ── ALERTAS VIEW ── */}
      {subView === "alertas" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

          {/* Contract end date — calendar + list side-by-side */}
          <div style={{ background: "var(--gray-1)", border: "1px solid var(--gray-5)", borderRadius: 12, padding: "16px 20px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
              <Bell size={15} style={{ color: "var(--amber-9)" }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--gray-12)" }}>Vencimento de Contratos — Subcontratados</span>
              <span style={{ fontSize: 11, fontWeight: 700, padding: "1px 8px", borderRadius: 999, background: "var(--amber-3)", border: "1px solid var(--amber-6)", color: "var(--amber-11)" }}>
                {subcontratados.filter((u) => { const d = toLocalDate(u.dataFimContrato); if (!d) return false; const now = new Date(); return d >= new Date(now.getFullYear(), now.getMonth(), 1); }).length} com data
              </span>
            </div>

            <div style={{ display: "flex", gap: 20, alignItems: "flex-start", flexWrap: "wrap" }}>
              {/* Left: single navigable calendar */}
              <div style={{ flexShrink: 0 }}>
                {/* Month nav header */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, minWidth: 240 }}>
                  <button type="button" onClick={goCalPrev} style={{ background: "none", border: "1px solid var(--gray-6)", borderRadius: 6, cursor: "pointer", color: "var(--gray-10)", padding: "3px 8px", fontSize: 14, lineHeight: 1 }}>‹</button>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "var(--gray-12)", letterSpacing: "0.04em" }}>
                    {MONTHS_PT[calMonth].toUpperCase()} DE {calYear}
                  </span>
                  <button type="button" onClick={goCalNext} style={{ background: "none", border: "1px solid var(--gray-6)", borderRadius: 6, cursor: "pointer", color: "var(--gray-10)", padding: "3px 8px", fontSize: 14, lineHeight: 1 }}>›</button>
                </div>
                <MiniCalendar year={calYear} month={calMonth} markedDates={markedDates} markedUsers={markedUsers} />
              </div>

              {/* Right: contractor list for selected month */}
              <div style={{ flex: 1, minWidth: 280 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: "var(--gray-9)", marginBottom: 10 }}>
                  {contractorsInMonth.length === 0
                    ? `Nenhum vencimento em ${MONTHS_PT[calMonth]}/${calYear}`
                    : `${contractorsInMonth.length} vencimento(s) em ${MONTHS_PT[calMonth]}/${calYear}`}
                </div>
                {contractorsInMonth.length === 0 ? (
                  <div style={{ color: "var(--gray-7)", fontSize: 13, padding: "24px 0", textAlign: "center", border: "1px dashed var(--gray-6)", borderRadius: 10 }}>
                    Nenhum contrato vence neste mês.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {contractorsInMonth.map((u) => {
                      const us = URGENCY_STYLE[u.urgency];
                      const dtFim = toLocalDate(u.dataFimContrato);
                      return (
                        <div key={u.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", borderRadius: 8, background: us.legendBg, border: `1px solid ${us.legendBorder}` }}>
                          {/* Avatar / initial */}
                          <div style={{ width: 34, height: 34, borderRadius: "50%", background: "var(--gray-4)", border: `1.5px solid ${us.legendBorder}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 800, color: us.legendColor, flexShrink: 0 }}>
                            {(u.displayName || u.email || "?")[0].toUpperCase()}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <button
                              type="button"
                              onClick={() => { setSelectedUser(u); setUserModalOpen(true); }}
                              style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 13, fontWeight: 700, color: "var(--gray-12)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%", textAlign: "left", textDecoration: "underline", textDecorationStyle: "dotted", textDecorationColor: "var(--gray-7)" }}
                            >
                              {u.displayName || u.email || u.id}
                            </button>
                            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4, marginTop: 3 }}>
                              {/* STATUS */}
                              {u.status && (() => {
                                const isAtivo = (u.status || "").toLowerCase() === "ativo";
                                return (
                                  <span style={{ background: isAtivo ? "var(--green-3)" : "var(--gray-3)", border: `1px solid ${isAtivo ? "var(--green-6)" : "var(--gray-6)"}`, borderRadius: 999, padding: "0 7px", fontSize: 10, fontWeight: 700, color: isAtivo ? "var(--green-11)" : "var(--gray-9)" }}>
                                    {u.status}
                                  </span>
                                );
                              })()}
                              {/* SQUAD(s) */}
                              {(u.squadRoles || []).slice(0, 2).map((sr, si) => (
                                <span key={si} style={{ background: "var(--cyan-3)", border: "1px solid var(--cyan-6)", borderRadius: 999, padding: "0 7px", fontSize: 10, fontWeight: 700, color: "var(--cyan-11)", whiteSpace: "nowrap" }}>{sr.squadName || sr.squad}</span>
                              ))}
                              {(u.squadRoles || []).length === 0 && <span style={{ fontSize: 10, color: "var(--gray-7)", fontStyle: "italic" }}>sem squad</span>}
                              {/* Cod. Projeto */}
                              {u.projectCode && <span style={{ background: "var(--amber-3)", border: "1px solid var(--amber-6)", borderRadius: 4, padding: "0 5px", fontSize: 10, fontWeight: 700, color: "var(--amber-11)" }}>{u.projectCode}</span>}
                              <span style={{ fontSize: 10, color: "var(--gray-8)" }}>· {fmtDatePT(dtFim)}</span>
                            </div>
                          </div>
                          <div style={{ flexShrink: 0, textAlign: "right" }}>
                            <span style={{ fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: us.legendBg, border: `1px solid ${us.legendBorder}`, color: us.legendColor }}>
                              {u.daysUntil < 0 ? "VENCIDO" : u.daysUntil === 0 ? "HOJE" : `${u.daysUntil}d`}
                            </span>
                            <div style={{ fontSize: 9, color: "var(--gray-8)", marginTop: 2, letterSpacing: "0.04em" }}>{us.label}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* PO Saldo usage */}
          <div style={{ background: "var(--gray-1)", border: "1px solid var(--gray-5)", borderRadius: 12, padding: "16px 20px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
              <ShoppingBag size={15} style={{ color: "var(--indigo-9)" }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--gray-12)" }}>Uso de Saldo por Empresa (POs)</span>
              {pos.filter((p) => p.saldoTotal > 0 && ((p.saldoUtilizado || 0) / p.saldoTotal) >= 0.8).length > 0 && (
                <span style={{ fontSize: 11, fontWeight: 700, padding: "1px 8px", borderRadius: 999, background: "rgba(239,68,68,0.15)", border: "1px solid #ef4444", color: "#ef4444" }}>
                  {pos.filter((p) => p.saldoTotal > 0 && ((p.saldoUtilizado || 0) / p.saldoTotal) >= 0.8).length} em alerta
                </span>
              )}
            </div>
            <POSaldoList pos={pos} />
          </div>
        </div>
      )}

      {/* ── GERENCIAR VIEW ── */}
      {subView === "gerenciar" && (
        <div style={{ background: "var(--gray-1)", border: "1px solid var(--gray-5)", borderRadius: 12, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderBottom: "1px solid var(--gray-5)", background: "var(--gray-2)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <ShoppingBag size={16} style={{ color: "var(--indigo-9)" }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--gray-12)" }}>Purchase Orders</span>
              <span style={{ fontSize: 11, fontWeight: 700, padding: "1px 8px", borderRadius: 999, background: "var(--indigo-3)", border: "1px solid var(--indigo-6)", color: "var(--indigo-11)" }}>{pos.length}</span>
            </div>
            {!showForm && (
              <button type="button" onClick={startNew} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 700, border: "1px solid var(--indigo-7)", background: "var(--indigo-9)", color: "white", cursor: "pointer" }}>
                <Plus size={13} /> Nova PO
              </button>
            )}
          </div>

          {/* Form */}
          {showForm && (
            <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--gray-5)", background: "rgba(99,102,241,0.04)" }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", color: "var(--indigo-11)", marginBottom: 12, textTransform: "uppercase" }}>
                {editingId ? "Editar PO" : "Nova PO"}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "120px 140px 170px 110px 110px 110px", gap: 10, alignItems: "end", maxWidth: 820 }}>
                <div>
                  <span style={S.lbl}>Codigo PO *</span>
                  <input type="text" value={form.codigoPO} onChange={(e) => setField("codigoPO", e.target.value)} placeholder="PO-2026-001" style={S.inp} />
                </div>
                <div>
                  <span style={S.lbl}>Empresa</span>
                  <select value={form.empresa || ""} onChange={(e) => setField("empresa", e.target.value)} style={{ ...S.inp, appearance: "none", cursor: "pointer" }}>
                    <option value="">-- Selecionar --</option>
                    {(FOUNDATION_OPTIONS || []).map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <span style={S.lbl}>Cod. Projeto (EXT)</span>
                  <select value={form.codigoProjeto || ""} onChange={(e) => setField("codigoProjeto", e.target.value)} style={{ ...S.inp, appearance: "none", cursor: "pointer" }}>
                    <option value="">-- Nenhuma --</option>
                    {projectCodes.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <span style={S.lbl}>Total (R$)</span>
                  <CurrencyInput value={form.saldoTotal} onChange={(v) => setField("saldoTotal", v)} />
                </div>
                <div>
                  <span style={S.lbl}>Utilizado (R$)</span>
                  <CurrencyInput value={form.saldoUtilizado} onChange={(v) => setField("saldoUtilizado", v)} />
                </div>
                {/* Saldo Restante inline */}
                {(() => {
                  const t = parseFloat(form.saldoTotal) || 0;
                  const u = parseFloat(form.saldoUtilizado) || 0;
                  const r = t - u;
                  const hasVals = form.saldoTotal !== "" || form.saldoUtilizado !== "";
                  const col = r < 0 ? "#ef4444" : "var(--green-11)";
                  const bg  = r < 0 ? "var(--red-2)" : "var(--green-2)";
                  const brd = r < 0 ? "1px solid var(--red-6)" : "1px solid var(--green-6)";
                  return (
                    <div>
                      <span style={S.lbl}>Restante</span>
                      <div style={{ height: 34, borderRadius: 8, background: hasVals ? bg : "var(--gray-3)", border: hasVals ? brd : "1px solid var(--gray-6)", display: "flex", alignItems: "center", padding: "0 10px", fontSize: 13, fontWeight: hasVals ? 700 : 400, color: hasVals ? col : "var(--gray-7)", boxSizing: "border-box" }}>
                        {hasVals ? fmtBRL(r) : "—"}
                      </div>
                    </div>
                  );
                })()}
              </div>
              {errorMsg && <div style={{ marginTop: 8, fontSize: 12, color: "#ef4444" }}>{errorMsg}</div>}
              <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                <button type="button" onClick={handleSave} disabled={saving} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 18px", borderRadius: 8, fontSize: 12, fontWeight: 700, background: "var(--indigo-9)", color: "white", border: "none", cursor: saving ? "wait" : "pointer", opacity: saving ? 0.7 : 1 }}>
                  <Check size={13} /> {saving ? "Salvando..." : (editingId ? "Salvar" : "Criar PO")}
                </button>
                <button type="button" onClick={cancelForm} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: 8, fontSize: 12, fontWeight: 600, background: "var(--gray-3)", color: "var(--gray-11)", border: "1px solid var(--gray-6)", cursor: "pointer" }}>
                  <X size={13} /> Cancelar
                </button>
              </div>
            </div>
          )}

          {/* Table */}
          {loading ? (
            <div style={{ padding: 32, textAlign: "center", color: "var(--gray-8)", fontSize: 13 }}>Carregando...</div>
          ) : pos.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", color: "var(--gray-7)", fontSize: 13 }}>Nenhuma Purchase Order cadastrada.</div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={TH}>Codigo PO</th>
                    <th style={TH}>Empresa</th>
                    <th style={TH}>Cod. Projeto</th>
                    <th style={{ ...TH, textAlign: "right" }}>Saldo Total</th>
                    <th style={{ ...TH, textAlign: "right" }}>Saldo Utilizado</th>
                    <th style={{ ...TH, textAlign: "right" }}>Saldo Restante</th>
                    <th style={{ ...TH, textAlign: "center" }}>Acoes</th>
                  </tr>
                </thead>
                <tbody>
                  {pos.map((po) => {
                    const total     = parseFloat(po.saldoTotal)     || 0;
                    const utilizado = parseFloat(po.saldoUtilizado) || 0;
                    const restante  = total - utilizado;
                    const hasVals   = po.saldoTotal != null || po.saldoUtilizado != null;
                    const pct       = total > 0 ? Math.round((utilizado / total) * 100) : 0;
                    const isAlerta  = pct >= 80;
                    return (
                      <React.Fragment key={po.id}>
                      <tr
                        onMouseEnter={(e) => e.currentTarget.style.background = "rgba(255,255,255,0.03)"}
                        onMouseLeave={(e) => e.currentTarget.style.background = isAlerta ? "rgba(239,68,68,0.04)" : "transparent"}
                        style={{ background: isAlerta ? "rgba(239,68,68,0.04)" : "transparent" }}
                      >
                        <td style={TD}><span style={{ fontWeight: 700, color: "var(--indigo-11)" }}>{po.codigoPO || "—"}</span></td>
                        <td style={TD}>
                          {po.empresa
                            ? <span style={{ display: "inline-block", padding: "2px 9px", borderRadius: 999, fontSize: 11, fontWeight: 700, background: "var(--violet-3)", border: "1px solid var(--violet-7)", color: "var(--violet-11)" }}>{po.empresa}</span>
                            : <span style={{ color: "var(--gray-7)", fontSize: 11 }}>—</span>}
                        </td>
                        <td style={TD}><span style={{ fontSize: 12, color: "var(--indigo-10)" }}>{po.codigoProjeto || "—"}</span></td>
                        <td style={{ ...TD, textAlign: "right" }}><span style={{ fontWeight: 600, color: "var(--green-11)" }}>{fmtBRL(po.saldoTotal)}</span></td>
                        <td style={{ ...TD, textAlign: "right" }}><span style={{ fontWeight: 600, color: "var(--amber-11)" }}>{fmtBRL(po.saldoUtilizado)}</span></td>
                        <td style={{ ...TD, textAlign: "right" }}>
                          <span style={{ fontWeight: 700, color: restante < 0 ? "#ef4444" : "var(--green-11)" }}>
                            {hasVals ? fmtBRL(restante) : "—"}
                          </span>
                          {isAlerta && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: "#ef4444" }}>{pct}%</span>}
                        </td>
                        <td style={{ ...TD, textAlign: "center" }}>
                          <div style={{ display: "flex", gap: 4, justifyContent: "center" }}>
                            <button type="button" onClick={() => startEdit(po)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--indigo-9)", padding: 4 }}><Pencil size={14} /></button>
                            <button type="button" onClick={() => handleDelete(po.id)} disabled={deletingId === po.id} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--red-9)", padding: 4, opacity: deletingId === po.id ? 0.5 : 1 }}><Trash2 size={14} /></button>
                            <button type="button" onClick={() => toggleLog(po.id)} title="Histórico" style={{ background: "none", border: "none", cursor: "pointer", color: expandedLogId === po.id ? "var(--amber-9)" : "var(--gray-8)", padding: 4 }}><History size={14} /></button>
                          </div>
                        </td>
                      </tr>
                      {expandedLogId === po.id && (
                        <tr>
                          <td colSpan={7} style={{ padding: 0, background: "rgba(245,158,11,0.03)", borderBottom: "1px solid var(--gray-5)" }}>
                            <div style={{ padding: "12px 20px" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                                <History size={13} style={{ color: "var(--amber-9)" }} />
                                <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", color: "var(--amber-11)", textTransform: "uppercase" }}>Histórico de Alterações — {po.codigoPO}</span>
                                {logsLoading[po.id] && <span style={{ fontSize: 11, color: "var(--gray-9)" }}>Carregando…</span>}
                              </div>
                              {!logsLoading[po.id] && (!poLogs[po.id] || poLogs[po.id].length === 0) && (
                                <div style={{ fontSize: 12, color: "var(--gray-7)" }}>Nenhuma alteração registrada.</div>
                              )}
                              {!logsLoading[po.id] && poLogs[po.id]?.length > 0 && (
                                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                                  <thead>
                                    <tr style={{ color: "var(--gray-9)" }}>
                                      {["Campo", "De", "Para", "Por", "Quando"].map(h => (
                                        <th key={h} style={{ padding: "4px 10px", fontWeight: 700, borderBottom: "1px solid var(--gray-5)", textAlign: "left" }}>{h}</th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {poLogs[po.id].map(entry => {
                                      const d = entry.changedAt?.toDate ? entry.changedAt.toDate() : null;
                                      const when = d ? d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
                                      return (
                                        <tr key={entry.id} style={{ borderBottom: "1px solid var(--gray-4)" }}>
                                          <td style={{ padding: "5px 10px", color: "var(--gray-11)", fontWeight: 600 }}>{entry.fieldLabel || entry.field}</td>
                                          <td style={{ padding: "5px 10px", color: "#f87171" }}>{entry.oldValue || "—"}</td>
                                          <td style={{ padding: "5px 10px", color: "#4ade80" }}>{entry.newValue || "—"}</td>
                                          <td style={{ padding: "5px 10px", color: "var(--gray-10)" }}>{entry.changedBy || "—"}</td>
                                          <td style={{ padding: "5px 10px", color: "var(--gray-9)" }}>{when}</td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ background: "var(--gray-2)" }}>
                    <td colSpan={3} style={{ ...TD, fontWeight: 700, fontSize: 11, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase" }}>TOTAL</td>
                    <td style={{ ...TD, textAlign: "right", fontWeight: 800, color: "var(--green-11)" }}>{fmtBRL(totalSaldo)}</td>
                    <td style={{ ...TD, textAlign: "right", fontWeight: 800, color: "var(--amber-11)" }}>{fmtBRL(totalUtilizado)}</td>
                    <td style={{ ...TD, textAlign: "right", fontWeight: 800, color: totalRestante < 0 ? "#ef4444" : "var(--green-11)" }}>{fmtBRL(totalRestante)}</td>
                    <td style={TD} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
    </>
  );
}
