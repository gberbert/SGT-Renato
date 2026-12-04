import React, { useEffect, useState, useCallback } from "react";
import { Save, ChevronDown, ChevronRight, Plus } from "lucide-react";
import ActualLineImport from "./ActualLineImport";
import { db, auth } from '../firebase';
import { collection, addDoc, serverTimestamp, getDocs } from 'firebase/firestore';
import {
  DEFAULT_CATEGORIES,
  subscribeToExpenses,
  saveExpenses,
  mergeWithDefaults,
  subscribeToExpensesEstab,
  saveExpensesEstab,
} from "../services/financeiroExpensesService";

const CAT_COLORS = {
  "Internal Charges Cost": { bg: "var(--indigo-2)", border: "var(--indigo-6)", text: "var(--indigo-11)", hdr: "var(--indigo-3)" },
  "Purchases and Others Cost": { bg: "var(--orange-2)", border: "var(--orange-6)", text: "var(--orange-11)", hdr: "var(--orange-3)" },
  "Travel Expenses Cost": { bg: "var(--teal-2)", border: "var(--teal-6)", text: "var(--teal-11)", hdr: "var(--teal-3)" },
};

function fmtCurrency(v) {
  if (!v && v !== 0) return "—";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}

function numVal(s) { return parseFloat(String(s || "0").replace(",", ".")) || 0; }

