import React, { useEffect, useMemo, useState } from "react";
import { subscribeToRevenue, REVENUE_FIELDS, subscribeToWip, saveWip } from "../services/financeiroExpensesService";
import { auth } from "../firebase";

/* ─── helpers ─────────────────────────────────────── */
function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function numVal(s) { return parseFloat(String(s || "0").replace(",", ".")) || 0; }
function calcNetLine(gross, taxRate) {
  return gross < 0 ? gross : Math.round(gross * (1 - taxRate / 100) * 100) / 100;
}
function fmtCurrency(v) {
  if (v == null) return "—";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency", currency: "BRL",
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(v);
}

/* ─── styles ──────────────────────────────────────── */
const TH = {
  padding: "9px 12px",
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: "0.07em",
  color: "var(--gray-9)",
  background: "var(--gray-2)",
  borderBottom: "2px solid var(--gray-4)",
  whiteSpace: "nowrap",
  position: "sticky",
  top: 0,
  zIndex: 2,
  textAlign: "right",
};
const THL = { ...TH, textAlign: "left" };
const TD = {
  padding: "6px 12px",
  fontSize: 12,
  borderBottom: "1px solid var(--gray-3)",
  whiteSpace: "nowrap",
  verticalAlign: "middle",
  textAlign: "right",
};
const TDL = { ...TD, textAlign: "left" };

/* ─── ROW DEFINITIONS ─────────────────────────────── */
const ROW_DEFS = [
  { key: "receitaNet",     label: "Receita Net",     color: "#4ade80", bg: "rgba(74,222,128,0.07)",  editable: false },
  { key: "wipAcumulado",  label: "WIP Acumulado",   color: "#60a5fa", bg: "rgba(96,165,250,0.07)",  editable: "month0only" },
  { key: "faturamentoNet",label: "Faturamento Net",  color: "#fb923c", bg: "rgba(251,146,60,0.07)",  editable: true },
  { key: "wipAtual",      label: "WIP Atual",        color: "#a78bfa", bg: "rgba(167,139,250,0.07)", editable: false },
];

