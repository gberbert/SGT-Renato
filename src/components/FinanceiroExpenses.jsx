import React, { useEffect, useState, useCallback } from "react";
import { Save, ChevronDown, ChevronRight, Plus } from "lucide-react";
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

export default function FinanceiroExpenses({ projectCodes, months, readOnly = false, mode = "estimativa" }) {
  const isEstab = mode === "estabilizacao";
  const isComp = mode === "comparativo";
  const [selectedCode, setSelectedCode] = useState("__TODOS__");
  const [data, setData] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [collapsed, setCollapsed] = useState({});
  const [allData, setAllData] = useState({});
  const [allDataEstab, setAllDataEstab] = useState({});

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

  // Compute column totals per category
  function catMonthTotals(catName) {
    if (!data?.categories?.[catName]) return months.map(() => 0);
    const catFields = DEFAULT_CATEGORIES.find(c => c.name === catName)?.fields || [];
    return months.map(mo => {
      const mk = mo.ps.slice(0, 7);
      return catFields.reduce((sum, f) => sum + numVal(data.categories[catName][f.key]?.values?.[mk]), 0);
    });
  }

  function grandTotals() {
    return months.map((mo, i) =>
      DEFAULT_CATEGORIES.reduce((sum, cat) => sum + catMonthTotals(cat.name)[i], 0)
    );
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

    // Build flat rows list across all categories
    const allRows = [];
    for (const cat of DEFAULT_CATEGORIES) {
      for (const f of cat.fields) {
        const estima = r2(filteredCodes.reduce((s, code) => s + numVal(allData[code]?.categories?.[cat.name]?.[f.key]?.values?.[mk0]), 0));
        const estab = r2(filteredCodes.reduce((s, code) => s + numVal(allDataEstab[code]?.categories?.[cat.name]?.[f.key]?.values?.[mk0]), 0));
        if (estima === 0 && estab === 0) continue;
        allRows.push({ cat, f, estima, estab });
      }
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
              {allRows.map(({ cat, f, estima, estab }, i) => {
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
            <button
              key={code}
              type="button"
              onClick={() => setSelectedCode(code)}
              style={{
                padding: "4px 12px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer",
                border: selectedCode === code ? "1px solid var(--amber-7)" : "1px solid var(--gray-6)",
                background: selectedCode === code ? "var(--amber-3)" : "var(--gray-2)",
                color: selectedCode === code ? "var(--amber-11)" : "var(--gray-10)",
                transition: "all 0.15s",
              }}
            >
              {code}
            </button>
          ))}
        </div>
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
          {DEFAULT_CATEGORIES.map((cat) => {
            const colors = CAT_COLORS[cat.name] || CAT_COLORS["Internal Charges Cost"];
            const catMonthTotals = months.map((mo) => {
              const mk = mo.ps.slice(0, 7);
              return projectCodes.reduce((sum, code) => {
                const d = allData[code];
                if (!d?.categories?.[cat.name]) return sum;
                return sum + cat.fields.reduce((fs, f) => fs + numVal(d.categories[cat.name][f.key]?.values?.[mk]), 0);
              }, 0);
            });
            const catTotal = catMonthTotals.reduce((s, v) => s + v, 0);
            return (
              <div key={cat.name} style={{ borderRadius: 10, border: `1px solid ${colors.border}`, overflow: "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: colors.hdr, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 700, fontSize: 13, color: colors.text }}>{cat.name}</span>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginLeft: 8 }}>
                    {catMonthTotals.map((v, i) => (
                      <div key={i} style={{ textAlign: "center", minWidth: 70 }}>
                        <div style={{ fontSize: 9, fontWeight: 600, color: colors.text, opacity: 0.7 }}>{months[i].label.toUpperCase()}</div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: v !== 0 ? (v > 0 ? colors.text : "var(--red-11)") : "var(--gray-7)" }}>{v !== 0 ? fmtCurrency(v) : "—"}</div>
                      </div>
                    ))}
                    <div style={{ textAlign: "center", minWidth: 70, borderLeft: `1px solid ${colors.border}`, paddingLeft: 8 }}>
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
          {/* Grand total row */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 8, background: "var(--gray-3)", border: "1px solid var(--gray-5)", flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--gray-11)", marginRight: 8 }}>TOTAL GERAL</span>
            {months.map((mo, i) => {
              const tot = grandTotals()[i];
              return (
                <div key={mo.ps} style={{ textAlign: "center", minWidth: 80 }}>
                  <div style={{ fontSize: 10, color: "var(--gray-9)", fontWeight: 600 }}>{mo.label.toUpperCase()}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: tot !== 0 ? (tot > 0 ? "var(--indigo-11)" : "var(--red-11)") : "var(--gray-7)" }}>
                    {tot !== 0 ? fmtCurrency(tot) : "—"}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Categories */}
          {DEFAULT_CATEGORIES.map((cat) => {
            const colors = CAT_COLORS[cat.name] || CAT_COLORS["Internal Charges Cost"];
            const isCollapsed = !!collapsed[cat.name];
            const monthTots = catMonthTotals(cat.name);

            return (
              <div key={cat.name} style={{ borderRadius: 10, border: `1px solid ${colors.border}`, overflow: "hidden" }}>
                {/* Category header */}
                <div
                  onClick={() => toggleCat(cat.name)}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, padding: "10px 14px",
                    background: colors.hdr, cursor: "pointer", flexWrap: "wrap",
                  }}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13, color: colors.text, flex: "0 0 auto" }}>
                    {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                    {cat.name}
                  </span>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginLeft: 8 }}>
                    {months.map((mo, i) => (
                      <div key={mo.ps} style={{ textAlign: "center", minWidth: 70 }}>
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
                          <th style={{ padding: "5px 10px", fontSize: 9, fontWeight: 700, color: colors.text, textAlign: "left", width: 240, letterSpacing: "0.06em" }}>DESCRIÇÃO (CLIQUE PARA EDITAR)</th>
                          {months.map((mo) => (
                            <th key={mo.ps} style={{ padding: "5px 8px", fontSize: 9, fontWeight: 700, color: colors.text, textAlign: "right", letterSpacing: "0.06em" }}>{mo.label.toUpperCase()}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {cat.fields.map((f, fi) => {
                          const fieldData = data.categories[cat.name]?.[f.key];
                          if (!fieldData) return null;
                          return (
                            <tr key={f.key} style={{ borderTop: fi > 0 ? `1px solid ${colors.border}44` : "none" }}>
                              <td style={{ padding: "6px 10px" }}>
                                <input
                                  type="text"
                                  value={fieldData.label}
                                  disabled={readOnly}
                                  onChange={(e) => setFieldLabel(cat.name, f.key, e.target.value)}
                                  style={{
                                    width: "100%", padding: "3px 7px", fontSize: 12, borderRadius: 5,
                                    border: `1px solid ${colors.border}66`, background: "transparent",
                                    color: "var(--gray-12)", outline: "none", fontWeight: 500,
                                    cursor: readOnly ? "not-allowed" : undefined, opacity: readOnly ? 0.6 : 1,
                                  }}
                                  onFocus={(e) => { e.target.style.borderColor = colors.border; e.target.style.background = "rgba(255,255,255,0.08)"; }}
                                  onBlur={(e) => { e.target.style.borderColor = `${colors.border}66`; e.target.style.background = "transparent"; }}
                                />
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
