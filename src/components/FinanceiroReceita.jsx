import React, { useEffect, useState, useCallback } from "react";
import { Save } from "lucide-react";
import {
  REVENUE_FIELDS,
  subscribeToRevenue,
  saveRevenue,
  mergeRevenueWithDefaults,
  subscribeToRevenueEstab,
  saveRevenueEstab,
} from "../services/financeiroExpensesService";

function fmtCurrency(v) {
  if (!v && v !== 0) return "—";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}
function numVal(s) { return parseFloat(String(s || "0").replace(",", ".")) || 0; }
function calcNet(gross, taxRate) {
  if (gross < 0) return gross;
  return Math.round(gross * (1 - taxRate / 100) * 100) / 100;
}

export default function FinanceiroReceita({ projectCodes, months, readOnly = false, mode = "estimativa", snapshotData = null }) {
  const isEstab = mode === "estabilizacao";
  const isComp = mode === "comparativo";
  const isSnapshot = !!snapshotData;
  const [selectedCode, setSelectedCode] = useState("__TODOS__");
  const [data, setData] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [allData, setAllData] = useState({});
  const [allDataEstab, setAllDataEstab] = useState({});
  const [colMode, setColMode] = useState("both");
  // Effective estimativa data: snapshot overrides live subscriptions
  const effectiveAllData = isSnapshot ? (snapshotData || {}) : allData;

  useEffect(() => {
    if (!projectCodes?.length) return;
    const subscribeFn = isEstab ? subscribeToRevenueEstab : subscribeToRevenue;
    const unsubs = projectCodes.map((code) =>
      subscribeFn(code, (saved) => {
        setAllData((prev) => ({ ...prev, [code]: mergeRevenueWithDefaults(saved, code, months) }));
      })
    );
    return () => unsubs.forEach((u) => u && u());
  }, [projectCodes?.join(","), months.map((m) => m.ps).join(","), isEstab]);

  useEffect(() => {
    if (!isComp || !projectCodes?.length) return;
    const unsubsE = projectCodes.map((code) =>
      subscribeToRevenue(code, (saved) => {
        setAllData((prev) => ({ ...prev, [code]: mergeRevenueWithDefaults(saved, code, months) }));
      })
    );
    const unsubsS = projectCodes.map((code) =>
      subscribeToRevenueEstab(code, (saved) => {
        setAllDataEstab((prev) => ({ ...prev, [code]: mergeRevenueWithDefaults(saved, code, months) }));
      })
    );
    return () => { unsubsE.forEach(u => u && u()); unsubsS.forEach(u => u && u()); };
  }, [isComp, projectCodes?.join(","), months.map((m) => m.ps).join(",")]);

  useEffect(() => {
    if (!selectedCode || selectedCode === "__TODOS__") { setData(null); return; }
    const subscribeFn = isEstab ? subscribeToRevenueEstab : subscribeToRevenue;
    const unsub = subscribeFn(selectedCode, (saved) => {
      setData(mergeRevenueWithDefaults(saved, selectedCode, months));
      setDirty(false);
    });
    return () => unsub();
  }, [selectedCode, months.map((m) => m.ps).join(","), isEstab]);

  const setFieldLabel = useCallback((fieldKey, label) => {
    setData((prev) => { const next = JSON.parse(JSON.stringify(prev)); next.fields[fieldKey].label = label; return next; });
    setDirty(true);
  }, []);

  const setFieldValue = useCallback((fieldKey, monthKey, value) => {
    setData((prev) => { const next = JSON.parse(JSON.stringify(prev)); next.fields[fieldKey].values[monthKey] = numVal(value); return next; });
    setDirty(true);
  }, []);

  const setTaxRate = useCallback((v) => {
    setData((prev) => { const next = JSON.parse(JSON.stringify(prev)); next.taxRate = numVal(v); return next; });
    setDirty(true);
  }, []);

  // ── Extra (custom) revenue lines ─────────────────────────────────────────
  const addExtraField = useCallback(() => {
    setData((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      const uid = `extra_${Date.now()}`;
      const values = {};
      const existingValues = Object.values(next.fields)[0]?.values || {};
      Object.keys(existingValues).forEach(mk => { values[mk] = 0; });
      if (!next.extraFields) next.extraFields = [];
      next.extraFields.push({ key: uid, label: "Nova linha de receita", values });
      return next;
    });
    setDirty(true);
  }, []);

  const removeExtraField = useCallback((key) => {
    setData((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next.extraFields = (next.extraFields || []).filter(f => f.key !== key);
      return next;
    });
    setDirty(true);
  }, []);

  const setExtraFieldLabel = useCallback((key, label) => {
    setData((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      const f = (next.extraFields || []).find(f => f.key === key);
      if (f) f.label = label;
      return next;
    });
    setDirty(true);
  }, []);

  const setExtraFieldValue = useCallback((key, monthKey, value) => {
    setData((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      const f = (next.extraFields || []).find(f => f.key === key);
      if (f) f.values[monthKey] = numVal(value);
      return next;
    });
    setDirty(true);
  }, []);

  const handleSave = async () => {
    if (!selectedCode || !data) return;
    setSaving(true);
    try {
      if (isEstab) { await saveRevenueEstab(selectedCode, data); }
      else { await saveRevenue(selectedCode, data); }
      setDirty(false);
    } catch (e) { console.error(e); }
    finally { setSaving(false); }
  };

  if (projectCodes.length === 0) {
    return <div style={{ padding: 40, textAlign: "center", color: "var(--gray-8)", fontSize: 14 }}>Nenhum código de projeto encontrado.</div>;
  }

  // ── COMPARATIVO MODE — apenas months[0] ────────────────────────────────────
  const [compObs, setCompObs] = useState({});
  const [savedCompObs, setSavedCompObs] = useState({});
  const [savingObs, setSavingObs] = useState({});

  const handleSaveObsReceita = async (fieldKey) => {
    const obs = compObs[fieldKey] || "";
    setSavingObs(prev => ({ ...prev, [fieldKey]: true }));
    try {
      const targetCodes = selectedCode === "__TODOS__" ? projectCodes : [selectedCode];
      for (const code of targetCodes) {
        const d = allData[code];
        if (!d) continue;
        const updated = { ...d, compObservations: { ...(d.compObservations || {}), [fieldKey]: obs } };
        await saveRevenue(code, updated);
      }
      setSavedCompObs(prev => ({ ...prev, [fieldKey]: obs }));
    } catch (e) { console.error(e); }
    finally { setSavingObs(prev => ({ ...prev, [fieldKey]: false })); }
  };

  if (isComp) {
    const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const mo0 = months[0];
    const mk0 = mo0.ps.slice(0, 7);

    const filteredCodes = selectedCode === "__TODOS__" ? projectCodes : (projectCodes.includes(selectedCode) ? [selectedCode] : projectCodes);

    const getFieldAgg = (fKey, mk, dataMap) => {
      let gross = 0, net = 0;
      for (const code of filteredCodes) {
        const d = dataMap[code];
        if (!d?.fields) continue;
        const g = numVal(d.fields[fKey]?.values?.[mk]);
        gross += g;
        net += calcNet(g, d.taxRate ?? 5.65);
      }
      return { gross: r2(gross), net: r2(net) };
    };

    const getTotals = (mk, dataMap) => {
      let gross = 0, net = 0;
      for (const f of REVENUE_FIELDS) {
        const a = getFieldAgg(f.key, mk, dataMap);
        gross += a.gross; net += a.net;
      }
      return { gross: r2(gross), net: r2(net) };
    };

    const getLabel = (fKey) => {
      for (const code of projectCodes) {
        const lbl = allData[code]?.fields?.[fKey]?.label;
        const def = REVENUE_FIELDS.find(f => f.key === fKey)?.defaultLabel;
        if (lbl && lbl !== def && lbl !== fKey) return lbl;
      }
      return REVENUE_FIELDS.find(f => f.key === fKey)?.defaultLabel || fKey;
    };

    const totE = getTotals(mk0, allData);
    const totS = getTotals(mk0, allDataEstab);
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
          ⚖️ COMPARATIVO RECEITA — {mo0.label.toUpperCase()}
          <span style={{ fontSize: 10, fontWeight: 400, color: "var(--gray-7)", textTransform: "none", letterSpacing: 0, marginLeft: 8 }}>
            Estima Gross: {fmtCurrency(totE.gross)} · Net: {fmtCurrency(totE.net)} &nbsp;|&nbsp; Estab Gross: {fmtCurrency(totS.gross)} · Net: {fmtCurrency(totS.net)}
          </span>
        </div>
        <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid rgba(99,102,241,0.3)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 800 }}>
            <thead>
              <tr style={{ background: "rgba(99,102,241,0.08)" }}>
                <th style={{ ...B2, textAlign: "left" }}>DESCRIÇÃO</th>
                <th style={{ ...B2, textAlign: "right", color: "var(--indigo-11)", lineHeight: 1.3 }}>
                  <div>EST. GROSS</div>
                  <div style={{ fontSize: 11, fontWeight: 600, marginTop: 2 }}>{fmtCurrency(totE.gross)}</div>
                </th>
                <th style={{ ...B2, textAlign: "right", color: "var(--teal-11)", lineHeight: 1.3 }}>
                  <div>EST. NET</div>
                  <div style={{ fontSize: 11, fontWeight: 600, marginTop: 2 }}>{fmtCurrency(totE.net)}</div>
                </th>
                <th style={{ ...B2, textAlign: "right", color: "#34d399", lineHeight: 1.3 }}>
                  <div>ESTAB GROSS</div>
                  <div style={{ fontSize: 11, fontWeight: 600, marginTop: 2 }}>{fmtCurrency(totS.gross)}</div>
                </th>
                <th style={{ ...B2, textAlign: "right", color: "#2dd4bf", lineHeight: 1.3 }}>
                  <div>ESTAB NET</div>
                  <div style={{ fontSize: 11, fontWeight: 600, marginTop: 2 }}>{fmtCurrency(totS.net)}</div>
                </th>
                <th style={{ ...B2, textAlign: "right", color: "#818cf8", lineHeight: 1.3 }}>
                  <div>Δ GROSS</div>
                  {(() => { const d = r2(totS.gross - totE.gross); const c = Math.abs(d) < 0.01 ? "var(--gray-7)" : d > 0 ? "var(--green-11)" : "var(--red-11)"; return <div style={{ fontSize: 11, fontWeight: 700, color: c, marginTop: 2 }}>{Math.abs(d) < 0.01 ? "=" : d > 0 ? `+${fmtCurrency(d)}` : fmtCurrency(d)}</div>; })()}
                </th>
                <th style={{ ...B2, textAlign: "right", color: "#a78bfa", lineHeight: 1.3 }}>
                  <div>Δ NET</div>
                  {(() => { const d = r2(totS.net - totE.net); const c = Math.abs(d) < 0.01 ? "var(--gray-7)" : d > 0 ? "var(--green-11)" : "var(--red-11)"; return <div style={{ fontSize: 11, fontWeight: 700, color: c, marginTop: 2 }}>{Math.abs(d) < 0.01 ? "=" : d > 0 ? `+${fmtCurrency(d)}` : fmtCurrency(d)}</div>; })()}
                </th>
                <th style={{ ...B2, textAlign: "left", color: "var(--gray-10)", minWidth: 200 }}>OBSERVAÇÃO</th>
              </tr>
            </thead>
            <tbody>
              {REVENUE_FIELDS.map((f, fi) => {
                const { gross: eG, net: eN } = getFieldAgg(f.key, mk0, allData);
                const { gross: sG, net: sN } = getFieldAgg(f.key, mk0, allDataEstab);
                const dG = r2(sG - eG), dN = r2(sN - eN);
                const dGColor = Math.abs(dG) < 0.01 ? "var(--gray-7)" : dG > 0 ? "var(--green-11)" : "var(--red-11)";
                const dNColor = Math.abs(dN) < 0.01 ? "var(--gray-7)" : dN > 0 ? "var(--green-11)" : "var(--red-11)";
                if (eG === 0 && eN === 0 && sG === 0 && sN === 0) return null;
                return (
                  <tr key={f.key} style={{ background: fi % 2 === 0 ? undefined : "var(--gray-1)" }}>
                    <td style={{ ...D2, textAlign: "left", fontWeight: 500, color: "var(--gray-12)" }}>{getLabel(f.key)}</td>
                    <td style={{ ...D2, textAlign: "right", color: eG !== 0 ? "var(--indigo-11)" : "var(--gray-7)", fontVariantNumeric: "tabular-nums" }}>{eG !== 0 ? fmtCurrency(eG) : "—"}</td>
                    <td style={{ ...D2, textAlign: "right", color: eN !== 0 ? "var(--teal-11)" : "var(--gray-7)", fontVariantNumeric: "tabular-nums" }}>{eN !== 0 ? fmtCurrency(eN) : "—"}</td>
                    <td style={{ ...D2, textAlign: "right", color: sG !== 0 ? "#34d399" : "var(--gray-7)", fontVariantNumeric: "tabular-nums" }}>{sG !== 0 ? fmtCurrency(sG) : "—"}</td>
                    <td style={{ ...D2, textAlign: "right", color: sN !== 0 ? "#2dd4bf" : "var(--gray-7)", fontVariantNumeric: "tabular-nums" }}>{sN !== 0 ? fmtCurrency(sN) : "—"}</td>
                    <td style={{ ...D2, textAlign: "right", fontWeight: 700, color: dGColor, fontVariantNumeric: "tabular-nums" }}>{Math.abs(dG) < 0.01 ? "=" : dG > 0 ? `+${fmtCurrency(dG)}` : fmtCurrency(dG)}</td>
                    <td style={{ ...D2, textAlign: "right", fontWeight: 700, color: dNColor, fontVariantNumeric: "tabular-nums" }}>{Math.abs(dN) < 0.01 ? "=" : dN > 0 ? `+${fmtCurrency(dN)}` : fmtCurrency(dN)}</td>
                    <td style={{ ...D2, textAlign: "left", padding: "3px 6px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <input type="text" value={compObs[f.key] || ""} placeholder="Observação…"
                          onChange={e => setCompObs(prev => ({ ...prev, [f.key]: e.target.value }))}
                          style={{ flex: 1, minWidth: 140, padding: "3px 7px", fontSize: 11, borderRadius: 5, border: compObs[f.key] ? "1px solid rgba(99,102,241,0.6)" : "1px solid var(--gray-5)", background: compObs[f.key] ? "rgba(99,102,241,0.06)" : "transparent", color: "var(--gray-12)", outline: "none" }}
                        />
                        {compObs[f.key] && (
                          <button type="button" onClick={() => handleSaveObsReceita(f.key)} disabled={!!savingObs[f.key]}
                            title={savedCompObs[f.key] === compObs[f.key] ? "Observação salva ✓" : "Salvar observação"}
                            style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 26, height: 26, borderRadius: 6, border: "none", background: savingObs[f.key] ? "var(--gray-6)" : savedCompObs[f.key] === compObs[f.key] ? "#16a34a" : "#4f46e5", color: "white", cursor: savingObs[f.key] ? "not-allowed" : "pointer", flexShrink: 0, transition: "all 0.15s" }}>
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

  const taxRate = data?.taxRate ?? 5.65;

  function monthTotals(mi) {
    if (!data?.fields) return { gross: 0, net: 0 };
    const mk = months[mi].ps.slice(0, 7);
    const gross = REVENUE_FIELDS.reduce((s, f) => s + numVal(data.fields[f.key]?.values?.[mk]), 0)
      + (data.extraFields || []).reduce((s, f) => s + numVal(f.values?.[mk]), 0);
    const net = REVENUE_FIELDS.reduce((s, f) => {
      const g = numVal(data.fields[f.key]?.values?.[mk]);
      return s + calcNet(g, taxRate);
    }, 0) + (data.extraFields || []).reduce((s, f) => s + calcNet(numVal(f.values?.[mk]), taxRate), 0);
    return { gross, net };
  }

  const SelectorBar = () => (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <label style={{ fontSize: 12, fontWeight: 600, color: "var(--gray-10)", whiteSpace: "nowrap" }}>Código do Projeto:</label>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" onClick={() => setSelectedCode("__TODOS__")} style={{ padding: "4px 12px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer", border: selectedCode === "__TODOS__" ? "1px solid var(--indigo-7)" : "1px solid var(--gray-6)", background: selectedCode === "__TODOS__" ? "var(--indigo-3)" : "var(--gray-2)", color: selectedCode === "__TODOS__" ? "var(--indigo-11)" : "var(--gray-10)", transition: "all 0.15s" }}>TODOS</button>
        {projectCodes.map((code) => (
          <button key={code} type="button" onClick={() => setSelectedCode(code)} style={{ padding: "4px 12px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer", border: selectedCode === code ? "1px solid var(--amber-7)" : "1px solid var(--gray-6)", background: selectedCode === code ? "var(--amber-3)" : "var(--gray-2)", color: selectedCode === code ? "var(--amber-11)" : "var(--gray-10)", transition: "all 0.15s" }}>{code}</button>
        ))}
      </div>
    </div>
  );

  if (selectedCode === "__TODOS__") {
    function aggField(fKey, moIdx) {
      const mk = months[moIdx].ps.slice(0, 7);
      let gross = 0, net = 0;
      for (const code of projectCodes) {
        const d = effectiveAllData[code];
        if (!d?.fields) continue;
        const g = numVal(d.fields[fKey]?.values?.[mk]);
        gross += g;
        net += calcNet(g, d.taxRate ?? 5.65);
      }
      return { gross, net };
    }
    function aggTotals(moIdx) {
      let gross = 0, net = 0;
      for (const f of REVENUE_FIELDS) { const a = aggField(f.key, moIdx); gross += a.gross; net += a.net; }
      return { gross, net };
    }
    function getLabel(fKey, defaultLabel) {
      for (const code of projectCodes) { const lbl = effectiveAllData[code]?.fields?.[fKey]?.label; if (lbl && lbl !== defaultLabel && lbl !== fKey) return lbl; }
      for (const code of projectCodes) { const lbl = effectiveAllData[code]?.fields?.[fKey]?.label; if (lbl) return lbl; }
      return defaultLabel || fKey;
    }
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <SelectorBar />
          <div style={{ display: "flex", borderRadius: 7, border: "1px solid var(--gray-6)", overflow: "hidden", marginLeft: 8 }}>
            {[{ id: "both", label: "G + N" }, { id: "gross", label: "Gross" }, { id: "net", label: "Net" }].map((m) => (
              <button key={m.id} type="button" onClick={() => setColMode(m.id)} style={{ padding: "3px 10px", fontSize: 11, fontWeight: 700, border: "none", cursor: "pointer", background: colMode === m.id ? "var(--green-9)" : "var(--gray-2)", color: colMode === m.id ? "white" : "var(--gray-10)", transition: "all 0.15s" }}>{m.label}</button>
            ))}
          </div>
        </div>
        <div style={{ fontSize: 11, color: "var(--gray-8)" }}>Totais agregados por linha — somente leitura. Selecione um projeto para editar.</div>
        <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid var(--green-6)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
            <thead>
              <tr style={{ background: "var(--green-3)" }}>
                <th style={{ padding: "7px 12px", fontSize: 9, fontWeight: 700, color: "var(--green-11)", textAlign: "left", width: 240, borderBottom: "2px solid var(--green-6)", position: "sticky", top: 0, zIndex: 2, background: "var(--green-3)", whiteSpace: "nowrap" }}>DESCRIÇÃO</th>
                {months.map((mo, i) => {
                  const { gross, net } = aggTotals(i);
                  const span = colMode === "both" ? 2 : 1;
                  const disp = colMode === "net" ? (net !== 0 ? fmtCurrency(net) : "—") : (gross !== 0 ? fmtCurrency(gross) : "—");
                  const disp2 = colMode === "both" && net !== 0 ? ` · N:${fmtCurrency(net)}` : "";
                  return (
                    <th key={mo.ps} colSpan={span} style={{ padding: "5px 8px", fontSize: 9, fontWeight: 700, color: "var(--green-11)", textAlign: "center", borderBottom: "2px solid var(--green-6)", position: "sticky", top: 0, zIndex: 2, background: "var(--green-3)", whiteSpace: "nowrap", lineHeight: 1.3 }}>
                      <div>{mo.label.toUpperCase()}</div>
                      <div style={{ fontSize: 9, opacity: 0.8 }}>{disp}{colMode === "both" ? disp2 : ""}</div>
                    </th>
                  );
                })}
              </tr>
              {colMode === "both" && (
                <tr style={{ background: "var(--green-2)" }}>
                  <th style={{ padding: "3px 12px", fontSize: 8, borderBottom: "1px solid var(--green-5)", textAlign: "left" }} />
                  {months.map((mo) => (
                    <React.Fragment key={mo.ps}>
                      <th style={{ padding: "3px 6px", fontSize: 8, fontWeight: 700, color: "var(--green-10)", textAlign: "right", borderBottom: "1px solid var(--green-5)", whiteSpace: "nowrap" }}>GROSS</th>
                      <th style={{ padding: "3px 6px", fontSize: 8, fontWeight: 700, color: "var(--teal-10)", textAlign: "right", borderBottom: "1px solid var(--green-5)", whiteSpace: "nowrap" }}>NET</th>
                    </React.Fragment>
                  ))}
                </tr>
              )}
            </thead>
            <tbody>
              {REVENUE_FIELDS.map((f, fi) => {
                const label = getLabel(f.key, f.defaultLabel || f.key);
                return (
                  <tr key={f.key} style={{ background: fi % 2 === 0 ? "var(--green-1)" : undefined, borderTop: "1px solid var(--green-4)" }}>
                    <td style={{ padding: "5px 12px", fontSize: 12, fontWeight: 500, color: "var(--gray-12)" }}>{label}</td>
                    {months.map((mo, mi) => {
                      const { gross, net } = aggField(f.key, mi);
                      const grossColor = gross !== 0 ? (gross > 0 ? "var(--green-11)" : "var(--red-11)") : "var(--gray-9)";
                      const netColor = net !== 0 ? (net > 0 ? "var(--teal-11)" : "var(--red-11)") : "var(--gray-7)";
                      return (
                        <React.Fragment key={mo.ps}>
                          {colMode !== "net" && <td style={{ padding: "4px 6px", textAlign: "right" }}><span style={{ fontSize: 12, fontWeight: gross !== 0 ? 700 : 400, color: grossColor, fontVariantNumeric: "tabular-nums" }}>{gross !== 0 ? fmtCurrency(gross) : "—"}</span></td>}
                          {colMode !== "gross" && <td style={{ padding: "4px 6px", textAlign: "right" }}><span style={{ fontSize: 12, fontWeight: net !== 0 ? 600 : 400, color: netColor, fontVariantNumeric: "tabular-nums" }}>{net !== 0 ? fmtCurrency(net) : "—"}</span></td>}
                        </React.Fragment>
                      );
                    })}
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
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <SelectorBar />
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: 8 }}>
          <label style={{ fontSize: 11, fontWeight: 600, color: "var(--gray-10)", whiteSpace: "nowrap" }}>Imposto (%):</label>
          <input type="number" min={0} max={100} step={0.01} value={data?.taxRate ?? 5.65} disabled={readOnly} onChange={(e) => setTaxRate(e.target.value)} style={{ width: 72, padding: "3px 7px", fontSize: 12, borderRadius: 5, border: "1px solid var(--violet-6)", background: "var(--violet-2)", color: "var(--gray-12)", fontWeight: 700, outline: "none", cursor: readOnly ? "not-allowed" : undefined, opacity: readOnly ? 0.6 : 1 }} />
          <span style={{ fontSize: 11, color: "var(--gray-9)" }}>Net = Gross × (1 − {(data?.taxRate ?? 5.65).toFixed(2)}%)</span>
        </div>
        <div style={{ display: "flex", borderRadius: 7, border: "1px solid var(--gray-6)", overflow: "hidden", marginLeft: 8 }}>
          {[{ id: "both", label: "G + N" }, { id: "gross", label: "Gross" }, { id: "net", label: "Net" }].map((m) => (
            <button key={m.id} type="button" onClick={() => setColMode(m.id)} style={{ padding: "3px 10px", fontSize: 11, fontWeight: 700, border: "none", cursor: "pointer", background: colMode === m.id ? "var(--green-9)" : "var(--gray-2)", color: colMode === m.id ? "white" : "var(--gray-10)", transition: "all 0.15s", letterSpacing: "0.03em" }}>{m.label}</button>
          ))}
        </div>
        {readOnly && <span style={{ fontSize: 11, color: "var(--red-11)", fontWeight: 600, background: "var(--red-2)", border: "1px solid var(--red-6)", padding: "3px 10px", borderRadius: 6 }}>🔒 Leitura — controle fechado</span>}
        {!readOnly && dirty && (
          <button type="button" onClick={handleSave} disabled={saving} style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 16px", borderRadius: 7, fontSize: 12, fontWeight: 700, border: "none", background: isEstab ? "rgba(16,185,129,0.9)" : "var(--indigo-9)", color: "white", cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.7 : 1 }}>
            <Save size={13} /> {saving ? "Salvando…" : isEstab ? "Salvar Estabilização" : "Salvar alterações"}
          </button>
        )}
      </div>
      {!data ? (
        <div style={{ padding: 32, textAlign: "center", color: "var(--gray-7)" }}>Carregando…</div>
      ) : (
        <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid var(--green-6)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
            <thead>
              <tr style={{ background: "var(--green-3)" }}>
                <th style={{ padding: "7px 12px", fontSize: 9, fontWeight: 700, color: "var(--green-11)", textAlign: "left", width: 240, borderBottom: "2px solid var(--green-6)", position: "sticky", top: 0, zIndex: 2, background: "var(--green-3)", whiteSpace: "nowrap" }}>DESCRIÇÃO</th>
                {months.map((mo, i) => {
                  const { gross, net } = monthTotals(i);
                  const span = colMode === "both" ? 2 : 1;
                  const disp = colMode === "net" ? (net !== 0 ? fmtCurrency(net) : "—") : (gross !== 0 ? fmtCurrency(gross) : "—");
                  const disp2 = colMode === "net" ? "" : (net !== 0 ? ` · N:${fmtCurrency(net)}` : "");
                  return (
                    <th key={mo.ps} colSpan={span} style={{ padding: "5px 8px", fontSize: 9, fontWeight: 700, color: "var(--green-11)", textAlign: "center", borderBottom: "2px solid var(--green-6)", position: "sticky", top: 0, zIndex: 2, background: "var(--green-3)", whiteSpace: "nowrap", lineHeight: 1.3 }}>
                      <div>{mo.label.toUpperCase()}</div>
                      <div style={{ fontSize: 9, opacity: 0.8 }}>{disp}{colMode === "both" ? disp2 : ""}</div>
                    </th>
                  );
                })}
              </tr>
              {colMode === "both" && (
                <tr style={{ background: "var(--green-2)" }}>
                  <th style={{ padding: "3px 12px", fontSize: 8, borderBottom: "1px solid var(--green-5)", textAlign: "left" }} />
                  {months.map((mo) => (
                    <React.Fragment key={mo.ps}>
                      <th style={{ padding: "3px 6px", fontSize: 8, fontWeight: 700, color: "var(--green-10)", textAlign: "right", borderBottom: "1px solid var(--green-5)", whiteSpace: "nowrap" }}>GROSS</th>
                      <th style={{ padding: "3px 6px", fontSize: 8, fontWeight: 700, color: "var(--teal-10)", textAlign: "right", borderBottom: "1px solid var(--green-5)", whiteSpace: "nowrap" }}>NET</th>
                    </React.Fragment>
                  ))}
                </tr>
              )}
            </thead>
            <tbody>
              {REVENUE_FIELDS.map((f, fi) => {
                const fieldData = data.fields?.[f.key];
                if (!fieldData) return null;
                return (
                  <tr key={f.key} style={{ background: fi % 2 === 0 ? "var(--green-1)" : undefined, borderTop: "1px solid var(--green-4)" }}>
                    <td style={{ padding: "5px 10px" }}>
                      <input type="text" value={fieldData.label} disabled={readOnly} onChange={(e) => setFieldLabel(f.key, e.target.value)}
                        style={{ width: "100%", padding: "3px 7px", fontSize: 12, borderRadius: 5, border: "1px solid var(--green-5)", background: "transparent", color: "var(--gray-12)", outline: "none", fontWeight: 500, cursor: readOnly ? "not-allowed" : undefined, opacity: readOnly ? 0.6 : 1 }}
                        onFocus={(e) => { e.target.style.borderColor = "var(--green-7)"; e.target.style.background = "rgba(255,255,255,0.08)"; }}
                        onBlur={(e) => { e.target.style.borderColor = "var(--green-5)"; e.target.style.background = "transparent"; }}
                      />
                    </td>
                    {months.map((mo) => {
                      const mk = mo.ps.slice(0, 7);
                      const gross = numVal(fieldData.values?.[mk]);
                      const net = calcNet(gross, taxRate);
                      const grossColor = gross !== 0 ? (gross > 0 ? "var(--green-11)" : "var(--red-11)") : "var(--gray-9)";
                      const netColor = net !== 0 ? (net > 0 ? "var(--teal-11)" : "var(--red-11)") : "var(--gray-7)";
                      return (
                        <React.Fragment key={mo.ps}>
                          {colMode !== "net" && (
                            <td style={{ padding: "4px 6px", textAlign: "right" }}>
                              <input type="number" value={gross || ""} placeholder="0" disabled={readOnly} onChange={(e) => setFieldValue(f.key, mk, e.target.value)}
                                style={{ width: 100, padding: "3px 7px", fontSize: 12, borderRadius: 5, border: "1px solid var(--green-5)", background: "transparent", color: grossColor, textAlign: "right", outline: "none", fontWeight: gross !== 0 ? 700 : 400, cursor: readOnly ? "not-allowed" : undefined, opacity: readOnly ? 0.6 : 1 }}
                                onFocus={(e) => { e.target.style.borderColor = "var(--green-7)"; e.target.style.background = "rgba(255,255,255,0.08)"; }}
                                onBlur={(e) => { e.target.style.borderColor = "var(--green-5)"; e.target.style.background = "transparent"; }}
                              />
                            </td>
                          )}
                          {colMode !== "gross" && (
                            <td style={{ padding: "4px 6px", textAlign: "right" }}>
                              <span style={{ fontSize: 12, fontWeight: net !== 0 ? 600 : 400, color: netColor, fontVariantNumeric: "tabular-nums" }}>
                                {net !== 0 ? fmtCurrency(net) : "—"}
                              </span>
                            </td>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tr>
                );
              })}
              {/* ── EXTRA custom revenue rows ── */}
              {(data.extraFields || []).map((ef) => (
                <tr key={ef.key} style={{ background: "rgba(99,102,241,0.04)", borderTop: "1px solid rgba(99,102,241,0.2)" }}>
                  <td style={{ padding: "5px 10px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      {!readOnly && (
                        <button type="button" title="Remover linha" onClick={() => removeExtraField(ef.key)}
                          style={{ flexShrink: 0, width: 18, height: 18, borderRadius: 4, border: "none", background: "transparent", color: "var(--gray-7)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, padding: 0, opacity: 0.5 }}
                          onMouseEnter={e => { e.currentTarget.style.color = "var(--red-11)"; e.currentTarget.style.opacity = "1"; e.currentTarget.style.background = "var(--red-2)"; }}
                          onMouseLeave={e => { e.currentTarget.style.color = "var(--gray-7)"; e.currentTarget.style.opacity = "0.5"; e.currentTarget.style.background = "transparent"; }}>
                          ✕
                        </button>
                      )}
                      <input type="text" value={ef.label} disabled={readOnly} onChange={(e) => setExtraFieldLabel(ef.key, e.target.value)}
                        style={{ flex: 1, padding: "3px 7px", fontSize: 12, borderRadius: 5, border: "1px solid rgba(99,102,241,0.4)", background: "transparent", color: "var(--gray-12)", outline: "none", fontWeight: 500, cursor: readOnly ? "not-allowed" : undefined, opacity: readOnly ? 0.6 : 1 }}
                        onFocus={(e) => { e.target.style.borderColor = "var(--indigo-7)"; e.target.style.background = "rgba(255,255,255,0.08)"; }}
                        onBlur={(e) => { e.target.style.borderColor = "rgba(99,102,241,0.4)"; e.target.style.background = "transparent"; }}
                      />
                    </div>
                  </td>
                  {months.map((mo) => {
                    const mk = mo.ps.slice(0, 7);
                    const gross = numVal(ef.values?.[mk]);
                    const net = calcNet(gross, taxRate);
                    const grossColor = gross !== 0 ? (gross > 0 ? "var(--indigo-11)" : "var(--red-11)") : "var(--gray-9)";
                    const netColor = net !== 0 ? (net > 0 ? "var(--teal-11)" : "var(--red-11)") : "var(--gray-7)";
                    return (
                      <React.Fragment key={mo.ps}>
                        {colMode !== "net" && (
                          <td style={{ padding: "4px 6px", textAlign: "right" }}>
                            <input type="number" value={gross || ""} placeholder="0" disabled={readOnly} onChange={(e) => setExtraFieldValue(ef.key, mk, e.target.value)}
                              style={{ width: 100, padding: "3px 7px", fontSize: 12, borderRadius: 5, border: "1px solid rgba(99,102,241,0.3)", background: "transparent", color: grossColor, textAlign: "right", outline: "none", fontWeight: gross !== 0 ? 700 : 400, cursor: readOnly ? "not-allowed" : undefined, opacity: readOnly ? 0.6 : 1 }}
                              onFocus={(e) => { e.target.style.borderColor = "var(--indigo-7)"; e.target.style.background = "rgba(255,255,255,0.08)"; }}
                              onBlur={(e) => { e.target.style.borderColor = "rgba(99,102,241,0.3)"; e.target.style.background = "transparent"; }}
                            />
                          </td>
                        )}
                        {colMode !== "gross" && (
                          <td style={{ padding: "4px 6px", textAlign: "right" }}>
                            <span style={{ fontSize: 12, fontWeight: net !== 0 ? 600 : 400, color: netColor, fontVariantNumeric: "tabular-nums" }}>
                              {net !== 0 ? fmtCurrency(net) : "—"}
                            </span>
                          </td>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tr>
              ))}
              {/* ── Add new custom row button ── */}
              {!readOnly && (
                <tr>
                  <td colSpan={colMode === "both" ? months.length * 2 + 1 : months.length + 1} style={{ padding: "8px 10px", borderTop: "1px dashed rgba(99,102,241,0.3)" }}>
                    <button type="button" onClick={addExtraField}
                      style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 12px", borderRadius: 6, border: "1px dashed rgba(99,102,241,0.5)", background: "transparent", color: "var(--indigo-11)", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
                      + Adicionar Linha
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