export default function FinanceiroExpenses({ projectCodes, months, readOnly = false, mode = "estimativa", snapshotData = null }) {
  const isEstab = mode === "estabilizacao";
  const isComp = mode === "comparativo";
  // When snapshotData is provided, override live estimativa data (read-only freeze)
  const isSnapshot = !!snapshotData;
  const [selectedCode, setSelectedCode] = useState("__TODOS__");
  const [data, setData] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [collapsed, setCollapsed] = useState({});
  // Actual line detail expansion (for saved import detail view)
  const [detailExpanded, setDetailExpanded] = useState({});
  const [allData, setAllData] = useState({});
  const [allDataEstab, setAllDataEstab] = useState({});
  // Pending import from ActualLineImport: { code, rows, months }
  const [pendingImport, setPendingImport] = useState(null);
  const [savingImport, setSavingImport] = useState(false);
  // Groups in the pending import table: collapsed by default (empty = all collapsed)
  const [pendingExpandedGroups, setPendingExpandedGroups] = useState({});
  // Subcategoria subgroups within each G/L group: also collapsed by default
  const [pendingExpandedSubgroups, setPendingExpandedSubgroups] = useState({});
  // GL account options for manual row dropdowns (loaded once when pendingImport is active)
  const [glOptions, setGlOptions] = useState([]);
  // Effective estimativa data: snapshot overrides live subscriptions (declared after allData)
  const effectiveAllData = isSnapshot ? (snapshotData || {}) : allData;

  // Subscribe to all codes for TODOS view
  useEffect(() => {
    if (!projectCodes?.length) return;
    const subscribeFn = isEstab ? subscribeToExpensesEstab : subscribeToExpenses;
    const unsubs = projectCodes.map((code) =>
      subscribeFn(code, (saved) => {
        setAllData((prev) => ({ ...prev, [code]: mergeWithDefaults(saved, code, months) }));
      })
    );
    return () => unsubs.forEach((u) => u && u());
  }, [projectCodes?.join(","), months.map((m) => m.ps).join(","), isEstab]);

  // For comparativo: also subscribe to estab data
  useEffect(() => {
    if (!isComp || !projectCodes?.length) return;
    const unsubs = projectCodes.map((code) =>
      subscribeToExpensesEstab(code, (saved) => {
        setAllDataEstab((prev) => ({ ...prev, [code]: mergeWithDefaults(saved, code, months) }));
      })
    );
    return () => unsubs.forEach((u) => u && u());
  }, [isComp, projectCodes?.join(","), months.map((m) => m.ps).join(",")]);

  // Subscribe to individual code for editing
  useEffect(() => {
    if (!selectedCode || selectedCode === "__TODOS__") { setData(null); return; }
    const subscribeFn = isEstab ? subscribeToExpensesEstab : subscribeToExpenses;
    const unsub = subscribeFn(selectedCode, (saved) => {
      setData(mergeWithDefaults(saved, selectedCode, months));
      setDirty(false);
    });
    return () => unsub();
  }, [selectedCode, months.map(m => m.ps).join(","), isEstab]);

  const setFieldLabel = useCallback((catName, fieldKey, label) => {
    setData((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next.categories[catName][fieldKey].label = label;
      return next;
    });
    setDirty(true);
  }, []);

  const setFieldValue = useCallback((catName, fieldKey, monthKey, value) => {
    setData((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next.categories[catName][fieldKey].values[monthKey] = numVal(value);
      return next;
    });
    setDirty(true);
  }, []);

  // ── ACTUAL LINE DETAIL inline editing helpers ──────────────────────────────
  const updateDetailRow = useCallback((rowIdx, patch) => {
    setData((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next.actualLineDetail[rowIdx] = { ...next.actualLineDetail[rowIdx], ...patch };
      return next;
    });
    setDirty(true);
  }, []);

  const deleteDetailRow = useCallback((rowIdx) => {
    setData((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next.actualLineDetail.splice(rowIdx, 1);
      return next;
    });
    setDirty(true);
  }, []);

  const renameDetailGroup = useCallback((oldName, newName) => {
    if (!newName.trim() || newName === oldName) return;
    setData((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next.actualLineDetail = next.actualLineDetail.map(r =>
        r.nomeAmigavel === oldName ? { ...r, nomeAmigavel: newName.trim() } : r
      );
      return next;
    });
    setDirty(true);
  }, []);

  const renameDetailSub = useCallback((groupName, oldSub, newSub) => {
    if (!newSub.trim() || newSub === oldSub) return;
    setData((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next.actualLineDetail = next.actualLineDetail.map(r =>
        r.nomeAmigavel === groupName && (r.subcategoria || '—') === oldSub
          ? { ...r, subcategoria: newSub.trim() === '—' ? '' : newSub.trim() }
          : r
      );
      return next;
    });
    setDirty(true);
  }, []);

  const setFieldRemoved = useCallback((catName, fieldKey, removed) => {
    setData((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      if (removed) {
        next.categories[catName][fieldKey].removed = true;
        // zero all values when removing
        Object.keys(next.categories[catName][fieldKey].values).forEach(mk => {
          next.categories[catName][fieldKey].values[mk] = 0;
        });
      } else {
        delete next.categories[catName][fieldKey].removed;
      }
      return next;
    });
    setDirty(true);
  }, []);

  // Track per-category "show removed rows" toggle
  const [showRemovedFor, setShowRemovedFor] = useState({});
  const toggleShowRemoved = (catName) => setShowRemovedFor(p => ({ ...p, [catName]: !p[catName] }));

  const toggleCat = (catName) => setCollapsed((p) => ({ ...p, [catName]: !p[catName] }));

  const handleSave = async () => {
    if (!selectedCode || !data) return;
    setSaving(true);
    try {
      if (isEstab) { await saveExpensesEstab(selectedCode, data); }
      else { await saveExpenses(selectedCode, data); }
      setDirty(false);
    }
    catch (e) { console.error(e); }
    finally { setSaving(false); }
  };

  // Compute column totals per category — skip removed rows
  function catMonthTotals(catName) {
    if (!data?.categories?.[catName]) return months.map(() => 0);
    const catFields = DEFAULT_CATEGORIES.find(c => c.name === catName)?.fields || [];
    return months.map(mo => {
      const mk = mo.ps.slice(0, 7);
      return catFields.reduce((sum, f) => {
        if (data.categories[catName][f.key]?.removed) return sum;
        return sum + numVal(data.categories[catName][f.key]?.values?.[mk]);
      }, 0);
    });
  }

  function grandTotals() {
    // Sum DEFAULT_CATEGORIES (manual entries) + actualLineDetail groups (variable Actual Line imports)
    // actualLineDetail stores its own values independently — NOT inside the category fields
    return months.map((mo) => {
      const mk = mo.ps.slice(0, 7);
      const catSum = DEFAULT_CATEGORIES.reduce((sum, cat) => {
        if (!data?.categories?.[cat.name]) return sum;
        const catFields = DEFAULT_CATEGORIES.find(c => c.name === cat.name)?.fields || [];
        return sum + catFields.reduce((s, f) => {
          if (data.categories[cat.name][f.key]?.removed) return s;
          return s + numVal(data.categories[cat.name][f.key]?.values?.[mk]);
        }, 0);
      }, 0);
      // Add actualLineDetail group totals for this month (independent of categories)
      const detailSum = data?.actualLineDetail?.length
        ? data.actualLineDetail.reduce((s, r) => s + (r.values?.[mk] || 0), 0)
        : 0;
      return Math.round((catSum + detailSum) * 100) / 100;
    });
  }

  if (projectCodes.length === 0) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: "var(--gray-8)", fontSize: 14 }}>
        Nenhum código de projeto encontrado. Configure os projetos nos dados dos membros do time.
      </div>
    );
  }

  // ── COMPARATIVO MODE ───────────────────────────────────────────────────────
  const [compObs, setCompObs] = useState({});
  const [savedCompObs, setSavedCompObs] = useState({});
  const [savingObs, setSavingObs] = useState({});

  const handleSaveObsExpenses = async (obsKey) => {
    const obs = compObs[obsKey] || "";
    setSavingObs(prev => ({ ...prev, [obsKey]: true }));
    try {
      const targetCodes = selectedCode === "__TODOS__" ? projectCodes : [selectedCode];
      for (const code of targetCodes) {
        const d = allData[code];
        if (!d) continue;
        const updated = { ...d, compObservations: { ...(d.compObservations || {}), [obsKey]: obs } };
        await saveExpenses(code, updated);
      }
      setSavedCompObs(prev => ({ ...prev, [obsKey]: obs }));
    } catch (e) { console.error(e); }
    finally { setSavingObs(prev => ({ ...prev, [obsKey]: false })); }
  };

  if (isComp) {
    const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const mo0 = months[0];
    const mk0 = mo0.ps.slice(0, 7);
    const getCatFieldTotal = (catName, fKey, mk, dataMap) =>
      projectCodes.reduce((sum, code) => {
        const d = dataMap[code];
        return sum + numVal(d?.categories?.[catName]?.[fKey]?.values?.[mk]);
      }, 0);
    const getCatTotal = (catName, mk, dataMap) =>
      (DEFAULT_CATEGORIES.find(c => c.name === catName)?.fields || []).reduce(
        (sum, f) => sum + getCatFieldTotal(catName, f.key, mk, dataMap), 0
      );
    const getLabel = (catName, fKey) => {
      for (const code of projectCodes) {
        const lbl = allData[code]?.categories?.[catName]?.[fKey]?.label;
        if (lbl) return lbl;
      }
      return DEFAULT_CATEGORIES.find(c => c.name === catName)?.fields.find(f => f.key === fKey)?.defaultLabel || fKey;
    };

    // Filter by selected project code
    const filteredCodes = selectedCode === "__TODOS__" ? projectCodes : (projectCodes.includes(selectedCode) ? [selectedCode] : projectCodes);

    // Build flat rows list across all categories + actualLineDetail groups
    const allRows = [];
    for (const cat of DEFAULT_CATEGORIES) {
      for (const f of cat.fields) {
        const estima = r2(filteredCodes.reduce((s, code) => s + numVal(allData[code]?.categories?.[cat.name]?.[f.key]?.values?.[mk0]), 0));
        const estab = r2(filteredCodes.reduce((s, code) => s + numVal(allDataEstab[code]?.categories?.[cat.name]?.[f.key]?.values?.[mk0]), 0));
        if (estima === 0 && estab === 0) continue;
        allRows.push({ cat, f, estima, estab });
      }
    }
    // Add actualLineDetail groups as extra rows
    const detailNomesEstima = new Set();
    const detailNomesEstab = new Set();
    filteredCodes.forEach(code => {
      (allData[code]?.actualLineDetail || []).forEach(r => { if (r.nomeAmigavel) detailNomesEstima.add(r.nomeAmigavel); });
      (allDataEstab[code]?.actualLineDetail || []).forEach(r => { if (r.nomeAmigavel) detailNomesEstab.add(r.nomeAmigavel); });
    });
    const allDetailNames = [...new Set([...detailNomesEstima, ...detailNomesEstab])].sort();
    for (const nome of allDetailNames) {
      const estima = r2(filteredCodes.reduce((s, code) => s + (allData[code]?.actualLineDetail || []).filter(r => r.nomeAmigavel === nome).reduce((ss, r) => ss + (r.values?.[mk0] || 0), 0), 0));
      const estab = r2(filteredCodes.reduce((s, code) => s + (allDataEstab[code]?.actualLineDetail || []).filter(r => r.nomeAmigavel === nome).reduce((ss, r) => ss + (r.values?.[mk0] || 0), 0), 0));
      if (estima === 0 && estab === 0) continue;
      allRows.push({ cat: null, f: null, nome, estima, estab, isDetail: true });
    }
    const grandEstima = r2(allRows.reduce((s, r) => s + r.estima, 0));
    const grandEstab = r2(allRows.reduce((s, r) => s + r.estab, 0));
    const grandDiff = r2(grandEstab - grandEstima);
    const grandDiffColor = Math.abs(grandDiff) < 0.01 ? "var(--gray-7)" : grandDiff > 0 ? "var(--green-11)" : "var(--red-11)";

    const B2 = { padding: "6px 8px", fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", borderBottom: "2px solid var(--gray-4)", whiteSpace: "nowrap", background: "var(--gray-2)", position: "sticky", top: 0, zIndex: 2 };
    const D2 = { padding: "6px 8px", fontSize: 12, borderBottom: "1px solid var(--gray-3)", whiteSpace: "nowrap", verticalAlign: "middle" };

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {/* Project selector */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <label style={{ fontSize: 11, fontWeight: 600, color: "var(--gray-10)", whiteSpace: "nowrap" }}>Projeto:</label>
          <button type="button" onClick={() => setSelectedCode("__TODOS__")} style={{ padding: "3px 10px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer", border: selectedCode === "__TODOS__" ? "1px solid var(--indigo-7)" : "1px solid var(--gray-6)", background: selectedCode === "__TODOS__" ? "var(--indigo-3)" : "var(--gray-2)", color: selectedCode === "__TODOS__" ? "var(--indigo-11)" : "var(--gray-10)", transition: "all 0.15s" }}>TODOS</button>
          {projectCodes.map((code) => (
            <button key={code} type="button" onClick={() => setSelectedCode(code)} style={{ padding: "3px 10px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer", border: selectedCode === code ? "1px solid var(--amber-7)" : "1px solid var(--gray-6)", background: selectedCode === code ? "var(--amber-3)" : "var(--gray-2)", color: selectedCode === code ? "var(--amber-11)" : "var(--gray-10)", transition: "all 0.15s" }}>{code}</button>
          ))}
        </div>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#818cf8", textTransform: "uppercase", letterSpacing: "0.06em" }}>
          ⚖️ COMPARATIVO EXPENSES — {mo0.label.toUpperCase()}
          <span style={{ fontSize: 10, fontWeight: 400, color: "var(--gray-7)", textTransform: "none", letterSpacing: 0, marginLeft: 8 }}>{allRows.length} linhas</span>
        </div>
        <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid rgba(99,102,241,0.3)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
            <thead>
              <tr style={{ background: "rgba(99,102,241,0.08)" }}>
                <th style={{ ...B2, textAlign: "left" }}>CATEGORIA</th>
                <th style={{ ...B2, textAlign: "left" }}>DESCRIÇÃO</th>
                <th style={{ ...B2, textAlign: "right", color: "var(--indigo-11)", lineHeight: 1.3 }}>
                  <div>ESTIMATIVA</div>
                  {allRows.length > 0 && <div style={{ fontSize: 11, fontWeight: 600, marginTop: 2 }}>{fmtCurrency(grandEstima)}</div>}
                </th>
                <th style={{ ...B2, textAlign: "right", color: "#34d399", lineHeight: 1.3 }}>
                  <div>ESTABILIZAÇÃO</div>
                  {allRows.length > 0 && <div style={{ fontSize: 11, fontWeight: 600, marginTop: 2 }}>{fmtCurrency(grandEstab)}</div>}
                </th>
                <th style={{ ...B2, textAlign: "right", color: "#818cf8", lineHeight: 1.3 }}>
                  <div>DIFERENÇA</div>
                  {allRows.length > 0 && <div style={{ fontSize: 11, fontWeight: 700, color: grandDiffColor, marginTop: 2 }}>{Math.abs(grandDiff) < 0.01 ? "=" : grandDiff > 0 ? `+${fmtCurrency(grandDiff)}` : fmtCurrency(grandDiff)}</div>}
                </th>
                <th style={{ ...B2, textAlign: "left", color: "var(--gray-10)", minWidth: 200 }}>OBSERVAÇÃO</th>
              </tr>
            </thead>
            <tbody>
              {allRows.map((row, i) => {
                if (row.isDetail) {
                  const diff = r2(row.estab - row.estima);
                  const diffColor = Math.abs(diff) < 0.01 ? "var(--gray-7)" : diff > 0 ? "var(--green-11)" : "var(--red-11)";
                  return (
                    <tr key={`detail-${row.nome}`} style={{ background: i % 2 === 0 ? undefined : "var(--gray-1)" }}>
                      <td style={{ ...D2, textAlign: "left" }}>
                        <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: 'rgba(6,182,212,0.15)', border: '1px solid rgba(6,182,212,0.4)', color: 'var(--cyan-11)', whiteSpace: "nowrap" }}>📊 Actual Line</span>
                      </td>
                      <td style={{ ...D2, textAlign: "left", fontWeight: 600, color: "var(--cyan-11)" }}>{row.nome}</td>
                      <td style={{ ...D2, textAlign: "right", fontWeight: 600, color: row.estima !== 0 ? "var(--indigo-11)" : "var(--gray-7)", fontVariantNumeric: "tabular-nums" }}>{row.estima !== 0 ? fmtCurrency(row.estima) : "—"}</td>
                      <td style={{ ...D2, textAlign: "right", fontWeight: 600, color: row.estab !== 0 ? "#34d399" : "var(--gray-7)", fontVariantNumeric: "tabular-nums" }}>{row.estab !== 0 ? fmtCurrency(row.estab) : "—"}</td>
                      <td style={{ ...D2, textAlign: "right", fontWeight: 700, color: diffColor, fontVariantNumeric: "tabular-nums" }}>{Math.abs(diff) < 0.01 ? "=" : diff > 0 ? `+${fmtCurrency(diff)}` : fmtCurrency(diff)}</td>
                      <td style={{ ...D2, textAlign: "left", padding: "3px 6px" }} />
                    </tr>
                  );
                }
                const { cat, f, estima, estab } = row;
                const colors = CAT_COLORS[cat.name] || CAT_COLORS["Internal Charges Cost"];
                const diff = r2(estab - estima);
                const diffColor = Math.abs(diff) < 0.01 ? "var(--gray-7)" : diff > 0 ? "var(--green-11)" : "var(--red-11)";
                return (
                  <tr key={`${cat.name}-${f.key}`} style={{ background: i % 2 === 0 ? undefined : "var(--gray-1)" }}>
                    <td style={{ ...D2, textAlign: "left" }}>
                      <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: `${colors.hdr}`, border: `1px solid ${colors.border}`, color: colors.text, whiteSpace: "nowrap" }}>{cat.name.replace(" Cost", "")}</span>
                    </td>
                    <td style={{ ...D2, textAlign: "left", fontWeight: 500, color: "var(--gray-12)" }}>{getLabel(cat.name, f.key)}</td>
                    <td style={{ ...D2, textAlign: "right", fontWeight: 600, color: estima !== 0 ? "var(--indigo-11)" : "var(--gray-7)", fontVariantNumeric: "tabular-nums" }}>{estima !== 0 ? fmtCurrency(estima) : "—"}</td>
                    <td style={{ ...D2, textAlign: "right", fontWeight: 600, color: estab !== 0 ? "#34d399" : "var(--gray-7)", fontVariantNumeric: "tabular-nums" }}>{estab !== 0 ? fmtCurrency(estab) : "—"}</td>
                    <td style={{ ...D2, textAlign: "right", fontWeight: 700, color: diffColor, fontVariantNumeric: "tabular-nums" }}>{Math.abs(diff) < 0.01 ? "=" : diff > 0 ? `+${fmtCurrency(diff)}` : fmtCurrency(diff)}</td>
                    <td style={{ ...D2, textAlign: "left", padding: "3px 6px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <input type="text" value={compObs[`${cat.name}-${f.key}`] || ""} placeholder="Observação…"
                          onChange={e => setCompObs(prev => ({ ...prev, [`${cat.name}-${f.key}`]: e.target.value }))}
                          style={{ flex: 1, minWidth: 140, padding: "3px 7px", fontSize: 11, borderRadius: 5, border: compObs[`${cat.name}-${f.key}`] ? "1px solid rgba(99,102,241,0.6)" : "1px solid var(--gray-5)", background: compObs[`${cat.name}-${f.key}`] ? "rgba(99,102,241,0.06)" : "transparent", color: "var(--gray-12)", outline: "none" }}
                        />
                        {compObs[`${cat.name}-${f.key}`] && (
                          <button type="button" onClick={() => handleSaveObsExpenses(`${cat.name}-${f.key}`)} disabled={!!savingObs[`${cat.name}-${f.key}`]}
                            title={savedCompObs[`${cat.name}-${f.key}`] === compObs[`${cat.name}-${f.key}`] ? "Observação salva ✓" : "Salvar observação"}
                            style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 26, height: 26, borderRadius: 6, border: "none", background: savingObs[`${cat.name}-${f.key}`] ? "var(--gray-6)" : savedCompObs[`${cat.name}-${f.key}`] === compObs[`${cat.name}-${f.key}`] ? "#16a34a" : "#4f46e5", color: "white", cursor: savingObs[`${cat.name}-${f.key}`] ? "not-allowed" : "pointer", flexShrink: 0, transition: "all 0.15s" }}>
                            <Save size={12} />
                          </button>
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
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Project selector + Save */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <label style={{ fontSize: 12, fontWeight: 600, color: "var(--gray-10)", whiteSpace: "nowrap" }}>Código do Projeto:</label>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" onClick={() => setSelectedCode("__TODOS__")} style={{ padding: "4px 12px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer", border: selectedCode === "__TODOS__" ? "1px solid var(--indigo-7)" : "1px solid var(--gray-6)", background: selectedCode === "__TODOS__" ? "var(--indigo-3)" : "var(--gray-2)", color: selectedCode === "__TODOS__" ? "var(--indigo-11)" : "var(--gray-10)", transition: "all 0.15s" }}>TODOS</button>
          {projectCodes.map((code) => (
            <button key={code} type="button" onClick={() => setSelectedCode(code)} style={{ padding: "4px 12px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer", border: selectedCode === code ? "1px solid var(--amber-7)" : "1px solid var(--gray-6)", background: selectedCode === code ? "var(--amber-3)" : "var(--gray-2)", color: selectedCode === code ? "var(--amber-11)" : "var(--gray-10)", transition: "all 0.15s" }}>{code}</button>
          ))}
        </div>
        {/* Import button — estimativa OR estabilização, only when a specific EXT is selected */}
        {!isComp && !readOnly && selectedCode !== "__TODOS__" && (
          <ActualLineImport
            projectCode={selectedCode}
            months={months}
            onImported={(rows, importMonths) => {
              setPendingImport({ code: selectedCode, rows: rows.map(r => ({ ...r, _edited: false })), months: importMonths || months, isEstab });
              setPendingExpandedGroups({});
              setPendingExpandedSubgroups({});
              // Load GL account options for manual row dropdowns
              getDocs(collection(db, 'financeiro_gl_accounts')).then(snap => {
                setGlOptions(snap.docs.map(d => d.data()).filter(d => d.nomeAmigavel));
              }).catch(() => {});
            }}
          />
        )}
        {/* Manual standalone entry — same form as import, without needing Excel */}
        {!isComp && !readOnly && selectedCode !== "__TODOS__" && !pendingImport && (
          <button type="button" onClick={() => {
            setPendingImport({
              code: selectedCode,
              rows: [{ glAcct: '', nomeAmigavel: '', subcategoria: '', taxonomia: '', category: 'Purchases and Others Cost', tipoCusto: '', comment: '', values: {}, hasMapping: false, _edited: true, _isManual: true }],
              months: months,
              isEstab,
              isManual: true,
            });
            setPendingExpandedGroups({});
            setPendingExpandedSubgroups({});
            getDocs(collection(db, 'financeiro_gl_accounts')).then(snap => {
              setGlOptions(snap.docs.map(d => d.data()).filter(d => d.nomeAmigavel));
            }).catch(() => {});
          }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 12px', borderRadius: 7, fontSize: 12, fontWeight: 700, border: '1px solid rgba(6,182,212,0.6)', background: 'rgba(6,182,212,0.08)', color: 'var(--cyan-11)', cursor: 'pointer', transition: 'all 0.15s' }}>
            ✚ Lançamento manual
          </button>
        )}
        {readOnly && (
          <span style={{ fontSize: 11, color: "var(--red-11)", fontWeight: 600, background: "var(--red-2)", border: "1px solid var(--red-6)", padding: "3px 10px", borderRadius: 6 }}>
            🔒 Leitura — controle fechado
          </span>
        )}
        {!readOnly && dirty && (
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            style={{
              marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6,
              padding: "6px 16px", borderRadius: 7, fontSize: 12, fontWeight: 700,
              border: "none",
              background: isEstab ? "rgba(16,185,129,0.9)" : "var(--indigo-9)",
              color: "white",
              cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.7 : 1,
            }}
          >
            <Save size={13} />
            {saving ? "Salvando…" : isEstab ? "Salvar Estabilização" : "Salvar alterações"}
          </button>
        )}
      </div>

      {selectedCode === "__TODOS__" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ fontSize: 11, color: "var(--gray-8)" }}>Totais agregados por categoria — somente leitura. Selecione um projeto para editar.</div>
          {/* ── TOTAL GERAL row — sums all categories + actualLineDetail across all project codes ── */}
          {(() => {
            const grandTotByMonth = months.map(mo => {
              const mk = mo.ps.slice(0, 7);
              const catSum = projectCodes.reduce((sum, code) => {
                const d = effectiveAllData[code];
                if (!d?.categories) return sum;
                return sum + DEFAULT_CATEGORIES.reduce((cs, cat) => {
                  return cs + (cat.fields || []).reduce((fs, f) => {
                    if (d.categories[cat.name]?.[f.key]?.removed) return fs;
                    return fs + numVal(d.categories[cat.name]?.[f.key]?.values?.[mk]);
                  }, 0);
                }, 0);
              }, 0);
              const detailSum = projectCodes.reduce((sum, code) => {
                const d = effectiveAllData[code];
                return sum + (d?.actualLineDetail || []).reduce((s, r) => s + (r.values?.[mk] || 0), 0);
              }, 0);
              return Math.round((catSum + detailSum) * 100) / 100;
            });
            const grandTotal = grandTotByMonth.reduce((s, v) => s + v, 0);
            if (grandTotal === 0 && grandTotByMonth.every(v => v === 0)) return null;
            return (
              <div style={{ borderRadius: 8, background: "var(--gray-3)", border: "1px solid var(--gray-5)", overflow: "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", padding: "8px 14px" }}>
                  <span style={{ fontWeight: 700, fontSize: 12, color: "var(--gray-11)", flexShrink: 0, width: 300, minWidth: 300 }}>TOTAL GERAL</span>
                  <div style={{ display: "flex", gap: 0, flex: "1 1 auto" }}>
                    {grandTotByMonth.map((v, i) => (
                      <div key={months[i].ps} style={{ textAlign: "center", flex: "1 1 0", minWidth: 80 }}>
                        <div style={{ fontSize: 9, fontWeight: 600, color: "var(--gray-9)" }}>{months[i].label.toUpperCase()}</div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: v !== 0 ? (v > 0 ? "var(--indigo-11)" : "var(--red-11)") : "var(--gray-7)" }}>
                          {v !== 0 ? fmtCurrency(v) : "—"}
                        </div>
                      </div>
                    ))}
                    <div style={{ textAlign: "center", flex: "1 1 0", minWidth: 80, borderLeft: "1px solid var(--gray-5)", paddingLeft: 8 }}>
                      <div style={{ fontSize: 9, fontWeight: 600, color: "var(--gray-9)" }}>TOTAL</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: grandTotal !== 0 ? (grandTotal > 0 ? "var(--indigo-11)" : "var(--red-11)") : "var(--gray-7)" }}>
                        {grandTotal !== 0 ? fmtCurrency(grandTotal) : "—"}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
          {/* actualLineDetail groups aggregated across all project codes */}
          {(() => {
            const fmtD = (v) => v ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 }).format(v) : '—';
            // Collect all nomeAmigavel groups from all codes
            const allGroups = {};
            for (const code of projectCodes) {
              const d = effectiveAllData[code];
              if (!d?.actualLineDetail?.length) continue;
              for (const r of d.actualLineDetail) {
                const nome = r.nomeAmigavel;
                if (!nome) continue;
                if (!allGroups[nome]) allGroups[nome] = {};
                for (const [ym, val] of Object.entries(r.values || {})) {
                  allGroups[nome][ym] = Math.round(((allGroups[nome][ym] || 0) + (val || 0)) * 100) / 100;
                }
              }
            }
            const groupNames = Object.keys(allGroups).sort();
            if (!groupNames.length) return null;
            return groupNames.map(nome => {
              const valsByMonth = months.map(mo => allGroups[nome][mo.ps.slice(0,7)] || 0);
              const total = valsByMonth.reduce((s, v) => s + v, 0);
              const hasVal = total !== 0 || valsByMonth.some(v => v !== 0);
              if (!hasVal) return null;
              return (
                <div key={'grp-'+nome} style={{ borderRadius: 10, border: '1px solid rgba(6,182,212,0.4)', overflow: 'hidden', background: 'rgba(6,182,212,0.02)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 0, padding: '10px 14px', background: 'rgba(6,182,212,0.08)' }}>
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--cyan-11)', width: 300, minWidth: 300, flexShrink: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nome}</span>
                    <div style={{ display: 'flex', gap: 0, flex: '1 1 auto', overflowX: 'auto' }}>
                      {valsByMonth.map((v, i) => (
                        <div key={i} style={{ textAlign: 'center', flex: '1 1 0', minWidth: 80 }}>
                          <div style={{ fontSize: 9, fontWeight: 600, color: 'var(--cyan-11)', opacity: 0.7 }}>{months[i].label.toUpperCase()}</div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: v !== 0 ? (v > 0 ? 'var(--cyan-11)' : 'var(--red-11)') : 'var(--gray-7)' }}>{v !== 0 ? fmtD(v) : '—'}</div>
                        </div>
                      ))}
                      <div style={{ textAlign: 'center', flex: '1 1 0', minWidth: 80, borderLeft: '1px solid rgba(6,182,212,0.3)', paddingLeft: 8 }}>
                        <div style={{ fontSize: 9, fontWeight: 600, color: 'var(--cyan-11)', opacity: 0.7 }}>TOTAL</div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: total !== 0 ? (total > 0 ? 'var(--cyan-11)' : 'var(--red-11)') : 'var(--gray-7)' }}>{total !== 0 ? fmtD(total) : '—'}</div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            });
          })()}
          {DEFAULT_CATEGORIES.map((cat) => {
            const colors = CAT_COLORS[cat.name] || CAT_COLORS["Internal Charges Cost"];
            const catMonthTotals = months.map((mo) => {
              const mk = mo.ps.slice(0, 7);
              return projectCodes.reduce((sum, code) => {
                const d = effectiveAllData[code];
                if (!d?.categories?.[cat.name]) return sum;
                return sum + cat.fields.reduce((fs, f) => fs + numVal(d.categories[cat.name][f.key]?.values?.[mk]), 0);
              }, 0);
            });
            const catTotal = catMonthTotals.reduce((s, v) => s + v, 0);
            // Hide categories with all zeros
            if (catTotal === 0 && catMonthTotals.every(v => v === 0)) return null;
            return (
              <div key={cat.name} style={{ borderRadius: 10, border: `1px solid ${colors.border}`, overflow: "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: colors.hdr }}>
                  <span style={{ fontWeight: 700, fontSize: 13, color: colors.text, whiteSpace: "nowrap", flexShrink: 0, width: 300, minWidth: 300 }}>{cat.name}</span>
                  <div style={{ display: "flex", gap: 0, flex: "1 1 auto", overflowX: "auto" }}>
                    {catMonthTotals.map((v, i) => (
                      <div key={i} style={{ textAlign: "center", flex: "1 1 0", minWidth: 80 }}>
                        <div style={{ fontSize: 9, fontWeight: 600, color: colors.text, opacity: 0.7 }}>{months[i].label.toUpperCase()}</div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: v !== 0 ? (v > 0 ? colors.text : "var(--red-11)") : "var(--gray-7)" }}>{v !== 0 ? fmtCurrency(v) : "—"}</div>
                      </div>
                    ))}
                    <div style={{ textAlign: "center", flex: "1 1 0", minWidth: 80, borderLeft: `1px solid ${colors.border}`, paddingLeft: 8 }}>
                      <div style={{ fontSize: 9, fontWeight: 600, color: colors.text, opacity: 0.7 }}>TOTAL</div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: catTotal !== 0 ? (catTotal > 0 ? colors.text : "var(--red-11)") : "var(--gray-7)" }}>{catTotal !== 0 ? fmtCurrency(catTotal) : "—"}</div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : !data ? (
        <div style={{ padding: 32, textAlign: "center", color: "var(--gray-7)" }}>Carregando…</div>
      ) : (
        <>
          {/* Grand total row — always uses catTotals (DEFAULT_CATEGORIES); import groups are stored inside categories */}
          {(() => {
            const tots = grandTotals();
            // Build per-month detail breakdown from actualLineDetail (for annotation only)
            const detailGroups = data?.actualLineDetail?.length
              ? [...new Set(data.actualLineDetail.map(r => r.nomeAmigavel).filter(Boolean))]
              : [];
            return (
              <div style={{ borderRadius: 8, background: "var(--gray-3)", border: "1px solid var(--gray-5)", overflow: "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", padding: "8px 14px" }}>
                  <div style={{ flexShrink: 0, width: 300, minWidth: 300, paddingRight: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "var(--gray-11)" }}>TOTAL GERAL</div>
                    {detailGroups.length > 0 && (
                      <div style={{ fontSize: 9, color: "var(--gray-7)", marginTop: 1 }}>
                        inclui: {detailGroups.join(' · ')} + outras categorias
                      </div>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 0, flex: "1 1 auto" }}>
                    {months.map((mo, i) => {
                      const tot = tots[i];
                      const groupBreakdown = detailGroups.map(nome => {
                        const ym = mo.ps.slice(0, 7);
                        const v = data.actualLineDetail
                          .filter(r => r.nomeAmigavel === nome)
                          .reduce((s, r) => s + (r.values?.[ym] || 0), 0);
                        return v !== 0 ? `${nome}: ${fmtCurrency(v)}` : null;
                      }).filter(Boolean);
                      return (
                        <div key={mo.ps} style={{ textAlign: "center", flex: "1 1 0", minWidth: 90 }}>
                          <div style={{ fontSize: 9, color: "var(--gray-9)", fontWeight: 600 }}>{mo.label.toUpperCase()}</div>
                          <div
                            title={groupBreakdown.length > 0 ? groupBreakdown.join('\n') : undefined}
                            style={{ fontSize: 13, fontWeight: 700, color: tot !== 0 ? (tot > 0 ? "var(--indigo-11)" : "var(--red-11)") : "var(--gray-7)", cursor: groupBreakdown.length > 0 ? 'help' : undefined }}
                          >
                            {tot !== 0 ? fmtCurrency(tot) : "—"}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* ── PENDING ACTUAL LINE IMPORT SECTION ── */}
          {pendingImport && pendingImport.code === selectedCode && (
            <div style={{ borderRadius: 10, border: '2px dashed var(--cyan-7)', overflow: 'hidden', background: 'rgba(6,182,212,0.04)' }}>
              {/* Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: 'rgba(6,182,212,0.08)', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--cyan-11)' }}>📥 Actual Line — Projeção Pendente</span>
                  <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--gray-8)' }}>{pendingImport.rows.length} linha(s) · clique em Confirmar para salvar</span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={() => { setPendingImport(null); setPendingExpandedGroups({}); setPendingExpandedSubgroups({}); }} style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--gray-6)', background: 'var(--gray-3)', color: 'var(--gray-10)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Descartar</button>
                  <button
                    disabled={savingImport}
                    onClick={async () => {
                      setSavingImport(true);
                      try {
                        const { loadExpenses, loadExpensesEstab, mergeWithDefaults: mwd, saveExpenses: se, saveExpensesEstab: seEstab, DEFAULT_CATEGORIES: dc } = await import('../services/financeiroExpensesService');
                        const isEstabImport = !!pendingImport.isEstab;
                        const loadFn = isEstabImport ? loadExpensesEstab : loadExpenses;
                        const saveFn = isEstabImport ? seEstab : se;
                        const existing = await loadFn(pendingImport.code);
                        const current = mwd(existing, pendingImport.code, months);
                        // Group by nomeAmigavel within each expense category
                        // Each unique nomeAmigavel → one field slot (sum of all its rows)
                        const byNomeByCat = {}; // catName → { nomeAmigavel → { values } }
                        for (const row of pendingImport.rows) {
                          const cat = row.category || 'Purchases and Others Cost';
                          const nome = row.nomeAmigavel || row.glAcct || 'Importado';
                          if (!byNomeByCat[cat]) byNomeByCat[cat] = {};
                          if (!byNomeByCat[cat][nome]) byNomeByCat[cat][nome] = { values: {} };
                          for (const [ym, val] of Object.entries(row.values || {})) {
                            byNomeByCat[cat][nome].values[ym] = Math.round(((byNomeByCat[cat][nome].values[ym] || 0) + (val || 0)) * 100) / 100;
                          }
                        }
                        // Reset ALL fields in affected categories to zero — Actual Line groups are
                        // stored INDEPENDENTLY in actualLineDetail, NOT inside category fields.
                        // This prevents double-counting in grandTotals().
                        for (const catName of Object.keys(byNomeByCat)) {
                          const catDef = dc.find(c => c.name === catName);
                          if (!catDef || !current.categories[catName]) continue;
                          for (const f of catDef.fields) {
                            current.categories[catName][f.key].label = f.defaultLabel;
                            for (const ym of Object.keys(current.categories[catName][f.key].values)) {
                              current.categories[catName][f.key].values[ym] = 0;
                            }
                          }
                        }
                        // NOTE: We intentionally DO NOT write nomeAmigavel values into category fields.
                        // The groups live only in actualLineDetail below.
                        // For manual entries: MERGE with existing actualLineDetail (append/replace by nomeAmigavel)
                        // For Excel imports: REPLACE the whole actualLineDetail
                        const newRows = pendingImport.rows.map(r => ({
                          glAcct: r.glAcct || '',
                          nomeAmigavel: r.nomeAmigavel || '',
                          subcategoria: r.subcategoria || '',
                          comment: r.comment || '',
                          tipoCusto: r.tipoCusto || '',
                          category: r.category || '',
                          values: r.values || {},
                        }));
                        if (pendingImport.isManual) {
                          // Merge: keep existing rows with different nomeAmigavel, replace rows with same nomeAmigavel
                          const existing = current.actualLineDetail || [];
                          const newNames = new Set(newRows.map(r => r.nomeAmigavel).filter(Boolean));
                          const kept = existing.filter(r => !newNames.has(r.nomeAmigavel));
                          current.actualLineDetail = [...kept, ...newRows.filter(r => r.nomeAmigavel)];
                        } else {
                          current.actualLineDetail = newRows;
                        }
                        await saveFn(pendingImport.code, current);
                        // Save full detail history to Firestore for audit trail
                        try {
                          await addDoc(collection(db, 'financeiro_actual_line_history'), {
                            projectCode: pendingImport.code,
                            mode: isEstabImport ? 'estabilizacao' : 'estimativa',
                            confirmedAt: serverTimestamp(),
                            confirmedBy: auth?.currentUser?.email || auth?.currentUser?.displayName || 'unknown',
                            rowCount: pendingImport.rows.length,
                            rows: pendingImport.rows.map(r => ({
                              glAcct: r.glAcct || '',
                              nomeAmigavel: r.nomeAmigavel || '',
                              subcategoria: r.subcategoria || '',
                              comment: r.comment || '',
                              tipoCusto: r.tipoCusto || '',
                              category: r.category || '',
                              values: r.values || {},
                            })),
                          });
                        } catch (histErr) { console.warn('History save failed (non-critical):', histErr); }
                        setPendingImport(null);
                        setPendingExpandedGroups({});
                        setPendingExpandedSubgroups({});
                      } catch (err) { console.error(err); alert('Erro ao confirmar: ' + err.message); }
                      finally { setSavingImport(false); }
                    }}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 16px', borderRadius: 6, border: 'none', background: savingImport ? 'var(--gray-5)' : 'var(--cyan-9)', color: 'white', fontSize: 12, fontWeight: 700, cursor: savingImport ? 'not-allowed' : 'pointer', opacity: savingImport ? 0.7 : 1 }}>
                    <Save size={13} /> {savingImport ? 'Salvando…' : '✓ Confirmar Valores'}
                  </button>
                </div>
              </div>
              {/* Rows table — editable values, only active months */}
              {(() => {
                // For manual-only entries show all months; for imported data filter to months with values
                const isManualOnly = pendingImport.isManual || pendingImport.rows.every(r => r._isManual);
                const pendingActiveMonths = isManualOnly
                  ? (pendingImport.months || months)
                  : (pendingImport.months || months).filter(mo => pendingImport.rows.some(r => r.values[mo.ps.slice(0,7)]));
                const fmtV = (v) => v ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 }).format(v) : '—';
                // Column totals across all rows (regardless of expand state)
                const colTotals = {};
                for (const mo of pendingActiveMonths) {
                  const ym = mo.ps.slice(0, 7);
                  colTotals[ym] = pendingImport.rows.reduce((s, r) => s + (r.values[ym] || 0), 0);
                }
                const grandColTotal = pendingImport.rows.reduce((s, r) => s + Object.values(r.values).reduce((a, v) => a + (v || 0), 0), 0);
                return (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: 'rgba(6,182,212,0.06)' }}>
                      <th style={{ padding: '5px 10px', fontSize: 9, fontWeight: 700, color: 'var(--cyan-11)', textAlign: 'left', letterSpacing: '0.06em', borderBottom: '1px solid rgba(6,182,212,0.3)', width: 240 }}>CATEGORIA DESTINO</th>
                      <th style={{ padding: '5px 8px', fontSize: 9, fontWeight: 700, color: 'var(--cyan-11)', textAlign: 'center', letterSpacing: '0.06em', borderBottom: '1px solid rgba(6,182,212,0.3)', whiteSpace: 'nowrap' }}>TIPO CUSTO</th>
                      {pendingActiveMonths.map(mo => {
                        const ym = mo.ps.slice(0, 7);
                        const tot = colTotals[ym] || 0;
                        return (
                          <th key={mo.ps} style={{ padding: '5px 8px', fontSize: 9, fontWeight: 700, color: 'var(--cyan-11)', textAlign: 'right', letterSpacing: '0.06em', borderBottom: '1px solid rgba(6,182,212,0.3)', whiteSpace: 'nowrap', lineHeight: 1.4 }}>
                            <div>{mo.label.toUpperCase()}</div>
                            <div style={{ fontSize: 10, fontWeight: 800, color: tot > 0 ? 'var(--cyan-10)' : tot < 0 ? 'var(--red-10)' : 'var(--gray-6)', marginTop: 1 }}>{tot ? fmtV(tot) : '—'}</div>
                          </th>
                        );
                      })}
                      <th style={{ padding: '5px 8px', fontSize: 9, fontWeight: 700, color: 'var(--indigo-11)', textAlign: 'right', letterSpacing: '0.06em', borderBottom: '1px solid rgba(6,182,212,0.3)', whiteSpace: 'nowrap', lineHeight: 1.4 }}>
                        <div>TOTAL</div>
                        <div style={{ fontSize: 10, fontWeight: 800, color: grandColTotal > 0 ? 'var(--indigo-10)' : grandColTotal < 0 ? 'var(--red-10)' : 'var(--gray-6)', marginTop: 1 }}>{grandColTotal ? fmtV(grandColTotal) : '—'}</div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const pRows = [];
                      // 3-level hierarchy: L1 = G/L group, L2 = subcategoria, L3 = comment rows
                      // Exclude _isManual rows from the grouped hierarchy (they render separately below)
                      const orderedNames = [...new Set(pendingImport.rows.filter(r => !r._isManual).map(r => r.nomeAmigavel))];
                      for (const nome of orderedNames) {
                        const allGroupRows = pendingImport.rows.filter(r => r.nomeAmigavel === nome);
                        const firstRow = allGroupRows[0];
                        const isL1Expanded = !!pendingExpandedGroups[nome];
                        const toggleL1 = () => setPendingExpandedGroups(prev => ({ ...prev, [nome]: !prev[nome] }));
                        // L1 totals
                        const l1Totals = {};
                        for (const mo of pendingActiveMonths) { const ym = mo.ps.slice(0,7); l1Totals[ym] = allGroupRows.reduce((s,r) => s+(r.values[ym]||0), 0); }
                        const l1Grand = allGroupRows.reduce((s,r) => s+Object.values(r.values).reduce((a,v)=>a+(v||0),0), 0);
                        // L1 header — nome prioritized, glAcct badge truncated
                        pRows.push(
                          <tr key={'l1-'+nome} onClick={toggleL1} style={{ background: 'rgba(6,182,212,0.08)', borderTop: '2px solid rgba(6,182,212,0.3)', cursor: 'pointer', userSelect: 'none' }}>
                            <td style={{ padding: '5px 8px', overflow: 'hidden' }}>
                              <div style={{ display:'flex', alignItems:'center', gap:5, minWidth:0 }}>
                                <span style={{ display:'inline-flex', alignItems:'center', flexShrink:0, opacity:0.7 }}>{isL1Expanded ? <ChevronDown size={12}/> : <ChevronRight size={12}/>}</span>
                                <span style={{ fontSize:12, fontWeight:800, color:'var(--cyan-11)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', flex:'1 1 auto', minWidth:0 }}>{nome}</span>
                                {firstRow.glAcct && <span title={firstRow.glAcct} style={{ fontFamily:'monospace', fontSize:9, color:'var(--indigo-11)', background:'var(--indigo-3)', border:'1px solid var(--indigo-6)', padding:'1px 5px', borderRadius:4, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', maxWidth:130, flexShrink:1 }}>{firstRow.glAcct}</span>}
                                <span style={{ fontSize:10, color:'var(--gray-7)', fontWeight:400, whiteSpace:'nowrap', flexShrink:0 }}>({allGroupRows.length} {allGroupRows.length===1?'item':'itens'})</span>
                              </div>
                            </td>
                            <td style={{ padding:'5px 8px', textAlign:'center' }}>
                              {firstRow.tipoCusto ? <span style={{ fontSize:10, fontWeight:700, padding:'1px 6px', borderRadius:999, background:firstRow.tipoCusto==='Fixo'?'var(--blue-3)':'var(--amber-3)', color:firstRow.tipoCusto==='Fixo'?'var(--blue-11)':'var(--amber-11)', border:'1px solid '+(firstRow.tipoCusto==='Fixo'?'var(--blue-6)':'var(--amber-6)') }}>{firstRow.tipoCusto}</span> : null}
                            </td>
                            {pendingActiveMonths.map(mo => { const ym=mo.ps.slice(0,7); const v=l1Totals[ym]||0; return <td key={mo.ps} style={{ padding:'5px 8px', textAlign:'right', fontSize:11, fontWeight:700, color:v?(v>0?'var(--cyan-11)':'var(--red-11)'):'var(--gray-6)', fontVariantNumeric:'tabular-nums' }}>{v?fmtV(v):'—'}</td>; })}
                            <td style={{ padding:'5px 8px', textAlign:'right', fontSize:11, fontWeight:800, color:'var(--indigo-11)', fontVariantNumeric:'tabular-nums' }}>{fmtV(l1Grand)}</td>
                          </tr>
                        );
                        if (!isL1Expanded) continue;
                        // Build subcategoria subgroups (preserve insertion order)
                        const subMap = {}; const subOrder = [];
                        for (const row of allGroupRows) { const sub = row.subcategoria || '—'; if (!subMap[sub]) { subMap[sub]=[]; subOrder.push(sub); } subMap[sub].push(row); }
                        for (const sub of subOrder) {
                          const subRows = subMap[sub];
                          const subKey = nome+'::'+sub;
                          const isL2Expanded = !!pendingExpandedSubgroups[subKey];
                          const toggleL2 = (e) => { e.stopPropagation(); setPendingExpandedSubgroups(prev => ({ ...prev, [subKey]: !prev[subKey] })); };
                          // L2 totals
                          const l2Totals = {};
                          for (const mo of pendingActiveMonths) { const ym=mo.ps.slice(0,7); l2Totals[ym]=subRows.reduce((s,r)=>s+(r.values[ym]||0),0); }
                          const l2Grand = subRows.reduce((s,r)=>s+Object.values(r.values).reduce((a,v)=>a+(v||0),0),0);
                          // L2 subgroup row
                          pRows.push(
                            <tr key={'l2-'+subKey} onClick={toggleL2} style={{ background:'rgba(109,40,217,0.06)', borderTop:'1px solid rgba(109,40,217,0.2)', cursor:'pointer', userSelect:'none' }}>
                              <td style={{ padding:'4px 8px 4px 20px', fontSize:11, fontWeight:700, color:'var(--violet-11)' }}>
                                <span style={{ display:'inline-flex', alignItems:'center', marginRight:5, opacity:0.7 }}>{isL2Expanded ? <ChevronDown size={11}/> : <ChevronRight size={11}/>}</span>
                                {sub!=='—'
                                  ? <span style={{ fontSize:10, fontWeight:600, padding:'1px 7px', borderRadius:5, background:'var(--violet-3)', color:'var(--violet-11)', border:'1px solid var(--violet-6)', marginRight:6 }}>{sub}</span>
                                  : <span style={{ fontSize:10, color:'var(--gray-7)', marginRight:6 }}>—</span>}
                                <span style={{ fontSize:10, color:'var(--gray-7)', fontWeight:400 }}>({subRows.length} {subRows.length===1?'item':'itens'})</span>
                              </td>
                              <td/>
                              {pendingActiveMonths.map(mo => { const ym=mo.ps.slice(0,7); const v=l2Totals[ym]||0; return <td key={mo.ps} style={{ padding:'4px 8px', textAlign:'right', fontSize:11, fontWeight:600, color:v?(v>0?'var(--violet-11)':'var(--red-11)'):'var(--gray-6)', fontVariantNumeric:'tabular-nums' }}>{v?fmtV(v):'—'}</td>; })}
                              <td style={{ padding:'4px 8px', textAlign:'right', fontSize:11, fontWeight:700, color:l2Grand>0?'var(--violet-11)':l2Grand<0?'var(--red-11)':'var(--gray-6)', fontVariantNumeric:'tabular-nums' }}>{fmtV(l2Grand)}</td>
                            </tr>
                          );
                          if (!isL2Expanded) continue;
                          // L3 child rows
                          for (const row of subRows) {
                            const rowIdx = pendingImport.rows.indexOf(row);
                            const rowTotal = Math.round(Object.values(row.values).reduce((s,v)=>s+(v||0),0)*100)/100;
                            pRows.push(
                              <tr key={'l3-'+(row.glAcct||'')+'-'+rowIdx} style={{ background:row._edited?'rgba(251,146,60,0.04)':'rgba(109,40,217,0.02)', borderTop:'1px solid rgba(109,40,217,0.1)', position:'relative' }}>
                                <td style={{ padding:'3px 8px 3px 36px' }}>
                                  {row._edited && <span style={{ fontSize:9, color:'#fb923c', marginRight:4 }}>✎</span>}
                                  <span style={{ color:'var(--gray-7)', marginRight:4, fontSize:10 }}>↳</span>
                                  <input type="text" value={row.comment||row.nomeAmigavel} placeholder="Comentário / Descrição"
                                    onChange={e => setPendingImport(prev => ({ ...prev, rows: prev.rows.map((r,ri) => ri===rowIdx ? { ...r, comment:e.target.value, _edited:true } : r) }))}
                                    style={{ display:'inline', width:195, padding:'2px 6px', fontSize:11, fontWeight:500, borderRadius:4, border:'1px solid rgba(6,182,212,0.25)', background:'transparent', color:'var(--gray-11)', outline:'none' }}
                                  />
                                </td>
                                <td style={{ padding:'3px 6px', textAlign:'center' }}>
                                  <select value={row.tipoCusto||''} onChange={e => setPendingImport(prev => ({ ...prev, rows: prev.rows.map((r,ri) => ri===rowIdx ? { ...r, tipoCusto:e.target.value, _edited:true } : r) }))}
                                    style={{ padding:'2px 5px', fontSize:10, fontWeight:700, borderRadius:4, border:'1px solid rgba(6,182,212,0.25)', background:'var(--gray-2)', color:row.tipoCusto==='Fixo'?'var(--blue-11)':row.tipoCusto==='Variável'?'var(--amber-11)':'var(--gray-9)', outline:'none', cursor:'pointer' }}>
                                    <option value="">—</option>
                                    <option value="Fixo">Fixo</option>
                                    <option value="Variável">Variável</option>
                                  </select>
                                </td>
                                {pendingActiveMonths.map(mo => {
                                  const ym=mo.ps.slice(0,7); const val=row.values[ym]||0;
                                  return (
                                    <td key={mo.ps} style={{ padding:'3px 4px', textAlign:'right' }}>
                                      <input type="number" step="0.01" value={val||''} placeholder="0"
                                        onChange={e => { const nv=parseFloat(e.target.value)||0; setPendingImport(prev => ({ ...prev, rows: prev.rows.map((r,ri) => ri===rowIdx ? { ...r, _edited:true, values:{ ...r.values, [ym]:nv } } : r) })); }}
                                        style={{ width:90, padding:'3px 6px', fontSize:11, borderRadius:5, border:row._edited?'1px solid rgba(251,146,60,0.6)':'1px solid rgba(6,182,212,0.3)', background:'transparent', color:val?(val>0?'var(--green-11)':'var(--red-11)'):'var(--gray-6)', textAlign:'right', outline:'none', fontWeight:val?600:400 }} />
                                    </td>
                                  );
                                })}
                                <td style={{ padding:'3px 6px', textAlign:'right', fontSize:11, fontVariantNumeric:'tabular-nums', color:rowTotal>0?'var(--indigo-11)':rowTotal<0?'var(--red-11)':'var(--gray-6)', fontWeight:600 }}>{fmtV(rowTotal)}</td>
                              </tr>
                            );
                          }
                        }
                      }
                      return pRows;
                    })()}
                  </tbody>
                </table>
                {/* Manual rows — rendered flat with dropdowns for nomeAmigavel and subcategoria */}
                {(() => {
                  const manualRows = pendingImport.rows.map((r, ri) => ({ r, ri })).filter(({ r }) => r._isManual);
                  if (!manualRows.length) return null;
                  const nomeOptions = [...new Set(glOptions.map(g => g.nomeAmigavel).filter(Boolean))].sort();
                  return manualRows.map(({ r, ri }) => {
                    const subOptions = r.nomeAmigavel
                      ? [...new Set(glOptions.filter(g => g.nomeAmigavel === r.nomeAmigavel).map(g => g.taxonomia).filter(Boolean))].sort()
                      : [];
                    const rowTotal = Math.round(Object.values(r.values).reduce((s,v)=>s+(v||0),0)*100)/100;
                    return (
                      <table key={'manual-'+ri} style={{ width:'100%', borderCollapse:'collapse', borderTop:'2px dashed rgba(6,182,212,0.4)' }}>
                        <tbody>
                          <tr style={{ background:'rgba(6,182,212,0.04)' }}>
                            <td style={{ padding:'4px 8px', width:240 }}>
                              <div style={{ display:'flex', flexDirection:'column', gap:3 }}>
                                <select value={r.nomeAmigavel||''} onChange={e => {
                                  const nome = e.target.value;
                                  const match = glOptions.find(g => g.nomeAmigavel === nome);
                                  setPendingImport(prev => ({ ...prev, rows: prev.rows.map((row,idx) => idx===ri ? { ...row, nomeAmigavel:nome, glAcct:match?.categoriaActualLine||'', subcategoria:'', comment:'', category: match?.taxonomia ? (match.taxonomia.toLowerCase().includes('travel')||match.taxonomia.toLowerCase().includes('viagem')?'Travel Expenses Cost':match.taxonomia.toLowerCase().includes('internal')||match.taxonomia.toLowerCase().includes('interno')?'Internal Charges Cost':'Purchases and Others Cost') : 'Purchases and Others Cost', _edited:true } : row) }));
                                }} style={{ width:'100%', padding:'2px 5px', fontSize:11, fontWeight:600, borderRadius:4, border:'1px solid rgba(6,182,212,0.4)', background:'var(--gray-2)', color:r.nomeAmigavel?'var(--cyan-11)':'var(--gray-8)', outline:'none', cursor:'pointer' }}>
                                  <option value="">— Categoria Destino —</option>
                                  {nomeOptions.map(n => <option key={n} value={n}>{n}</option>)}
                                </select>
                                <select value={r.subcategoria||''} disabled={!r.nomeAmigavel||subOptions.length===0} onChange={e => {
                                  const sub = e.target.value;
                                  const match = glOptions.find(g => g.nomeAmigavel===r.nomeAmigavel && g.taxonomia===sub);
                                  setPendingImport(prev => ({ ...prev, rows: prev.rows.map((row,idx) => idx===ri ? { ...row, subcategoria:sub, tipoCusto:match?.tipoCusto||row.tipoCusto, _edited:true } : row) }));
                                }} style={{ width:'100%', padding:'2px 5px', fontSize:10, fontWeight:600, borderRadius:4, border:'1px solid rgba(109,40,217,0.4)', background:'var(--gray-2)', color:r.subcategoria?'var(--violet-11)':'var(--gray-8)', outline:'none', cursor:r.nomeAmigavel&&subOptions.length?'pointer':'not-allowed', opacity:r.nomeAmigavel&&subOptions.length?1:0.5 }}>
                                  <option value="">— Subcategoria —</option>
                                  {subOptions.map(s => <option key={s} value={s}>{s}</option>)}
                                </select>
                                {r.subcategoria && (
                                  <input type="text" value={r.comment||''} placeholder="Descrição do item (filho)…"
                                    onChange={e => setPendingImport(prev => ({ ...prev, rows: prev.rows.map((row,idx) => idx===ri ? { ...row, comment:e.target.value, _edited:true } : row) }))}
                                    style={{ width:'100%', padding:'3px 6px', fontSize:11, borderRadius:4, border:'1px solid rgba(6,182,212,0.35)', background:'var(--gray-1)', color:'var(--gray-11)', outline:'none', boxSizing:'border-box' }}
                                  />
                                )}
                              </div>
                            </td>
                            <td style={{ padding:'4px 6px', textAlign:'center' }}>
                              <select value={r.tipoCusto||''} onChange={e => setPendingImport(prev => ({ ...prev, rows: prev.rows.map((row,idx) => idx===ri ? { ...row, tipoCusto:e.target.value, _edited:true } : row) }))}
                                style={{ padding:'2px 5px', fontSize:10, fontWeight:700, borderRadius:4, border:'1px solid rgba(6,182,212,0.25)', background:'var(--gray-2)', color:r.tipoCusto==='Fixo'?'var(--blue-11)':r.tipoCusto==='Variável'?'var(--amber-11)':'var(--gray-9)', outline:'none', cursor:'pointer' }}>
                                <option value="">—</option>
                                <option value="Fixo">Fixo</option>
                                <option value="Variável">Variável</option>
                              </select>
                            </td>
                            {pendingActiveMonths.map(mo => {
                              const ym=mo.ps.slice(0,7); const val=r.values[ym]||0;
                              return (
                                <td key={mo.ps} style={{ padding:'3px 4px', textAlign:'right' }}>
                                  <input type="number" step="0.01" value={val||''} placeholder="0"
                                    onChange={e => { const nv=parseFloat(e.target.value)||0; setPendingImport(prev => ({ ...prev, rows: prev.rows.map((row,idx) => idx===ri ? { ...row, _edited:true, values:{ ...row.values, [ym]:nv } } : row) })); }}
                                    style={{ width:90, padding:'3px 6px', fontSize:11, borderRadius:5, border:'1px solid rgba(6,182,212,0.3)', background:'transparent', color:val?(val>0?'var(--green-11)':'var(--red-11)'):'var(--gray-6)', textAlign:'right', outline:'none', fontWeight:val?600:400 }} />
                                </td>
                              );
                            })}
                            <td style={{ padding:'3px 6px', textAlign:'right', fontSize:11, fontVariantNumeric:'tabular-nums', color:rowTotal>0?'var(--indigo-11)':rowTotal<0?'var(--red-11)':'var(--gray-6)', fontWeight:600 }}>{fmtV(rowTotal)}</td>
                          </tr>
                        </tbody>
                      </table>
                    );
                  });
                })()}
                {/* + Add line button */}
                <div style={{ padding: '8px 10px' }}>
                  <button type="button" onClick={() => setPendingImport(prev => ({ ...prev, rows: [...prev.rows, { glAcct: '', nomeAmigavel: '', subcategoria: '', taxonomia: '', category: 'Purchases and Others Cost', tipoCusto: '', comment: '', values: {}, hasMapping: false, _edited: true, _isManual: true }] }))}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 5, border: '1px dashed rgba(6,182,212,0.5)', background: 'transparent', color: 'var(--cyan-11)', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                    + Adicionar Linha
                  </button>
                </div>
              </div>
                );
              })()}
            </div>
          )}

          {/* ── ACTUAL LINE DETAIL — one card per nomeAmigavel group, like expense categories ── */}
          {data?.actualLineDetail?.length > 0 && (() => {
            const fmtD = (v) => v ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 }).format(v) : '—';
            const detail = data.actualLineDetail;
            const orderedNames = [...new Set(detail.map(r => r.nomeAmigavel).filter(Boolean))];
            const detailActiveMonths = months.filter(mo => detail.some(r => r.values?.[mo.ps.slice(0,7)]));
            // Render each nomeAmigavel as a standalone card — no outer wrapper
            return orderedNames.map(nome => {
              {
                const groupRows = detail.filter(r => r.nomeAmigavel === nome);
                const isCardOpen = !!detailExpanded['l1::'+nome];
                const cardMonthTotals = {};
                for (const mo of detailActiveMonths) { const ym=mo.ps.slice(0,7); cardMonthTotals[ym]=groupRows.reduce((s,r)=>s+(r.values?.[ym]||0),0); }
                const cardTotal = groupRows.reduce((s,r)=>s+Object.values(r.values||{}).reduce((a,v)=>a+(v||0),0),0);
                return (
                  <div key={'detail-card-'+nome} style={{ borderRadius:10, border:'1px solid rgba(6,182,212,0.4)', overflow:'hidden', background:'rgba(6,182,212,0.02)' }}>
                    {/* Card header — same format as expense category headers, using ALL months */}
                    <div onClick={() => setDetailExpanded(p => ({ ...p, ['l1::'+nome]: !p['l1::'+nome] }))}
                      style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 14px', background:'rgba(6,182,212,0.08)', cursor:'pointer', flexWrap:'wrap' }}>
                      <div style={{ flex:'0 0 300px', width:300, display:'flex', alignItems:'center', gap:4, overflow:'hidden', flexShrink:0 }}>
                        <span style={{ display:'flex', alignItems:'center', gap:4, fontWeight:700, fontSize:13, color:'var(--cyan-11)', flexShrink:0 }}>
                          {isCardOpen ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}
                        </span>
                        {!readOnly ? (
                          <input key={nome} defaultValue={nome}
                            onClick={e => e.stopPropagation()}
                            onBlur={e => renameDetailGroup(nome, e.target.value)}
                            style={{ flex:1, fontWeight:700, fontSize:13, color:'var(--cyan-11)', background:'transparent', border:'1px solid rgba(6,182,212,0.4)', borderRadius:4, padding:'1px 6px', outline:'none', minWidth:0 }}
                          />
                        ) : (
                          <span style={{ fontWeight:700, fontSize:13, color:'var(--cyan-11)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{nome}</span>
                        )}
                        <span style={{ fontSize:11, color:'var(--gray-7)', whiteSpace:'nowrap', flexShrink:0 }}>({groupRows.length})</span>
                      </div>
                      <div style={{ display:'flex', gap:0, flex:'1 1 auto' }}>
                        {months.map(mo => { const ym=mo.ps.slice(0,7); const v=cardMonthTotals[ym]||0; return (
                          <div key={mo.ps} style={{ textAlign:'center', flex:'1 1 0', minWidth:90 }}>
                            <div style={{ fontSize:9, fontWeight:600, color:'var(--cyan-11)', opacity:0.7 }}>{mo.label.toUpperCase()}</div>
                            <div style={{ fontSize:12, fontWeight:700, color:v!==0?(v>0?'var(--cyan-11)':'var(--red-11)'):'var(--gray-7)' }}>{v!==0?fmtD(v):'—'}</div>
                          </div>
                        ); })}
                      </div>
                    </div>
                    {/* Subcategoria/comment detail when expanded */}
                    {isCardOpen && (() => {
                      const subMap3 = {}; const subOrder3 = [];
                      for (const r of groupRows) { const sub=r.subcategoria||'—'; if(!subMap3[sub]){subMap3[sub]=[];subOrder3.push(sub);} subMap3[sub].push(r); }
                      return (
                        <div style={{ background:'rgba(6,182,212,0.01)' }}>
                          {subOrder3.map(sub => {
                            const subRows3 = subMap3[sub];
                            const isL2Open = !!detailExpanded['l2::'+nome+'::'+sub];
                            const l2CardTotals = {};
                            for (const mo of detailActiveMonths) { const ym=mo.ps.slice(0,7); l2CardTotals[ym]=subRows3.reduce((s,r)=>s+(r.values?.[ym]||0),0); }
                            const l2CardTotal = subRows3.reduce((s,r)=>s+Object.values(r.values||{}).reduce((a,v)=>a+(v||0),0),0);
                            return (
                              <div key={sub}>
                                <div onClick={() => setDetailExpanded(p => ({ ...p, ['l2::'+nome+'::'+sub]: !p['l2::'+nome+'::'+sub] }))}
                                  style={{ display:'flex', alignItems:'center', gap:8, padding:'5px 14px 5px 20px', background:'rgba(109,40,217,0.06)', borderTop:'1px solid rgba(109,40,217,0.2)', cursor:'pointer', flexWrap:'wrap' }}>
                                  <div style={{ flex:'0 0 300px', width:300, display:'flex', alignItems:'center', gap:4, overflow:'hidden', flexShrink:0, paddingLeft:14 }}>
                                  <span style={{ opacity:0.7, flexShrink:0 }}>{isL2Open ? <ChevronDown size={11}/> : <ChevronRight size={11}/>}</span>
                                  {!readOnly ? (
                                    <input key={nome+'::'+sub} defaultValue={sub === '—' ? '' : sub}
                                      onClick={e => e.stopPropagation()}
                                      onBlur={e => renameDetailSub(nome, sub, e.target.value || '—')}
                                      placeholder="Subcategoria…"
                                      style={{ flex:1, fontWeight:600, fontSize:11, color:'var(--violet-11)', background:'transparent', border:'1px solid rgba(109,40,217,0.4)', borderRadius:4, padding:'1px 6px', outline:'none', minWidth:0 }}
                                    />
                                  ) : (
                                    sub!=='—' ? <span style={{ fontSize:11, fontWeight:600, padding:'1px 7px', borderRadius:4, background:'var(--violet-3)', color:'var(--violet-11)', border:'1px solid var(--violet-6)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{sub}</span> : <span style={{ fontSize:11, color:'var(--gray-7)' }}>—</span>
                                  )}
                                  <span style={{ fontSize:10, color:'var(--gray-7)', flexShrink:0 }}>({subRows3.length})</span>
                                  </div>
                                  <div style={{ display:'flex', gap:0, flex:'1 1 auto' }}>
                                    {months.map(mo => { const ym=mo.ps.slice(0,7); const v=l2CardTotals[ym]||0; return (
                                      <div key={mo.ps} style={{ textAlign:'center', flex:'1 1 0', minWidth:90 }}>
                                        <div style={{ fontSize:9, color:'var(--violet-11)', opacity:0.7 }}>{mo.label.toUpperCase()}</div>
                                        <div style={{ fontSize:11, fontWeight:600, color:v?(v>0?'var(--violet-11)':'var(--red-11)'):'var(--gray-7)' }}>{v?fmtD(v):'—'}</div>
                                      </div>
                                    ); })}
                                  </div>
                                </div>
                                {isL2Open && subRows3.map((r, ri) => {
                                  const detailRowIdx = detail.indexOf(r);
                                  return (
                                    <div key={ri} style={{ display:'flex', alignItems:'center', borderTop:'1px solid rgba(109,40,217,0.08)', background:'rgba(109,40,217,0.01)' }}>
                                      <div style={{ flex:'0 0 300px', width:300, padding:'4px 8px 4px 28px', display:'flex', alignItems:'center', gap:4, overflow:'hidden', minWidth:0 }}>
                                        {!readOnly && (
                                          <button type="button" title="Excluir linha" onClick={() => deleteDetailRow(detailRowIdx)}
                                            style={{ flexShrink:0, width:16, height:16, borderRadius:3, border:'none', background:'transparent', color:'var(--gray-7)', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', fontSize:11, lineHeight:1, padding:0, opacity:0.4 }}
                                            onMouseEnter={e => { e.currentTarget.style.color='var(--red-11)'; e.currentTarget.style.opacity='1'; e.currentTarget.style.background='var(--red-2)'; }}
                                            onMouseLeave={e => { e.currentTarget.style.color='var(--gray-7)'; e.currentTarget.style.opacity='0.4'; e.currentTarget.style.background='transparent'; }}>
                                            ✕
                                          </button>
                                        )}
                                        <span style={{ color:'var(--gray-7)', fontSize:10, flexShrink:0 }}>↳</span>
                                        {!readOnly ? (
                                          <input type="text" value={r.comment || ''}
                                            placeholder={r.nomeAmigavel || 'Descrição…'}
                                            onChange={e => updateDetailRow(detailRowIdx, { comment: e.target.value })}
                                            style={{ flex:1, fontSize:11, fontWeight:500, color:'var(--gray-11)', background:'transparent', border:'1px solid rgba(109,40,217,0.3)', borderRadius:4, padding:'1px 5px', outline:'none', minWidth:0 }}
                                          />
                                        ) : (
                                          <span title={r.comment || r.nomeAmigavel} style={{ fontSize:10, color:'var(--gray-10)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', flex:'1 1 0', minWidth:0 }}>{r.comment || r.nomeAmigavel || '—'}</span>
                                        )}
                                        {!readOnly ? (
                                          <select value={r.tipoCusto||''} onChange={e => updateDetailRow(detailRowIdx, { tipoCusto: e.target.value })}
                                            style={{ flexShrink:0, padding:'1px 3px', fontSize:9, fontWeight:700, borderRadius:4, border:'1px solid rgba(109,40,217,0.3)', background:'var(--gray-2)', color:r.tipoCusto==='Fixo'?'var(--blue-11)':r.tipoCusto==='Variável'?'var(--amber-11)':'var(--gray-9)', outline:'none', cursor:'pointer', maxWidth:70 }}>
                                            <option value="">—</option>
                                            <option value="Fixo">Fixo</option>
                                            <option value="Variável">Variável</option>
                                          </select>
                                        ) : (
                                          r.tipoCusto && <span style={{ fontSize:8, fontWeight:600, padding:'0px 4px', borderRadius:999, background:r.tipoCusto==='Fixo'?'var(--blue-3)':'var(--amber-3)', color:r.tipoCusto==='Fixo'?'var(--blue-11)':'var(--amber-11)', border:'1px solid '+(r.tipoCusto==='Fixo'?'var(--blue-6)':'var(--amber-6)'), flexShrink:0, whiteSpace:'nowrap' }}>{r.tipoCusto}</span>
                                        )}
                                      </div>
                                      <div style={{ display:'flex', gap:0, flex:'1 1 auto' }}>
                                        {months.map(mo => { const ym=mo.ps.slice(0,7); const v=r.values?.[ym]||0; return (
                                          <div key={mo.ps} style={{ textAlign:'center', flex:'1 1 0', minWidth:90, padding:'2px' }}>
                                            {!readOnly ? (
                                              <input type="number" step="0.01" value={v||''} placeholder="0"
                                                onChange={e => { const nv=parseFloat(e.target.value)||0; updateDetailRow(detailRowIdx, { values: { ...r.values, [ym]: nv } }); }}
                                                style={{ width:'100%', padding:'2px 5px', fontSize:11, borderRadius:4, border:'1px solid rgba(109,40,217,0.3)', background:'transparent', color:v?(v>0?'var(--green-11)':'var(--red-11)'):'var(--gray-6)', textAlign:'right', outline:'none', fontWeight:v?600:400 }}
                                              />
                                            ) : (
                                              <div style={{ fontSize:11, color:v?(v>0?'var(--green-11)':'var(--red-11)'):'var(--gray-6)' }}>{v?fmtD(v):'—'}</div>
                                            )}
                                          </div>
                                        ); })}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                );
              }
            });
          })()}

          {/* Categories — always show original field values; hide if all zeros */}
          {DEFAULT_CATEGORIES.map((cat) => {
            const colors = CAT_COLORS[cat.name] || CAT_COLORS["Internal Charges Cost"];
            const isCollapsed = !!collapsed[cat.name];
            const monthTots = catMonthTotals(cat.name);
            const catTotal = monthTots.reduce((s, v) => s + v, 0);
            // Hide categories with all zeros — actualLineDetail groups are shown as separate cyan cards
            if (catTotal === 0 && monthTots.every(v => v === 0)) return null;

            return (
              <div key={cat.name} style={{ borderRadius: 10, border: `1px solid ${colors.border}`, overflow: "hidden" }}>
                {/* Category header */}
                <div
                  onClick={() => toggleCat(cat.name)}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, padding: "10px 14px",
                    background: colors.hdr, cursor: "pointer",
                  }}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13, color: colors.text, flex: "0 0 300px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                    {cat.name}
                  </span>
                  <div style={{ display: "flex", gap: 0, flex: "1 1 auto", overflowX: "auto" }}>
                    {months.map((mo, i) => (
                      <div key={mo.ps} style={{ textAlign: "center", flex: "1 1 0", minWidth: 80 }}>
                        <div style={{ fontSize: 9, fontWeight: 600, color: colors.text, opacity: 0.7 }}>{mo.label.toUpperCase()}</div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: monthTots[i] !== 0 ? (monthTots[i] > 0 ? colors.text : "var(--red-11)") : "var(--gray-7)" }}>
                          {monthTots[i] !== 0 ? fmtCurrency(monthTots[i]) : "—"}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Fields table */}
                {!isCollapsed && (
                  <div style={{ background: colors.bg }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ background: `${colors.hdr}99` }}>
                          <th style={{ padding: "5px 10px", fontSize: 9, fontWeight: 700, color: colors.text, textAlign: "left", width: 300, letterSpacing: "0.06em" }}>DESCRIÇÃO (CLIQUE PARA EDITAR)</th>
                          {months.map((mo) => (
                            <th key={mo.ps} style={{ padding: "5px 8px", fontSize: 9, fontWeight: 700, color: colors.text, textAlign: "right", letterSpacing: "0.06em" }}>{mo.label.toUpperCase()}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(() => {
                          const removedFields = cat.fields.filter(f => data.categories[cat.name]?.[f.key]?.removed);
                          const visibleFields = cat.fields.filter(f => !data.categories[cat.name]?.[f.key]?.removed);
                          const showRemoved = showRemovedFor[cat.name];
                          return (
                            <>
                              {visibleFields.map((f, fi) => {
                                const fieldData = data.categories[cat.name]?.[f.key];
                                if (!fieldData) return null;
                                return (
                                  <tr key={f.key} style={{ borderTop: fi > 0 ? `1px solid ${colors.border}44` : "none" }}>
                                    <td style={{ padding: "6px 10px" }}>
                                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                        {!readOnly && (
                                          <button type="button" title="Remover linha" onClick={() => setFieldRemoved(cat.name, f.key, true)}
                                            style={{ flexShrink: 0, width: 20, height: 20, borderRadius: 4, border: "none", background: "transparent", color: "var(--gray-7)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, lineHeight: 1, padding: 0, opacity: 0.5 }}
                                            onMouseEnter={e => { e.currentTarget.style.color = "var(--red-11)"; e.currentTarget.style.opacity = "1"; e.currentTarget.style.background = "var(--red-2)"; }}
                                            onMouseLeave={e => { e.currentTarget.style.color = "var(--gray-7)"; e.currentTarget.style.opacity = "0.5"; e.currentTarget.style.background = "transparent"; }}>
                                            ✕
                                          </button>
                                        )}
                                        <input
                                          type="text"
                                          value={fieldData.label}
                                          disabled={readOnly}
                                          onChange={(e) => setFieldLabel(cat.name, f.key, e.target.value)}
                                          style={{
                                            flex: 1, padding: "3px 7px", fontSize: 12, borderRadius: 5,
                                            border: `1px solid ${colors.border}66`, background: "transparent",
                                            color: "var(--gray-12)", outline: "none", fontWeight: 500,
                                            cursor: readOnly ? "not-allowed" : undefined, opacity: readOnly ? 0.6 : 1,
                                          }}
                                          onFocus={(e) => { e.target.style.borderColor = colors.border; e.target.style.background = "rgba(255,255,255,0.08)"; }}
                                          onBlur={(e) => { e.target.style.borderColor = `${colors.border}66`; e.target.style.background = "transparent"; }}
                                        />
                                      </div>
                                    </td>
                                    {months.map((mo) => {
                                      const mk = mo.ps.slice(0, 7);
                                      const val = fieldData.values?.[mk] ?? 0;
                                      return (
                                        <td key={mo.ps} style={{ padding: "4px 6px", textAlign: "right" }}>
                                          <input
                                            type="number"
                                            min={0}
                                            value={val || ""}
                                            placeholder="0"
                                            disabled={readOnly}
                                            onChange={(e) => setFieldValue(cat.name, f.key, mk, e.target.value)}
                                            style={{
                                              width: 90, padding: "3px 7px", fontSize: 12, borderRadius: 5,
                                              border: `1px solid ${colors.border}66`, background: "transparent",
                                              color: val > 0 ? colors.text : "var(--gray-9)", textAlign: "right",
                                              outline: "none", fontWeight: val > 0 ? 700 : 400,
                                              cursor: readOnly ? "not-allowed" : undefined, opacity: readOnly ? 0.6 : 1,
                                            }}
                                            onFocus={(e) => { e.target.style.borderColor = colors.border; e.target.style.background = "rgba(255,255,255,0.08)"; }}
                                            onBlur={(e) => { e.target.style.borderColor = `${colors.border}66`; e.target.style.background = "transparent"; }}
                                          />
                                        </td>
                                      );
                                    })}
                                  </tr>
                                );
                              })}
                              {/* Removed rows — shown when toggled */}
                              {removedFields.length > 0 && (
                                <tr>
                                  <td colSpan={months.length + 1} style={{ padding: "4px 10px", borderTop: `1px dashed ${colors.border}44` }}>
                                    <button type="button" onClick={() => toggleShowRemoved(cat.name)}
                                      style={{ fontSize: 10, fontWeight: 600, color: colors.text, background: "transparent", border: "none", cursor: "pointer", padding: 0, opacity: 0.6 }}>
                                      {showRemoved ? `▴ ocultar removidas` : `▾ ${removedFields.length} linha${removedFields.length > 1 ? "s" : ""} removida${removedFields.length > 1 ? "s" : ""}`}
                                    </button>
                                  </td>
                                </tr>
                              )}
                              {showRemoved && removedFields.map(f => {
                                const fieldData = data.categories[cat.name]?.[f.key];
                                if (!fieldData) return null;
                                return (
                                  <tr key={f.key + "_removed"} style={{ opacity: 0.5, background: `${colors.border}11` }}>
                                    <td style={{ padding: "5px 10px" }}>
                                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                        {!readOnly && (
                                          <button type="button" title="Restaurar linha" onClick={() => setFieldRemoved(cat.name, f.key, false)}
                                            style={{ flexShrink: 0, padding: "1px 6px", borderRadius: 4, border: `1px solid ${colors.border}`, background: "transparent", color: colors.text, cursor: "pointer", fontSize: 10, fontWeight: 700 }}>
                                            ↩
                                          </button>
                                        )}
                                        <span style={{ fontSize: 12, fontWeight: 500, color: "var(--gray-9)", textDecoration: "line-through" }}>{fieldData.label}</span>
                                      </div>
                                    </td>
                                    {months.map(mo => <td key={mo.ps} style={{ padding: "4px 6px", textAlign: "right", fontSize: 11, color: "var(--gray-7)" }}>—</td>)}
                                  </tr>
                                );
                              })}
                            </>
                          );
                        })()}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