/* ─── component ───────────────────────────────────── */
export default function FinanceiroWip({ projectCodes, months, startMonth }) {
  const [revenueData, setRevenueData] = useState({});
  const [wipEdits, setWipEdits] = useState({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMeta, setSavedMeta] = useState(null);

  // Subscribe to revenue for all project codes
  useEffect(() => {
    if (!projectCodes.length) return;
    const unsubs = projectCodes.map((code) =>
      subscribeToRevenue(code, (data) => {
        setRevenueData((prev) => ({ ...prev, [code]: data }));
      })
    );
    return () => unsubs.forEach((u) => u && u());
  }, [projectCodes.join(",")]); // eslint-disable-line

  // Subscribe to WIP saved data
  useEffect(() => {
    return subscribeToWip(startMonth, (data) => {
      setWipEdits(data?.projects || {});
      setDirty(false);
      setSavedMeta(data?.savedAt || data?.savedBy ? { savedAt: data.savedAt, savedBy: data.savedBy } : null);
    });
  }, [startMonth]);

  // Receita Net per project per month
  const receitaNetByProject = useMemo(() => {
    const result = {};
    for (const code of projectCodes) {
      const revData = revenueData[code];
      const taxRate = revData?.taxRate ?? 5.65;
      result[code] = {};
      for (const mo of months) {
        const mk = mo.ps.slice(0, 7);
        result[code][mk] = !revData?.fields
          ? 0
          : r2(REVENUE_FIELDS.reduce((s, f) => s + calcNetLine(numVal(revData.fields[f.key]?.values?.[mk]), taxRate), 0));
      }
    }
    return result;
  }, [revenueData, projectCodes, months]); // eslint-disable-line

  // WIP Acumulado per project per month
  const wipAcumuladoByProject = useMemo(() => {
    const result = {};
    for (const code of projectCodes) {
      result[code] = {};
      let prev = 0;
      months.forEach((mo, i) => {
        const mk = mo.ps.slice(0, 7);
        if (i === 0) {
          prev = r2(wipEdits[code]?.[mk]?.wipAcumulado ?? 0);
          result[code][mk] = prev;
        } else {
          const recNet = receitaNetByProject[code]?.[mk] ?? 0;
          const accum = r2(prev + recNet);
          result[code][mk] = accum;
          prev = accum;
        }
      });
    }
    return result;
  }, [wipEdits, receitaNetByProject, projectCodes, months]); // eslint-disable-line

  const handleChange = (code, mk, field, rawValue) => {
    const value = parseFloat(rawValue) || 0;
    setWipEdits((prev) => ({
      ...prev,
      [code]: {
        ...(prev[code] || {}),
        [mk]: { ...(prev[code]?.[mk] || {}), [field]: value },
      },
    }));
    setDirty(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const savedBy = auth?.currentUser?.displayName || auth?.currentUser?.email || "Usuário";
      await saveWip(startMonth, wipEdits, savedBy);
      setDirty(false);
    } catch (e) {
      console.error("WIP save error:", e);
    } finally {
      setSaving(false);
    }
  };

  if (!projectCodes.length) {
    return <div style={{ padding: 32, color: "var(--gray-8)", fontSize: 13 }}>Nenhum código de projeto disponível.</div>;
  }

  const mk0 = months[0]?.ps.slice(0, 7);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

      {/* ── Header bar ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", background: "rgba(167,139,250,0.08)", border: "1px solid rgba(167,139,250,0.25)", borderRadius: 10, flexWrap: "wrap" }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: "#a78bfa", textTransform: "uppercase", letterSpacing: "0.07em" }}>
          📊 WIP — Work In Progress
        </span>
        <span style={{ fontSize: 11, color: "var(--gray-8)" }}>
          {projectCodes.length} projeto(s) · {months.length} meses
        </span>
        {savedMeta && (
          <span style={{ fontSize: 11, color: "var(--gray-8)" }}>
            Salvo por <strong style={{ color: "#a78bfa" }}>{savedMeta.savedBy || "—"}</strong>
            {savedMeta.savedAt?.toDate
              ? ` em ${savedMeta.savedAt.toDate().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`
              : savedMeta.savedAt?.seconds
              ? ` em ${new Date(savedMeta.savedAt.seconds * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`
              : ""}
          </span>
        )}
        <button type="button" onClick={handleSave} disabled={saving || !dirty}
          style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 18px", borderRadius: 8, fontSize: 12, fontWeight: 700, border: "none", background: saving || !dirty ? "var(--gray-4)" : "rgba(167,139,250,0.9)", color: saving || !dirty ? "var(--gray-8)" : "#fff", cursor: saving || !dirty ? "not-allowed" : "pointer", transition: "all 0.15s" }}>
          {saving ? "Salvando…" : dirty ? "💾 Salvar WIP" : "✓ Salvo"}
        </button>
      </div>

      {/* ── Legend ── */}
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 11, color: "var(--gray-9)" }}>
        {ROW_DEFS.map((r) => (
          <span key={r.key}>
            <span style={{ color: r.color, fontWeight: 700 }}>■</span>{" "}
            <strong>{r.label}</strong>
            {r.key === "receitaNet" && <span style={{ color: "var(--gray-7)", marginLeft: 4 }}>(calculado da aba RECEITA)</span>}
            {r.key === "wipAcumulado" && <span style={{ color: "var(--gray-7)", marginLeft: 4 }}>({months[0]?.label} editável · demais = WIP anterior + Receita Net)</span>}
            {r.key === "faturamentoNet" && <span style={{ color: "var(--gray-7)", marginLeft: 4 }}>(editável)</span>}
            {r.key === "wipAtual" && <span style={{ color: "var(--gray-7)", marginLeft: 4 }}>(WIP Acumulado − Faturamento Net)</span>}
          </span>
        ))}
      </div>

      {/* ── Table ── */}
      <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid var(--gray-4)" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
          <thead>
            <tr>
              <th style={{ ...THL, minWidth: 180 }}>PROJETO / LINHA</th>
              {months.map((mo) => (
                <th key={mo.ps} style={{ ...TH, minWidth: 140 }}>{mo.label.toUpperCase()}</th>
              ))}
              <th style={{ ...TH, color: "#a78bfa", minWidth: 140 }}>TOTAL</th>
            </tr>
          </thead>
          <tbody>
            {projectCodes.map((code) => {
              // Pre-compute all row values for this project
              const computedRows = ROW_DEFS.map((rowDef) => {
                const values = {};
                months.forEach((mo) => {
                  const mk = mo.ps.slice(0, 7);
                  const recNet   = receitaNetByProject[code]?.[mk] ?? 0;
                  const wipAccum = wipAcumuladoByProject[code]?.[mk] ?? 0;
                  const fatNet   = r2(wipEdits[code]?.[mk]?.faturamentoNet ?? 0);
                  if      (rowDef.key === "receitaNet")     values[mk] = recNet;
                  else if (rowDef.key === "wipAcumulado")   values[mk] = wipAccum;
                  else if (rowDef.key === "faturamentoNet") values[mk] = fatNet;
                  else if (rowDef.key === "wipAtual")       values[mk] = r2(wipAccum - fatNet);
                });
                const total = r2(Object.values(values).reduce((s, v) => s + (v || 0), 0));
                return { ...rowDef, values, total };
              });

              return (
                <React.Fragment key={code}>
                  {/* Project code banner row */}
                  <tr>
                    <td colSpan={months.length + 2} style={{ padding: "7px 12px", background: "var(--gray-2)", borderBottom: "1px solid var(--gray-4)", borderTop: "2px solid var(--gray-5)" }}>
                      <span style={{ fontSize: 12, fontWeight: 800, color: "var(--amber-11)", background: "var(--amber-3)", border: "1px solid var(--amber-7)", borderRadius: 7, padding: "3px 12px", letterSpacing: "0.05em" }}>
                        {code}
                      </span>
                    </td>
                  </tr>

                  {/* Data rows */}
                  {computedRows.map((row, rowIdx) => (
                    <tr key={row.key} style={{ background: row.bg }}>
                      {/* Label cell */}
                      <td style={{ ...TDL, paddingLeft: 24, fontWeight: 700, color: row.color, fontSize: 11, borderLeft: `3px solid ${row.color}` }}>
                        {row.label}
                      </td>

                      {/* Month cells */}
                      {months.map((mo, mi) => {
                        const mk = mo.ps.slice(0, 7);
                        const val = row.values[mk] ?? 0;
                        const isEditable = row.editable === true || (row.editable === "month0only" && mi === 0);

                        // Field name in Firestore
                        const fieldName = row.key === "wipAcumulado" ? "wipAcumulado" : "faturamentoNet";

                        if (isEditable) {
                          return (
                            <td key={mk} style={{ ...TD, background: "rgba(255,255,255,0.03)", padding: "4px 8px" }}>
                              <input
                                type="number"
                                min={0}
                                step={100}
                                value={val === 0 ? "" : val}
                                placeholder="0,00"
                                onChange={(e) => handleChange(code, mk, fieldName, e.target.value)}
                                style={{
                                  width: "100%",
                                  padding: "4px 8px",
                                  textAlign: "right",
                                  fontSize: 12,
                                  fontWeight: 700,
                                  borderRadius: 6,
                                  border: `1px solid ${val ? row.color + "88" : "var(--gray-5)"}`,
                                  background: val ? `${row.color}11` : "var(--gray-2)",
                                  color: val ? row.color : "var(--gray-11)",
                                  outline: "none",
                                  fontVariantNumeric: "tabular-nums",
                                }}
                              />
                            </td>
                          );
                        }

                        // Read-only cell
                        const isNeg = val < 0;
                        return (
                          <td key={mk} style={{ ...TD }}>
                            <span style={{ fontWeight: 600, color: val === 0 ? "var(--gray-7)" : isNeg ? "var(--red-11)" : row.color, fontVariantNumeric: "tabular-nums" }}>
                              {val === 0 ? "—" : fmtCurrency(val)}
                            </span>
                          </td>
                        );
                      })}

                      {/* Total cell */}
                      <td style={{ ...TD, background: "rgba(167,139,250,0.08)", fontWeight: 700, color: row.key === "wipAtual" ? "#a78bfa" : row.color }}>
                        {row.total === 0 ? "—" : fmtCurrency(row.total)}
                      </td>
                    </tr>
                  ))}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
