import React, { useEffect, useState, useMemo } from "react";
import { ChevronDown, ChevronRight, Maximize2, X, MessageSquare } from "lucide-react";
import RichTextEditor from "./RichTextEditor";
import { ComposedChart, Bar, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine, LabelList } from "recharts";
import { loadExpenses, subscribeToExpenses, mergeWithDefaults, DEFAULT_CATEGORIES, REVENUE_FIELDS, subscribeToRevenue, mergeRevenueWithDefaults, loadExpensesEstab, subscribeToExpensesEstab, subscribeToRevenueEstab } from "../services/financeiroExpensesService";

function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function calcNetLine(gross, taxRate) {
  if (gross < 0) return gross;
  return Math.round(gross * (1 - taxRate / 100) * 100) / 100;
}
function fmtCurrency(v) {
  if (!v && v !== 0) return "—";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}
function fmtPct(v) {
  if (v === null || v === undefined || isNaN(v)) return "—";
  return v.toFixed(2) + "%";
}
function numVal(s) { return parseFloat(String(s || "0").replace(",", ".")) || 0; }

const B = { padding: "6px 8px", fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", borderBottom: "2px solid var(--gray-4)", whiteSpace: "nowrap", background: "var(--gray-2)", position: "sticky", top: 0, zIndex: 2, textAlign: "right" };
const D = { padding: "5px 8px", fontSize: 12, borderBottom: "1px solid var(--gray-3)", whiteSpace: "nowrap", verticalAlign: "middle", textAlign: "right" };

const marColor = (m) => m === null ? "var(--gray-7)" : m >= 30 ? "var(--green-11)" : m >= 0 ? "var(--amber-11)" : "var(--red-11)";

export default function FinanceiroResumo({ rows, rowsEstab = [], months, projectCodeOptions, mode = "estimativa", horaAdicionais = {}, horaAdicionaisEstab = {} }) {
  const isEstab = mode === "estabilizacao";
  const isComp = mode === "comparativo";
  const [expanded, setExpanded] = useState(new Set());
  const [expandedCompCusto, setExpandedCompCusto] = useState(new Set());
  const [expandedCl, setExpandedCl] = useState(new Set());
  const [expandedSections, setExpandedSections] = useState(new Set(["grafico", "consolidada", "porProjeto", "custo", "tipoCusto", "receita"]));
  const toggleSection = (key) => setExpandedSections(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const [expensesData, setExpensesData] = useState({});
  const [revenueData, setRevenueData] = useState({});
  const [expensesDataEstab, setExpensesDataEstab] = useState({});
  const [revenueDataEstab, setRevenueDataEstab] = useState({});

  useEffect(() => {
    if (!projectCodeOptions?.length) return;
    const subscribeFn = isEstab ? subscribeToExpensesEstab : subscribeToExpenses;
    const unsubs = projectCodeOptions.map((code) =>
      subscribeFn(code, (saved) => {
        setExpensesData((prev) => ({ ...prev, [code]: mergeWithDefaults(saved, code, months) }));
      })
    );
    return () => unsubs.forEach((u) => u && u());
  }, [projectCodeOptions?.join(","), months.map(m => m.ps).join(","), isEstab]);

  // Always load estab expenses for comparativo
  useEffect(() => {
    if (!isComp || !projectCodeOptions?.length) return;
    const unsubsE = projectCodeOptions.map((code) =>
      subscribeToExpenses(code, (saved) => {
        setExpensesData((prev) => ({ ...prev, [code]: mergeWithDefaults(saved, code, months) }));
      })
    );
    const unsubsS = projectCodeOptions.map((code) =>
      subscribeToExpensesEstab(code, (saved) => {
        setExpensesDataEstab((prev) => ({ ...prev, [code]: mergeWithDefaults(saved, code, months) }));
      })
    );
    return () => { unsubsE.forEach(u => u && u()); unsubsS.forEach(u => u && u()); };
  }, [isComp, projectCodeOptions?.join(","), months.map(m => m.ps).join(",")]);

  useEffect(() => {
    if (!projectCodeOptions?.length) return;
    const subscribeFn = isEstab ? subscribeToRevenueEstab : subscribeToRevenue;
    const unsubs = projectCodeOptions.map((code) =>
      subscribeFn(code, (saved) => {
        setRevenueData((prev) => ({ ...prev, [code]: mergeRevenueWithDefaults(saved, code, months) }));
      })
    );
    return () => unsubs.forEach((u) => u && u());
  }, [projectCodeOptions?.join(","), months.map(m => m.ps).join(","), isEstab]);

  // Always load estab revenue for comparativo
  useEffect(() => {
    if (!isComp || !projectCodeOptions?.length) return;
    const unsubsE = projectCodeOptions.map((code) =>
      subscribeToRevenue(code, (saved) => {
        setRevenueData((prev) => ({ ...prev, [code]: mergeRevenueWithDefaults(saved, code, months) }));
      })
    );
    const unsubsS = projectCodeOptions.map((code) =>
      subscribeToRevenueEstab(code, (saved) => {
        setRevenueDataEstab((prev) => ({ ...prev, [code]: mergeRevenueWithDefaults(saved, code, months) }));
      })
    );
    return () => { unsubsE.forEach(u => u && u()); unsubsS.forEach(u => u && u()); };
  }, [isComp, projectCodeOptions?.join(","), months.map(m => m.ps).join(",")]);

  const toggleExpand = (code) => setExpanded((prev) => {
    const n = new Set(prev); n.has(code) ? n.delete(code) : n.add(code); return n;
  });

  const costByProject = useMemo(() => {
    const map = {};
    for (const r of rows) {
      const pc = r.user?.projectCode || "__SEM__";
      const contract = r.user?.contract || "—";
      const cl = r.classificacao;
      if (!map[pc]) map[pc] = {};
      const key = `${contract}|||${cl}`;
      if (!map[pc][key]) map[pc][key] = { contract, classificacao: cl, monthValues: months.map(() => 0) };
      r.monthValues.forEach((v, i) => { map[pc][key].monthValues[i] = r2(map[pc][key].monthValues[i] + v); });
    }
    return map;
  }, [rows, months]);

  const allCodes = useMemo(() => {
    const s = new Set([...projectCodeOptions]);
    Object.keys(costByProject).forEach((k) => { if (k !== "__SEM__") s.add(k); });
    return [...s].sort();
  }, [projectCodeOptions, costByProject]);

  function projectHENHCost(code) {
    const memberRows = rows.filter(r => (r.user?.projectCode || "__SEM__") === code);
    return months.map((mo) => {
      const mk = mo.ps.slice(0, 7);
      return r2(memberRows.reduce((s, r) => {
        const he = horaAdicionais[r.id]?.[mk]?.he || 0;
        const hn = horaAdicionais[r.id]?.[mk]?.hn || 0;
        return s + r2((he + hn) * r.csrRate);
      }, 0));
    });
  }

  function projectMonthCost(code) {
    const peopleCost = months.map((_, i) => {
      const groups = costByProject[code] || {};
      return r2(Object.values(groups).reduce((s, g) => s + (g.monthValues[i] || 0), 0));
    });
    const expData = expensesData[code];
    const expCost = months.map((mo) => {
      const mk = mo.ps.slice(0, 7);
      if (!expData?.categories) return 0;
      const catSum = r2(DEFAULT_CATEGORIES.reduce((s, cat) => {
        const fields = expData.categories[cat.name] || {};
        return s + Object.values(fields).reduce((fs, f) => fs + numVal(f?.values?.[mk]), 0);
      }, 0));
      // Add actualLineDetail groups (independent of category fields)
      const detailSum = expData?.actualLineDetail?.length
        ? expData.actualLineDetail.reduce((s, r) => s + (r.values?.[mk] || 0), 0)
        : 0;
      return r2(catSum + detailSum);
    });
    const hehnCost = projectHENHCost(code);
    return { peopleCost, expCost, hehnCost, total: months.map((_, i) => r2(peopleCost[i] + expCost[i] + hehnCost[i])) };
  }

  function projectMonthRevenue(code) {
    const revData = revenueData[code];
    const taxRate = revData?.taxRate ?? 5.65;
    return months.map((mo) => {
      const mk = mo.ps.slice(0, 7);
      if (!revData?.fields) return { gross: 0, net: 0 };
      const gross = REVENUE_FIELDS.reduce((s, f) => s + numVal(revData.fields[f.key]?.values?.[mk]), 0);
      const net = REVENUE_FIELDS.reduce((s, f) => {
        const g = numVal(revData.fields[f.key]?.values?.[mk]);
        return s + calcNetLine(g, taxRate);
      }, 0);
      return { gross, net: r2(net) };
    });
  }

  // ── Estab cost/revenue helpers (for comparativo) ──
  const costByProjectEstab = useMemo(() => {
    const map = {};
    for (const r of rowsEstab) {
      const pc = r.user?.projectCode || "__SEM__";
      const contract = r.user?.contract || "—";
      const cl = r.classificacao;
      if (!map[pc]) map[pc] = {};
      const key = `${contract}|||${cl}`;
      if (!map[pc][key]) map[pc][key] = { contract, classificacao: cl, monthValues: months.map(() => 0) };
      r.monthValues.forEach((v, i) => { map[pc][key].monthValues[i] = r2(map[pc][key].monthValues[i] + v); });
    }
    return map;
  }, [rowsEstab, months]);

  function projectHENHCostEstab(code) {
    const memberRows = rowsEstab.filter(r => (r.user?.projectCode || "__SEM__") === code);
    return months.map((mo) => {
      const mk = mo.ps.slice(0, 7);
      return r2(memberRows.reduce((s, r) => {
        const he = horaAdicionaisEstab[r.id]?.[mk]?.he || 0;
        const hn = horaAdicionaisEstab[r.id]?.[mk]?.hn || 0;
        return s + r2((he + hn) * r.csrRate);
      }, 0));
    });
  }

  function projectMonthCostEstab(code) {
    const peopleCost = months.map((_, i) => {
      const groups = costByProjectEstab[code] || {};
      return r2(Object.values(groups).reduce((s, g) => s + (g.monthValues[i] || 0), 0));
    });
    const expData = expensesDataEstab[code];
    const expCost = months.map((mo) => {
      const mk = mo.ps.slice(0, 7);
      if (!expData?.categories) return 0;
      const catSum = r2(DEFAULT_CATEGORIES.reduce((s, cat) => {
        const fields = expData.categories[cat.name] || {};
        return s + Object.values(fields).reduce((fs, f) => fs + numVal(f?.values?.[mk]), 0);
      }, 0));
      const detailSum = expData?.actualLineDetail?.length
        ? expData.actualLineDetail.reduce((s, r) => s + (r.values?.[mk] || 0), 0)
        : 0;
      return r2(catSum + detailSum);
    });
    const hehnCost = projectHENHCostEstab(code);
    return { peopleCost, expCost, hehnCost, total: months.map((_, i) => r2(peopleCost[i] + expCost[i] + hehnCost[i])) };
  }

  function projectMonthRevenueEstab(code) {
    const revData = revenueDataEstab[code];
    const taxRate = revData?.taxRate ?? 5.65;
    return months.map((mo) => {
      const mk = mo.ps.slice(0, 7);
      if (!revData?.fields) return { gross: 0, net: 0 };
      const gross = REVENUE_FIELDS.reduce((s, f) => s + numVal(revData.fields[f.key]?.values?.[mk]), 0);
      const net = REVENUE_FIELDS.reduce((s, f) => {
        const g = numVal(revData.fields[f.key]?.values?.[mk]);
        return s + calcNetLine(g, taxRate);
      }, 0);
      return { gross, net: r2(net) };
    });
  }

  const grandCostTotals = months.map((_, i) => r2(allCodes.reduce((s, c) => s + projectMonthCost(c).total[i], 0)));
  const grandRevTotals = months.map((_, i) => {
    const g = allCodes.reduce((s, c) => s + projectMonthRevenue(c)[i].gross, 0);
    const n = allCodes.reduce((s, c) => s + projectMonthRevenue(c)[i].net, 0);
    return { gross: r2(g), net: r2(n) };
  });

  const CONTRACT_COLORS = {
    "Consultoria": "var(--indigo-11)",
    "GDNe": "var(--green-11)",
    "Subcontratado": "var(--orange-11)",
  };

  // Cost by classification (contract type) across ALL projects
  const costByClassificacao = useMemo(() => {
    const map = {};
    for (const r of rows) {
      const cl = r.classificacao || "—";
      if (!map[cl]) map[cl] = { monthValues: months.map(() => 0), contract: r.user?.contract || "" };
      r.monthValues.forEach((v, i) => { map[cl].monthValues[i] = r2(map[cl].monthValues[i] + v); });
    }
    return map;
  }, [rows, months]);

  const CL_DISPLAY = {
    "External Subcontracting Cost": { label: "Subcontratado", sub: "External Subcontracting Cost", color: "var(--orange-11)", bg: "var(--orange-3)", border: "var(--orange-7)" },
    "Service Rendered Cost": { label: "Consultoria", sub: "Service Rendered Cost", color: "var(--indigo-11)", bg: "var(--indigo-3)", border: "var(--indigo-7)" },
    "Centers Cost": { label: "GDNe", sub: "Centers Cost", color: "var(--green-11)", bg: "var(--green-3)", border: "var(--green-7)" },
    "—": { label: "Outros", sub: "—", color: "var(--gray-10)", bg: "var(--gray-3)", border: "var(--gray-6)" },
  };

  // ── Consolidated totals ──
  const totCosts = months.map((_, i) => r2(allCodes.reduce((s, c) => s + projectMonthCost(c).total[i], 0)));
  const totRevs = months.map((_, i) => r2(allCodes.reduce((s, c) => s + projectMonthRevenue(c)[i].net, 0)));
  const totMargins = months.map((_, i) => totRevs[i] !== 0 ? ((totRevs[i] - totCosts[i]) / totRevs[i]) * 100 : null);
  const grandCost = r2(totCosts.reduce((s, v) => s + v, 0));
  const grandRev = r2(totRevs.reduce((s, v) => s + v, 0));
  const grandMar = grandRev !== 0 ? ((grandRev - grandCost) / grandRev) * 100 : null;

  // Chart data
  const chartData = months.map((mo, i) => ({
    label: mo.label,
    custo: totCosts[i] || 0,
    receita: totRevs[i] || 0,
    margem: totMargins[i] !== null && totMargins[i] !== undefined ? Math.round(totMargins[i] * 100) / 100 : null,
  }));

  const fmtCurrencyShort = (v) => {
    if (!v && v !== 0) return "—";
    if (Math.abs(v) >= 1e6) return `R$ ${(v / 1e6).toFixed(2)}M`;
    if (Math.abs(v) >= 1e3) return `R$ ${(v / 1e3).toFixed(0)}K`;
    return fmtCurrency(v);
  };

  // ── SAP copy helper ─────────────────────────────────────────────────────────
  const [copiedCell, setCopiedCell] = useState(null);
  const copySAP = (v, cellId) => {
    if (!v && v !== 0) return;
    const sapVal = Number(v).toFixed(2);
    navigator.clipboard?.writeText(sapVal).catch(() => {});
    setCopiedCell(cellId);
    setTimeout(() => setCopiedCell(c => c === cellId ? null : c), 1400);
  };
  // SAP cell wrapper — renders formatted value with copy-on-click
  const SAPCell = ({ v, cellId, style, zeroColor = "var(--gray-7)", posColor = "var(--red-11)", negColor = "var(--red-11)", fontSize = 12, fontWeight = 400, background }) => {
    const isZero = !v && v !== 0;
    const hasVal = !isZero && v !== 0;
    const color = hasVal ? (v > 0 ? posColor : negColor) : zeroColor;
    const isCopied = copiedCell === cellId;
    return (
      <td onClick={() => hasVal && copySAP(v, cellId)}
        title={hasVal ? `Copiar para SAP: ${Number(v).toFixed(2)}` : undefined}
        style={{ ...D, ...style, fontSize, fontWeight: hasVal ? (fontWeight || 600) : 400, color: isCopied ? "var(--green-11)" : color, cursor: hasVal ? "copy" : undefined, background, transition: "color 0.2s", userSelect: "none" }}>
        {isCopied ? "✓" : (hasVal ? fmtCurrency(v) : "—")}
      </td>
    );
  };

  const [compObs, setCompObs] = useState("");
  const [obsModalOpen, setObsModalOpen] = useState(false);
  const [obsModalDraft, setObsModalDraft] = useState("");
  const [obsEditorKey, setObsEditorKey] = useState(0);
  const [chartModalOpen, setChartModalOpen] = useState(false);

  // Load obs from localStorage when month changes
  useEffect(() => {
    if (!isComp || !months?.length) return;
    const saved = localStorage.getItem(`obs_comp_${months[0].ps}`);
    if (saved) setCompObs(saved);
  }, [months[0]?.ps, isComp]);

  const CustomTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    return (
      <div style={{ background: "var(--gray-1)", border: "1px solid var(--gray-6)", borderRadius: 8, padding: "10px 14px", fontSize: 12, minWidth: 220 }}>
        <div style={{ fontWeight: 700, marginBottom: 6, color: "var(--gray-12)" }}>{label}</div>
        {payload.map((p, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 16, color: p.color, marginBottom: 2 }}>
            <span style={{ fontWeight: 600 }}>{p.name}</span>
            <span style={{ fontWeight: 700 }}>{(p.dataKey?.includes("margem") || p.dataKey?.includes("Margem")) ? (p.value !== null ? `${p.value.toFixed(2)}%` : "—") : fmtCurrency(p.value)}</span>
          </div>
        ))}
      </div>
    );
  };

  // ── COMPARATIVO MODE ────────────────────────────────────────────────────────
  if (isComp) {
    const mo0 = months[0];
    const mk0 = mo0.ps.slice(0, 7);
    const r2l = (n) => Math.round((Number(n) || 0) * 100) / 100;

    // Per-month grouped chart data
    const compChartData = months.map((mo, i) => {
      const eC = r2l(allCodes.reduce((s, c) => s + projectMonthCost(c).total[i], 0));
      const sC = r2l(allCodes.reduce((s, c) => s + projectMonthCostEstab(c).total[i], 0));
      const eR = r2l(allCodes.reduce((s, c) => s + projectMonthRevenue(c)[i].net, 0));
      const sR = r2l(allCodes.reduce((s, c) => s + projectMonthRevenueEstab(c)[i].net, 0));
      return {
        label: mo.label,
        custoEstima: eC, custoEstab: sC,
        recEstima: eR, recEstab: sR,
        margemEstima: eR !== 0 ? Math.round(((eR - eC) / eR) * 10000) / 100 : null,
        margemEstab: sR !== 0 ? Math.round(((sR - sC) / sR) * 10000) / 100 : null,
      };
    });

    // Current month (months[0]) values
    const eC0 = r2l(allCodes.reduce((s, c) => s + projectMonthCost(c).total[0], 0));
    const sC0 = r2l(allCodes.reduce((s, c) => s + projectMonthCostEstab(c).total[0], 0));
    const eR0 = r2l(allCodes.reduce((s, c) => s + projectMonthRevenue(c)[0].net, 0));
    const sR0 = r2l(allCodes.reduce((s, c) => s + projectMonthRevenueEstab(c)[0].net, 0));
    const eM0 = eR0 !== 0 ? ((eR0 - eC0) / eR0) * 100 : null;
    const sM0 = sR0 !== 0 ? ((sR0 - sC0) / sR0) * 100 : null;

    const BC = { padding: "6px 8px", fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", borderBottom: "2px solid var(--gray-4)", whiteSpace: "nowrap", background: "var(--gray-2)", position: "sticky", top: 0, zIndex: 2, textAlign: "right" };
    const DC = { padding: "5px 8px", fontSize: 12, borderBottom: "1px solid var(--gray-3)", whiteSpace: "nowrap", verticalAlign: "middle", textAlign: "right" };

    // Reusable comparativo table row renderer
    const CompRow = ({ label, eVal, sVal, eColor = "var(--indigo-11)", sColor = "#34d399", fmt = fmtCurrency, diff = true, bgE, bgS }) => {
      const dVal = typeof eVal === "number" && typeof sVal === "number" ? r2l(sVal - eVal) : null;
      const dColor = dVal === null ? "var(--gray-7)" : Math.abs(dVal) < 0.01 ? "var(--gray-7)" : dVal > 0 ? "var(--green-11)" : "var(--red-11)";
      return (
        <tr>
          <td style={{ ...DC, textAlign: "left", fontWeight: 600, color: "var(--gray-11)", background: bgE || undefined }}>{label}</td>
          <td style={{ ...DC, color: eVal !== 0 ? eColor : "var(--gray-7)", fontWeight: eVal !== 0 ? 600 : 400, background: bgE || "rgba(99,102,241,0.04)" }}>{eVal !== null && eVal !== 0 ? fmt(eVal) : "—"}</td>
          <td style={{ ...DC, color: sVal !== 0 ? sColor : "var(--gray-7)", fontWeight: sVal !== 0 ? 600 : 400, background: bgS || "rgba(16,185,129,0.04)" }}>{sVal !== null && sVal !== 0 ? fmt(sVal) : "—"}</td>
          {diff && <td style={{ ...DC, fontWeight: 700, color: dColor }}>{dVal === null ? "—" : Math.abs(dVal) < 0.01 ? "=" : dVal > 0 ? `+${fmt(dVal)}` : fmt(dVal)}</td>}
        </tr>
      );
    };

    const CompHeader = ({ title, subtitle }) => (
      <tr style={{ background: "rgba(99,102,241,0.08)" }}>
        <th style={{ ...BC, textAlign: "left", width: 240, color: "var(--gray-10)" }}>{title}{subtitle && <span style={{ fontSize: 10, fontWeight: 400, color: "var(--gray-7)", marginLeft: 6 }}>{subtitle}</span>}</th>
        <th style={{ ...BC, color: "var(--indigo-11)", lineHeight: 1.3 }}><div>ESTIMATIVA</div><div style={{ fontSize: 9, color: "var(--indigo-9)", marginTop: 1 }}>{mo0.label.toUpperCase()}</div></th>
        <th style={{ ...BC, color: "#34d399", lineHeight: 1.3 }}><div>ESTABILIZAÇÃO</div><div style={{ fontSize: 9, color: "#34d399", marginTop: 1 }}>{mo0.label.toUpperCase()}</div></th>
        <th style={{ ...BC, color: "#818cf8" }}>DIFERENÇA</th>
      </tr>
    );

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>

        {/* Title + obs icon */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#818cf8", display: "flex", alignItems: "center", gap: 8 }}>
            ⚖️ COMPARATIVO RESUMO — {mo0.label.toUpperCase()}
            <span style={{ fontSize: 11, fontWeight: 400, color: "var(--gray-7)" }}>Estimativa vs Estabilização · mês atual</span>
            <button
              type="button"
              title={compObs && compObs.replace(/<[^>]*>/g,"").trim() ? "Ver / Editar justificativa" : "Adicionar justificativa / observação"}
              onClick={() => { setObsModalDraft(compObs); setObsModalOpen(true); }}
              style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 9px", borderRadius: 7, border: compObs && compObs.replace(/<[^>]*>/g,"").trim() ? "1px solid rgba(99,102,241,0.5)" : "1px solid var(--gray-6)", background: compObs && compObs.replace(/<[^>]*>/g,"").trim() ? "rgba(99,102,241,0.12)" : "var(--gray-2)", color: compObs && compObs.replace(/<[^>]*>/g,"").trim() ? "#818cf8" : "var(--gray-8)", cursor: "pointer", fontSize: 11, fontWeight: 600, flexShrink: 0, transition: "all 0.15s" }}>
              <MessageSquare size={13} />
              {compObs && compObs.replace(/<[^>]*>/g,"").trim() ? "Ver justificativa" : "Justificativa"}
              {compObs && compObs.replace(/<[^>]*>/g,"").trim() && <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#818cf8", flexShrink: 0 }} />}
            </button>
          </div>
        </div>

        {/* Obs Modal */}
        {obsModalOpen && (
          <div onClick={() => setObsModalOpen(false)} style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.72)", zIndex: 9998, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
            <div onClick={e => e.stopPropagation()} style={{ background: "var(--gray-1)", borderRadius: 14, border: "1px solid rgba(99,102,241,0.3)", padding: 24, width: "min(92vw, 760px)", maxHeight: "84vh", display: "flex", flexDirection: "column", gap: 14, overflow: "hidden", boxSizing: "border-box" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#818cf8", display: "flex", alignItems: "center", gap: 7 }}>
                  <MessageSquare size={15} /> JUSTIFICATIVA / OBSERVAÇÃO — {mo0.label.toUpperCase()}
                </span>
                <button type="button" onClick={() => setObsModalOpen(false)} style={{ display: "flex", alignItems: "center", gap: 5, padding: "4px 11px", borderRadius: 7, border: "1px solid var(--gray-6)", background: "var(--gray-2)", color: "var(--gray-10)", cursor: "pointer", fontSize: 11, fontWeight: 700 }}>
                  <X size={13} /> Fechar
                </button>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflow: "auto", overflowX: "hidden", fontSize: 13 }}>
                <RichTextEditor
                  key={obsEditorKey}
                  content={obsModalDraft}
                  onChange={setObsModalDraft}
                  minHeight="240px"
                  enableMentions={false}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexShrink: 0 }}>
                {obsModalDraft && obsModalDraft.replace(/<[^>]*>/g, "").trim() && (
                  <button type="button" onClick={() => { setObsModalDraft(""); setObsEditorKey(k => k + 1); }} style={{ padding: "6px 14px", borderRadius: 7, border: "1px solid var(--gray-6)", background: "transparent", color: "var(--gray-9)", cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
                    Limpar
                  </button>
                )}
                <button type="button" onClick={() => { setCompObs(obsModalDraft); if (months?.length) localStorage.setItem(`obs_comp_${months[0].ps}`, obsModalDraft); setObsModalOpen(false); }} style={{ padding: "6px 20px", borderRadius: 7, border: "none", background: "#4f46e5", color: "white", cursor: "pointer", fontSize: 12, fontWeight: 700 }}>
                  Salvar
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── GRÁFICO COMPARATIVO ── */}
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <div onClick={() => toggleSection("grafico")} style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase", cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
              {expandedSections.has("grafico") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              EVOLUÇÃO MENSAL — COMPARATIVO
              <span style={{ fontSize: 10, fontWeight: 400, color: "var(--gray-7)", textTransform: "none", letterSpacing: 0, marginLeft: 4 }}>Barras agrupadas Estima vs Estab · Margens como linhas</span>
            </div>
            <button type="button" onClick={() => setChartModalOpen(true)} title="Expandir gráfico" style={{ display: "flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 8, border: "1px solid rgba(129,140,248,0.4)", background: "rgba(99,102,241,0.08)", color: "#818cf8", cursor: "pointer", fontSize: 11, fontWeight: 700, flexShrink: 0 }}>
              <Maximize2 size={13} /> Expandir
            </button>
          </div>
          {expandedSections.has("grafico") && <div style={{ background: "var(--gray-1)", borderRadius: 12, border: "1px solid var(--gray-4)", padding: "16px 8px 8px 0" }}>
            <ResponsiveContainer width="100%" height={340}>
              <ComposedChart data={compChartData} margin={{ top: 28, right: 60, left: 20, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--gray-9)", fontWeight: 600 }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="money" orientation="left" tickFormatter={fmtCurrencyShort} tick={{ fontSize: 10, fill: "var(--gray-8)" }} axisLine={false} tickLine={false} width={72} />
                <YAxis yAxisId="pct" orientation="right" tickFormatter={(v) => v !== null ? `${v.toFixed(0)}%` : ""} tick={{ fontSize: 10, fill: "#a78bfa" }} axisLine={false} tickLine={false} width={44} domain={["auto", "auto"]} />
                  <Tooltip content={<CustomTooltip />} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                <Bar yAxisId="money" dataKey="custoEstima" name="Custo Estima" fill="rgba(239,68,68,0.6)" radius={[3,3,0,0]} maxBarSize={16}>
                  <LabelList dataKey="custoEstima" position="top" formatter={(v) => v >= 1e6 ? `${(v/1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v/1e3)}k` : ""} style={{ fontSize: 8, fill: "rgba(239,68,68,0.9)", fontWeight: 700 }} />
                </Bar>
                <Bar yAxisId="money" dataKey="custoEstab" name="Custo Estab" fill="rgba(251,146,60,0.75)" radius={[3,3,0,0]} maxBarSize={16}>
                  <LabelList dataKey="custoEstab" position="top" formatter={(v) => v >= 1e6 ? `${(v/1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v/1e3)}k` : ""} style={{ fontSize: 8, fill: "rgba(251,146,60,0.9)", fontWeight: 700 }} />
                </Bar>
                <Bar yAxisId="money" dataKey="recEstima" name="Receita Estima" fill="rgba(20,184,166,0.6)" radius={[3,3,0,0]} maxBarSize={16}>
                  <LabelList dataKey="recEstima" position="top" formatter={(v) => v >= 1e6 ? `${(v/1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v/1e3)}k` : ""} style={{ fontSize: 8, fill: "rgba(20,184,166,0.9)", fontWeight: 700 }} />
                </Bar>
                <Bar yAxisId="money" dataKey="recEstab" name="Receita Estab" fill="rgba(52,211,153,0.75)" radius={[3,3,0,0]} maxBarSize={16}>
                  <LabelList dataKey="recEstab" position="top" formatter={(v) => v >= 1e6 ? `${(v/1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v/1e3)}k` : ""} style={{ fontSize: 8, fill: "rgba(52,211,153,0.9)", fontWeight: 700 }} />
                </Bar>
                <Line yAxisId="pct" type="monotone" dataKey="margemEstima" name="Margem Estima %" stroke="#a78bfa" strokeWidth={2} strokeDasharray="6 3" dot={{ r: 4, fill: "#a78bfa", strokeWidth: 0 }} connectNulls>
                  <LabelList dataKey="margemEstima" position="top" formatter={(v) => v !== null && v !== undefined ? `${v.toFixed(1)}%` : ""} style={{ fontSize: 8, fill: "#a78bfa", fontWeight: 700 }} offset={6} />
                </Line>
                <Line yAxisId="pct" type="monotone" dataKey="margemEstab" name="Margem Estab %" stroke="#34d399" strokeWidth={2} strokeDasharray="4 2" dot={{ r: 4, fill: "#34d399", strokeWidth: 0 }} connectNulls>
                  <LabelList dataKey="margemEstab" position="bottom" formatter={(v) => v !== null && v !== undefined ? `${v.toFixed(1)}%` : ""} style={{ fontSize: 8, fill: "#34d399", fontWeight: 700 }} offset={8} />
                </Line>
                <ReferenceLine yAxisId="pct" y={0} stroke="rgba(239,68,68,0.4)" strokeDasharray="4 2" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>}
        </div>

        {/* ── CONTRACT MARGEM — CONSOLIDADA comparativo ── */}
        <div>
          <div onClick={() => toggleSection("consolidada")} style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase", marginBottom: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
            {expandedSections.has("consolidada") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            CONTRACT MARGEM — CONSOLIDADA
          </div>
          {expandedSections.has("consolidada") && <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid rgba(99,102,241,0.3)" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 600 }}>
              <thead><CompHeader title="LINHA" /></thead>
              <tbody>
                <CompRow label="Custo Total" eVal={eC0} sVal={sC0} eColor="var(--red-11)" sColor="rgba(251,146,60,0.9)" />
                <CompRow label="Receita Total (Net)" eVal={eR0} sVal={sR0} eColor="var(--teal-11)" sColor="#34d399" />
                <CompRow label="% Margem" eVal={eM0} sVal={sM0} eColor={marColor(eM0)} sColor={marColor(sM0)} fmt={(v) => v !== null ? `${v.toFixed(2)}%` : "—"} />
              </tbody>
            </table>
          </div>}
        </div>

        {/* ── CONTRACT MARGEM — POR PROJETO comparativo ── */}
        <div>
          <div onClick={() => toggleSection("porProjeto")} style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase", marginBottom: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
            {expandedSections.has("porProjeto") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            CONTRACT MARGEM — POR PROJETO
          </div>
          {expandedSections.has("porProjeto") && <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid rgba(99,102,241,0.3)" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 600 }}>
              <thead>
                <tr style={{ background: "rgba(99,102,241,0.08)" }}>
                  <th style={{ ...BC, textAlign: "left", width: 200, color: "var(--gray-10)" }}>PROJETO / LINHA</th>
                  <th style={{ ...BC, color: "var(--indigo-11)" }}>ESTIMATIVA</th>
                  <th style={{ ...BC, color: "#34d399" }}>ESTABILIZAÇÃO</th>
                  <th style={{ ...BC, color: "#818cf8" }}>DIFERENÇA</th>
                </tr>
              </thead>
              <tbody>
                {allCodes.map((code, ci) => {
                  const eC = projectMonthCost(code).total[0];
                  const sC = projectMonthCostEstab(code).total[0];
                  const eR = projectMonthRevenue(code)[0].net;
                  const sR = projectMonthRevenueEstab(code)[0].net;
                  const eM = eR !== 0 ? ((eR - eC) / eR) * 100 : null;
                  const sM = sR !== 0 ? ((sR - sC) / sR) * 100 : null;
                  return (
                    <React.Fragment key={code}>
                      <tr style={{ background: "rgba(99,102,241,0.05)" }}>
                        <td colSpan={4} style={{ padding: "5px 10px", fontSize: 11, fontWeight: 700, borderBottom: "1px solid var(--gray-3)", borderTop: ci > 0 ? "2px solid rgba(99,102,241,0.2)" : "none" }}>
                          <span style={{ background: "var(--amber-3)", border: "1px solid var(--amber-7)", color: "var(--amber-11)", borderRadius: 6, padding: "1px 7px" }}>{code}</span>
                        </td>
                      </tr>
                      <CompRow label="  Custo" eVal={eC} sVal={sC} eColor="var(--red-11)" sColor="rgba(251,146,60,0.9)" />
                      <CompRow label="  Receita (Net)" eVal={eR} sVal={sR} eColor="var(--teal-11)" sColor="#34d399" />
                      <CompRow label="  % Margem" eVal={eM} sVal={sM} eColor={marColor(eM)} sColor={marColor(sM)} fmt={(v) => v !== null ? `${v.toFixed(2)}%` : "—"} />
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>}
        </div>

        {/* ── CUSTO POR PROJETO comparativo ── */}
        <div>
          <div onClick={() => toggleSection("custo")} style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase", marginBottom: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
            {expandedSections.has("custo") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            CUSTO — POR CÓDIGO DE PROJETO
            <span style={{ fontSize: 10, fontWeight: 400, color: "var(--gray-7)", marginLeft: 4 }}>Pessoas + Expenses · {mo0.label.toUpperCase()}</span>
          </div>
          {expandedSections.has("custo") && (() => {
            const grandECusto = r2l(allCodes.reduce((s, c) => s + projectMonthCost(c).total[0], 0));
            const grandSCusto = r2l(allCodes.reduce((s, c) => s + projectMonthCostEstab(c).total[0], 0));
            const grandDCusto = r2l(grandSCusto - grandECusto);
            const grandDCustoColor = Math.abs(grandDCusto) < 0.01 ? "var(--gray-7)" : grandDCusto > 0 ? "var(--green-11)" : "var(--red-11)";
            return (
              <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid rgba(99,102,241,0.3)" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 600 }}>
                  <thead>
                    <tr style={{ background: "rgba(99,102,241,0.08)" }}>
                      <th style={{ ...BC, textAlign: "left", width: 240, color: "var(--gray-10)" }}>CÓD. PROJETO</th>
                      <th style={{ ...BC, color: "var(--indigo-11)", lineHeight: 1.3 }}>
                        <div>ESTIMATIVA</div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: "var(--indigo-11)", marginTop: 1 }}>{grandECusto !== 0 ? fmtCurrency(grandECusto) : "—"}</div>
                      </th>
                      <th style={{ ...BC, color: "#34d399", lineHeight: 1.3 }}>
                        <div>ESTABILIZAÇÃO</div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: "#34d399", marginTop: 1 }}>{grandSCusto !== 0 ? fmtCurrency(grandSCusto) : "—"}</div>
                      </th>
                      <th style={{ ...BC, color: "#818cf8", lineHeight: 1.3 }}>
                        <div>DIFERENÇA</div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: grandDCustoColor, marginTop: 1 }}>{Math.abs(grandDCusto) < 0.01 ? "=" : grandDCusto > 0 ? `+${fmtCurrency(grandDCusto)}` : fmtCurrency(grandDCusto)}</div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {allCodes.map((code, ci) => {
                      const eC = projectMonthCost(code).total[0];
                      const sC = projectMonthCostEstab(code).total[0];
                      const diff = r2l(sC - eC);
                      const diffColor = Math.abs(diff) < 0.01 ? "var(--gray-7)" : diff > 0 ? "var(--green-11)" : "var(--red-11)";
                      const isOpen = expandedCompCusto.has(code);

                      // Breakdown data
                      const eGroups = costByProject[code] || {};
                      const sGroups = costByProjectEstab[code] || {};
                      const allGroupKeys = Array.from(new Set([...Object.keys(eGroups), ...Object.keys(sGroups)]));
                      const eHehn = r2l(projectHENHCost(code)[0]);
                      const sHehn = r2l(projectHENHCostEstab(code)[0]);

                      return (
                        <React.Fragment key={code}>
                          <tr style={{ background: "var(--gray-2)", cursor: "pointer" }} onClick={() => setExpandedCompCusto(prev => { const n = new Set(prev); n.has(code) ? n.delete(code) : n.add(code); return n; })}>
                            <td style={{ ...DC, textAlign: "left" }}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                {isOpen ? <ChevronDown size={13} style={{ color: "var(--amber-11)", flexShrink: 0 }} /> : <ChevronRight size={13} style={{ color: "var(--amber-11)", flexShrink: 0 }} />}
                                <span style={{ background: "var(--amber-3)", border: "1px solid var(--amber-7)", color: "var(--amber-11)", borderRadius: 6, padding: "1px 7px", fontSize: 11, fontWeight: 700 }}>{code}</span>
                              </span>
                            </td>
                            <td style={{ ...DC, color: eC !== 0 ? "var(--indigo-11)" : "var(--gray-7)", fontWeight: eC !== 0 ? 700 : 400, fontVariantNumeric: "tabular-nums" }}>{eC !== 0 ? fmtCurrency(eC) : "—"}</td>
                            <td style={{ ...DC, color: sC !== 0 ? "#34d399" : "var(--gray-7)", fontWeight: sC !== 0 ? 700 : 400, fontVariantNumeric: "tabular-nums" }}>{sC !== 0 ? fmtCurrency(sC) : "—"}</td>
                            <td style={{ ...DC, fontWeight: 700, color: diffColor, fontVariantNumeric: "tabular-nums" }}>{Math.abs(diff) < 0.01 ? "=" : diff > 0 ? `+${fmtCurrency(diff)}` : fmtCurrency(diff)}</td>
                          </tr>
                          {isOpen && (
                            <>
                              {/* People cost by classification */}
                              {allGroupKeys.map((key) => {
                                const eG = eGroups[key];
                                const sG = sGroups[key];
                                const parts = key.split("|||");
                                const cl = parts[1] || "—";
                                const eVal = r2l(eG?.monthValues[0] || 0);
                                const sVal = r2l(sG?.monthValues[0] || 0);
                                const dVal = r2l(sVal - eVal);
                                const dColor = Math.abs(dVal) < 0.01 ? "var(--gray-7)" : dVal > 0 ? "var(--green-11)" : "var(--red-11)";
                                const info = CL_DISPLAY[cl] || CL_DISPLAY["—"];
                                if (eVal === 0 && sVal === 0) return null;
                                return (
                                  <tr key={key} style={{ background: "var(--gray-1)" }}>
                                    <td style={{ ...DC, textAlign: "left", paddingLeft: 28 }}>
                                      <span style={{ fontSize: 11, fontWeight: 800, padding: "2px 7px", borderRadius: 999, background: info.bg, border: `1px solid ${info.border}`, color: info.color }}>{info.label}</span>
                                      <span style={{ fontSize: 10, color: "var(--gray-7)", marginLeft: 5 }}>· {cl}</span>
                                    </td>
                                    <td style={{ ...DC, color: eVal !== 0 ? "var(--indigo-11)" : "var(--gray-7)", fontVariantNumeric: "tabular-nums", fontSize: 11 }}>{eVal !== 0 ? fmtCurrency(eVal) : "—"}</td>
                                    <td style={{ ...DC, color: sVal !== 0 ? "#34d399" : "var(--gray-7)", fontVariantNumeric: "tabular-nums", fontSize: 11 }}>{sVal !== 0 ? fmtCurrency(sVal) : "—"}</td>
                                    <td style={{ ...DC, fontWeight: 700, color: dColor, fontVariantNumeric: "tabular-nums", fontSize: 11 }}>{Math.abs(dVal) < 0.01 ? "=" : dVal > 0 ? `+${fmtCurrency(dVal)}` : fmtCurrency(dVal)}</td>
                                  </tr>
                                );
                              })}
                              {/* HE/HN */}
                              {(eHehn > 0 || sHehn > 0) && (() => {
                                const dVal = r2l(sHehn - eHehn);
                                const dColor = Math.abs(dVal) < 0.01 ? "var(--gray-7)" : dVal > 0 ? "var(--green-11)" : "var(--red-11)";
                                return (
                                  <tr style={{ background: "rgba(251,146,60,0.04)" }}>
                                    <td style={{ ...DC, textAlign: "left", paddingLeft: 28, color: "#fb923c", fontWeight: 700, fontSize: 11 }}>⚡ HE / HN · Horas Adicionais</td>
                                    <td style={{ ...DC, color: eHehn > 0 ? "#fb923c" : "var(--gray-7)", fontVariantNumeric: "tabular-nums", fontSize: 11 }}>{eHehn > 0 ? fmtCurrency(eHehn) : "—"}</td>
                                    <td style={{ ...DC, color: sHehn > 0 ? "#fb923c" : "var(--gray-7)", fontVariantNumeric: "tabular-nums", fontSize: 11 }}>{sHehn > 0 ? fmtCurrency(sHehn) : "—"}</td>
                                    <td style={{ ...DC, fontWeight: 700, color: dColor, fontVariantNumeric: "tabular-nums", fontSize: 11 }}>{Math.abs(dVal) < 0.01 ? "=" : dVal > 0 ? `+${fmtCurrency(dVal)}` : fmtCurrency(dVal)}</td>
                                  </tr>
                                );
                              })()}
                              {/* Expenses by category */}
                              {DEFAULT_CATEGORIES.map((cat) => {
                                const eExp = expensesData[code];
                                const sExp = expensesDataEstab[code];
                                const eVal = r2l(eExp?.categories?.[cat.name] ? Object.values(eExp.categories[cat.name]).reduce((s, f) => s + numVal(f?.values?.[mk0]), 0) : 0);
                                const sVal = r2l(sExp?.categories?.[cat.name] ? Object.values(sExp.categories[cat.name]).reduce((s, f) => s + numVal(f?.values?.[mk0]), 0) : 0);
                                if (eVal === 0 && sVal === 0) return null;
                                const dVal = r2l(sVal - eVal);
                                const dColor = Math.abs(dVal) < 0.01 ? "var(--gray-7)" : dVal > 0 ? "var(--green-11)" : "var(--red-11)";
                                return (
                                  <tr key={cat.name} style={{ background: "var(--gray-1)" }}>
                                    <td style={{ ...DC, textAlign: "left", paddingLeft: 28, color: "var(--orange-11)", fontSize: 11 }}>📦 {cat.name}</td>
                                    <td style={{ ...DC, color: eVal !== 0 ? "var(--orange-11)" : "var(--gray-7)", fontVariantNumeric: "tabular-nums", fontSize: 11 }}>{eVal !== 0 ? fmtCurrency(eVal) : "—"}</td>
                                    <td style={{ ...DC, color: sVal !== 0 ? "var(--orange-11)" : "var(--gray-7)", fontVariantNumeric: "tabular-nums", fontSize: 11 }}>{sVal !== 0 ? fmtCurrency(sVal) : "—"}</td>
                                    <td style={{ ...DC, fontWeight: 700, color: dColor, fontVariantNumeric: "tabular-nums", fontSize: 11 }}>{Math.abs(dVal) < 0.01 ? "=" : dVal > 0 ? `+${fmtCurrency(dVal)}` : fmtCurrency(dVal)}</td>
                                  </tr>
                                );
                              })}
                              {/* actualLineDetail groups — Estimativa vs Estabilização */}
                              {(() => {
                                const eExp = expensesData[code];
                                const sExp = expensesDataEstab[code];
                                const eNames = [...new Set((eExp?.actualLineDetail || []).map(r => r.nomeAmigavel).filter(Boolean))];
                                const sNames = [...new Set((sExp?.actualLineDetail || []).map(r => r.nomeAmigavel).filter(Boolean))];
                                const allNames = [...new Set([...eNames, ...sNames])].sort();
                                return allNames.map(nome => {
                                  const eVal = r2l((eExp?.actualLineDetail || []).filter(r => r.nomeAmigavel === nome).reduce((s, r) => s + (r.values?.[mk0] || 0), 0));
                                  const sVal = r2l((sExp?.actualLineDetail || []).filter(r => r.nomeAmigavel === nome).reduce((s, r) => s + (r.values?.[mk0] || 0), 0));
                                  if (eVal === 0 && sVal === 0) return null;
                                  const dVal = r2l(sVal - eVal);
                                  const dColor = Math.abs(dVal) < 0.01 ? "var(--gray-7)" : dVal > 0 ? "var(--green-11)" : "var(--red-11)";
                                  return (
                                    <tr key={'det-comp-'+nome} style={{ background: 'rgba(6,182,212,0.03)' }}>
                                      <td style={{ ...DC, textAlign: "left", paddingLeft: 28, color: 'var(--cyan-11)', fontWeight: 600, fontSize: 11 }}>📊 {nome}</td>
                                      <td style={{ ...DC, color: eVal !== 0 ? 'var(--cyan-11)' : 'var(--gray-7)', fontVariantNumeric: 'tabular-nums', fontSize: 11 }}>{eVal !== 0 ? fmtCurrency(eVal) : '—'}</td>
                                      <td style={{ ...DC, color: sVal !== 0 ? 'var(--cyan-11)' : 'var(--gray-7)', fontVariantNumeric: 'tabular-nums', fontSize: 11 }}>{sVal !== 0 ? fmtCurrency(sVal) : '—'}</td>
                                      <td style={{ ...DC, fontWeight: 700, color: dColor, fontVariantNumeric: 'tabular-nums', fontSize: 11 }}>{Math.abs(dVal) < 0.01 ? '=' : dVal > 0 ? `+${fmtCurrency(dVal)}` : fmtCurrency(dVal)}</td>
                                    </tr>
                                  );
                                });
                              })()}
                            </>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </div>

        {/* ── CUSTO PESSOAS POR TIPO comparativo ── */}
        <div>
          <div onClick={() => toggleSection("tipoCusto")} style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase", marginBottom: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
            {expandedSections.has("tipoCusto") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            CUSTO PESSOAS — POR TIPO DE CONTRATO
          </div>
          {expandedSections.has("tipoCusto") && (() => {
            const clKeys = Object.keys(costByClassificacao).sort();
            const costByClEstab = {};
            for (const r of rowsEstab) { const cl = r.classificacao || "—"; if (!costByClEstab[cl]) costByClEstab[cl] = 0; costByClEstab[cl] = r2(costByClEstab[cl] + (r.monthValues[0] || 0)); }
            return (
              <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid rgba(99,102,241,0.3)" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 600 }}>
                  <thead><CompHeader title="TIPO" /></thead>
                  <tbody>
                    {clKeys.map((cl) => {
                      const info = CL_DISPLAY[cl] || CL_DISPLAY["—"];
                      const eV = costByClassificacao[cl]?.monthValues[0] || 0;
                      const sV = costByClEstab[cl] || 0;
                      return <CompRow key={cl} label={<span style={{ fontSize: 11, fontWeight: 800, padding: "2px 7px", borderRadius: 999, background: info.bg, border: `1px solid ${info.border}`, color: info.color }}>{info.label}</span>} eVal={eV} sVal={sV} eColor={info.color} sColor={info.color} />;
                    })}
                    <CompRow label={<strong>TOTAL PESSOAS</strong>} eVal={r2(clKeys.reduce((s, cl) => s + (costByClassificacao[cl]?.monthValues[0] || 0), 0))} sVal={r2(clKeys.reduce((s, cl) => s + (costByClEstab[cl] || 0), 0))} eColor="var(--indigo-11)" sColor="#34d399" />
                  </tbody>
                </table>
              </div>
            );
          })()}
        </div>

        {/* ── RECEITA comparativo ── */}
        <div>
          <div onClick={() => toggleSection("receita")} style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase", marginBottom: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
            {expandedSections.has("receita") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            RECEITA — POR PROJETO
          </div>
          {expandedSections.has("receita") && <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid rgba(99,102,241,0.3)" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 600 }}>
              <thead>
                <tr style={{ background: "rgba(99,102,241,0.08)" }}>
                  <th style={{ ...BC, textAlign: "left", width: 200, color: "var(--gray-10)" }}>PROJETO</th>
                  <th style={{ ...BC, color: "var(--indigo-11)" }}>ESTIMA NET</th>
                  <th style={{ ...BC, color: "#34d399" }}>ESTAB NET</th>
                  <th style={{ ...BC, color: "#818cf8" }}>DIFERENÇA</th>
                </tr>
              </thead>
              <tbody>
                {allCodes.map(code => (
                  <CompRow key={code}
                    label={<span style={{ background: "var(--amber-3)", border: "1px solid var(--amber-7)", color: "var(--amber-11)", borderRadius: 6, padding: "1px 7px", fontSize: 11, fontWeight: 700 }}>{code}</span>}
                    eVal={projectMonthRevenue(code)[0].net} sVal={projectMonthRevenueEstab(code)[0].net}
                    eColor="var(--teal-11)" sColor="#34d399"
                  />
                ))}
                <CompRow label={<strong>TOTAL RECEITA NET</strong>} eVal={eR0} sVal={sR0} eColor="var(--teal-11)" sColor="#34d399" />
              </tbody>
            </table>
          </div>}
        </div>

        {/* ── MODAL GRÁFICO EXPANDIDO ── */}
        {chartModalOpen && (
          <div onClick={() => setChartModalOpen(false)} style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.78)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px 20px" }}>
            <div onClick={e => e.stopPropagation()} style={{ background: "var(--gray-1)", borderRadius: 16, border: "1px solid var(--gray-4)", padding: "20px 20px 16px 12px", width: "98vw", maxWidth: 1700, maxHeight: "92vh", overflow: "auto", boxSizing: "border-box" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#818cf8", textTransform: "uppercase", letterSpacing: "0.06em" }}>📊 EVOLUÇÃO MENSAL — COMPARATIVO · {mo0.label.toUpperCase()}</span>
                <button type="button" onClick={() => setChartModalOpen(false)} style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 12px", borderRadius: 8, border: "1px solid var(--gray-6)", background: "var(--gray-2)", color: "var(--gray-10)", cursor: "pointer", fontSize: 11, fontWeight: 700 }}>
                  <X size={13} /> Fechar
                </button>
              </div>
              <ResponsiveContainer width="100%" height={520}>
                <ComposedChart data={compChartData} margin={{ top: 52, right: 80, left: 20, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "var(--gray-9)", fontWeight: 600 }} axisLine={false} tickLine={false} />
                  <YAxis yAxisId="money" orientation="left" tickFormatter={fmtCurrencyShort} tick={{ fontSize: 11, fill: "var(--gray-8)" }} axisLine={false} tickLine={false} width={80} />
                  <YAxis yAxisId="pct" orientation="right" tickFormatter={(v) => v !== null ? `${v.toFixed(0)}%` : ""} tick={{ fontSize: 11, fill: "#a78bfa" }} axisLine={false} tickLine={false} width={54} domain={["auto", "auto"]} />
                  <Tooltip content={<CustomTooltip />} />
                  <Legend iconType="circle" iconSize={9} wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                  <Bar yAxisId="money" dataKey="custoEstima" name="Custo Estima" fill="rgba(239,68,68,0.6)" radius={[4,4,0,0]} maxBarSize={28}>
                    <LabelList dataKey="custoEstima" position="top" formatter={(v) => v >= 1e6 ? `${(v/1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v/1e3)}k` : ""} style={{ fontSize: 9, fill: "rgba(239,68,68,0.9)", fontWeight: 700 }} />
                  </Bar>
                  <Bar yAxisId="money" dataKey="custoEstab" name="Custo Estab" fill="rgba(251,146,60,0.75)" radius={[4,4,0,0]} maxBarSize={28}>
                    <LabelList dataKey="custoEstab" position="top" formatter={(v) => v >= 1e6 ? `${(v/1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v/1e3)}k` : ""} style={{ fontSize: 9, fill: "rgba(251,146,60,0.9)", fontWeight: 700 }} />
                  </Bar>
                  <Bar yAxisId="money" dataKey="recEstima" name="Receita Estima" fill="rgba(20,184,166,0.6)" radius={[4,4,0,0]} maxBarSize={28}>
                    <LabelList dataKey="recEstima" position="top" formatter={(v) => v >= 1e6 ? `${(v/1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v/1e3)}k` : ""} style={{ fontSize: 9, fill: "rgba(20,184,166,0.9)", fontWeight: 700 }} />
                  </Bar>
                  <Bar yAxisId="money" dataKey="recEstab" name="Receita Estab" fill="rgba(52,211,153,0.75)" radius={[4,4,0,0]} maxBarSize={28}>
                    <LabelList dataKey="recEstab" position="top" formatter={(v) => v >= 1e6 ? `${(v/1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v/1e3)}k` : ""} style={{ fontSize: 9, fill: "rgba(52,211,153,0.9)", fontWeight: 700 }} />
                  </Bar>
                  <Line yAxisId="pct" type="monotone" dataKey="margemEstima" name="Margem Estima %" stroke="#a78bfa" strokeWidth={2.5} strokeDasharray="6 3" dot={{ r: 5, fill: "#a78bfa", strokeWidth: 0 }} connectNulls>
                    <LabelList dataKey="margemEstima" position="top" formatter={(v) => v !== null && v !== undefined ? `${v.toFixed(1)}%` : ""} style={{ fontSize: 10, fill: "#a78bfa", fontWeight: 700 }} offset={10} />
                  </Line>
                  <Line yAxisId="pct" type="monotone" dataKey="margemEstab" name="Margem Estab %" stroke="#34d399" strokeWidth={2.5} strokeDasharray="4 2" dot={{ r: 5, fill: "#34d399", strokeWidth: 0 }} connectNulls>
                    <LabelList dataKey="margemEstab" position="bottom" formatter={(v) => v !== null && v !== undefined ? `${v.toFixed(1)}%` : ""} style={{ fontSize: 10, fill: "#34d399", fontWeight: 700 }} offset={12} />
                  </Line>
                  <ReferenceLine yAxisId="pct" y={0} stroke="rgba(239,68,68,0.4)" strokeDasharray="4 2" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>

      {/* ── GRÁFICO CUSTO / RECEITA / MARGEM ── */}
      <div>
        <div onClick={() => toggleSection("grafico")} style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase", marginBottom: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
          {expandedSections.has("grafico") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          EVOLUÇÃO MENSAL
          <span style={{ fontSize: 10, fontWeight: 400, color: "var(--gray-7)", textTransform: "none", letterSpacing: 0, marginLeft: 4 }}>Custo · Receita (barras) · Margem % (linha)</span>
        </div>
        {expandedSections.has("grafico") && <div style={{ background: "var(--gray-1)", borderRadius: 12, border: "1px solid var(--gray-4)", padding: "16px 8px 8px 0" }}>
          <ResponsiveContainer width="100%" height={320}>
            <ComposedChart data={chartData} margin={{ top: 28, right: 60, left: 20, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--gray-9)", fontWeight: 600 }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="money" orientation="left" tickFormatter={fmtCurrencyShort} tick={{ fontSize: 10, fill: "var(--gray-8)" }} axisLine={false} tickLine={false} width={72} />
              <YAxis yAxisId="pct" orientation="right" tickFormatter={(v) => v !== null ? `${v.toFixed(0)}%` : ""} tick={{ fontSize: 10, fill: "#a78bfa" }} axisLine={false} tickLine={false} width={44} domain={["auto", "auto"]} />
              <Tooltip content={<CustomTooltip />} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
              <Bar yAxisId="money" dataKey="custo" name="Custo" fill="rgba(239,68,68,0.75)" radius={[3,3,0,0]} maxBarSize={22}>
                <LabelList dataKey="custo" position="top" formatter={(v) => v >= 1e6 ? `${(v/1e6).toFixed(1)}M` : `${Math.round(v/1e3)}k`} style={{ fontSize: 9, fill: "rgba(239,68,68,0.95)", fontWeight: 700 }} />
              </Bar>
              <Bar yAxisId="money" dataKey="receita" name="Receita Net" fill="rgba(20,184,166,0.75)" radius={[3,3,0,0]} maxBarSize={22}>
                <LabelList dataKey="receita" position="top" formatter={(v) => v >= 1e6 ? `${(v/1e6).toFixed(1)}M` : `${Math.round(v/1e3)}k`} style={{ fontSize: 9, fill: "rgba(20,184,166,0.95)", fontWeight: 700 }} />
              </Bar>
              <Area yAxisId="pct" type="monotone" dataKey="margem" name="Margem %" stroke="#a78bfa" strokeWidth={2} strokeDasharray="6 3" fill="rgba(167,139,250,0.18)" dot={{ r: 4, fill: "#a78bfa", strokeWidth: 0 }} activeDot={{ r: 6 }} connectNulls>
                <LabelList dataKey="margem" position="top" formatter={(v) => v !== null && v !== undefined ? `${v.toFixed(2)}%` : ""} style={{ fontSize: 9, fill: "#a78bfa", fontWeight: 700 }} offset={8} />
              </Area>
              <ReferenceLine yAxisId="pct" y={0} stroke="rgba(239,68,68,0.4)" strokeDasharray="4 2" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>}
      </div>

      {/* ── CONTRACT MARGEM — CONSOLIDADA (topo) ── */}
      <div>
        <div onClick={() => toggleSection("consolidada")} style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase", marginBottom: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
          {expandedSections.has("consolidada") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          CONTRACT MARGEM — CONSOLIDADA
          <span style={{ fontSize: 10, fontWeight: 400, color: "var(--gray-7)", textTransform: "none", letterSpacing: 0, marginLeft: 4 }}>Soma de todos os projetos</span>
        </div>
        {expandedSections.has("consolidada") && <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid var(--violet-7)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
            <thead>
              <tr style={{ background: "var(--violet-4)" }}>
                <th style={{ ...B, textAlign: "left", width: 200, background: "var(--violet-4)", color: "var(--violet-12)" }}>LINHA</th>
                {months.map((mo) => <th key={mo.ps} style={{ ...B, background: "var(--violet-4)", color: "var(--violet-12)" }}>{mo.label.toUpperCase()}</th>)}
                <th style={{ ...B, background: "var(--violet-4)", color: "var(--violet-12)" }}>TOTAL / %</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ padding: "6px 10px", fontSize: 12, fontWeight: 700, color: "var(--red-11)", borderBottom: "1px solid var(--gray-3)", textAlign: "left" }}>Custo Total</td>
                {totCosts.map((v, i) => <td key={i} style={{ ...D, color: v > 0 ? "var(--red-11)" : "var(--gray-7)", fontWeight: v > 0 ? 600 : 400 }}>{v > 0 ? fmtCurrency(v) : "—"}</td>)}
                <td style={{ ...D, background: "var(--red-2)", fontWeight: 700, color: "var(--red-11)" }}>{grandCost > 0 ? fmtCurrency(grandCost) : "—"}</td>
              </tr>
              <tr>
                <td style={{ padding: "6px 10px", fontSize: 12, fontWeight: 700, color: "var(--teal-11)", borderBottom: "1px solid var(--gray-3)", textAlign: "left" }}>Receita Total (Net)</td>
                {totRevs.map((v, i) => <td key={i} style={{ ...D, color: v !== 0 ? (v > 0 ? "var(--teal-11)" : "var(--red-11)") : "var(--gray-7)", fontWeight: v !== 0 ? 600 : 400 }}>{v !== 0 ? fmtCurrency(v) : "—"}</td>)}
                <td style={{ ...D, background: "var(--green-2)", fontWeight: 700, color: grandRev !== 0 ? (grandRev > 0 ? "var(--green-11)" : "var(--red-11)") : "var(--gray-7)" }}>{grandRev !== 0 ? fmtCurrency(grandRev) : "—"}</td>
              </tr>
              <tr style={{ background: "var(--violet-1)" }}>
                <td style={{ padding: "6px 10px", fontSize: 12, fontWeight: 700, color: "var(--violet-11)", borderBottom: "2px solid var(--violet-5)", textAlign: "left" }}>% Margem Consolidada</td>
                {totMargins.map((m, i) => <td key={i} style={{ ...D, fontSize: 13, fontWeight: m !== null ? 700 : 400, color: marColor(m), borderBottom: "2px solid var(--violet-5)" }}>{fmtPct(m)}</td>)}
                <td style={{ ...D, fontSize: 13, background: "var(--violet-3)", fontWeight: 700, color: marColor(grandMar), borderBottom: "2px solid var(--violet-5)" }}>{fmtPct(grandMar)}</td>
              </tr>
            </tbody>
          </table>
        </div>}
      </div>

      {/* ── CONTRACT MARGEM — POR PROJETO ── */}
      <div>
        <div onClick={() => toggleSection("porProjeto")} style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase", marginBottom: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
          {expandedSections.has("porProjeto") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          CONTRACT MARGEM — POR PROJETO
          <span style={{ fontSize: 10, fontWeight: 400, color: "var(--gray-7)", textTransform: "none", letterSpacing: 0, marginLeft: 4 }}>Custo, Receita (Gross) e Margem % por mês</span>
        </div>
        {expandedSections.has("porProjeto") && <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid var(--violet-5)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
            <thead>
              <tr style={{ background: "var(--violet-3)" }}>
                <th style={{ ...B, textAlign: "left", width: 200, background: "var(--violet-3)", color: "var(--violet-11)" }}>PROJETO / LINHA</th>
                {months.map((mo) => <th key={mo.ps} style={{ ...B, background: "var(--violet-3)", color: "var(--violet-11)" }}>{mo.label.toUpperCase()}</th>)}
                <th style={{ ...B, background: "var(--violet-3)", color: "var(--violet-11)" }}>TOTAL / %</th>
              </tr>
            </thead>
            <tbody>
              {allCodes.map((code, ci) => {
                const costs = projectMonthCost(code).total;
                const revs = projectMonthRevenue(code).map((m) => m.net);
                const margins = months.map((_, i) => revs[i] !== 0 ? ((revs[i] - costs[i]) / revs[i]) * 100 : null);
                const totalCost = r2(costs.reduce((s, v) => s + v, 0));
                const totalRev = r2(revs.reduce((s, v) => s + v, 0));
                const totalMar = totalRev !== 0 ? ((totalRev - totalCost) / totalRev) * 100 : null;
                const sep = ci > 0 ? { borderTop: "2px solid var(--violet-4)" } : {};
                return (
                  <React.Fragment key={code}>
                    <tr style={{ background: "var(--violet-2)" }}>
                      <td colSpan={months.length + 2} style={{ padding: "5px 10px", fontSize: 11, fontWeight: 700, ...sep }}>
                        <span style={{ background: "var(--amber-3)", border: "1px solid var(--amber-7)", color: "var(--amber-11)", borderRadius: 6, padding: "1px 7px" }}>{code}</span>
                      </td>
                    </tr>
                    <tr>
                      <td style={{ padding: "4px 10px 4px 20px", fontSize: 11, fontWeight: 600, color: "var(--red-11)", borderBottom: "1px solid var(--gray-3)", textAlign: "left" }}>Custo</td>
                      {costs.map((v, i) => <SAPCell key={i} v={v} cellId={`${code}-cost-${i}`} posColor="var(--red-11)" negColor="var(--red-11)" zeroColor="var(--gray-7)" fontSize={11} />)}
                      <SAPCell v={totalCost} cellId={`${code}-cost-tot`} posColor="var(--red-11)" zeroColor="var(--gray-7)" fontSize={11} fontWeight={700} background="var(--red-2)" />
                    </tr>
                    <tr>
                      <td style={{ padding: "4px 10px 4px 20px", fontSize: 11, fontWeight: 600, color: "var(--teal-11)", borderBottom: "1px solid var(--gray-3)", textAlign: "left" }}>Receita (Net)</td>
                      {revs.map((v, i) => <SAPCell key={i} v={v} cellId={`${code}-rev-${i}`} posColor="var(--teal-11)" negColor="var(--red-11)" zeroColor="var(--gray-7)" fontSize={11} />)}
                      <SAPCell v={totalRev} cellId={`${code}-rev-tot`} posColor="var(--teal-11)" negColor="var(--red-11)" zeroColor="var(--gray-7)" fontSize={11} fontWeight={700} background="var(--teal-2)" />
                    </tr>
                    <tr>
                      <td style={{ padding: "4px 10px 4px 20px", fontSize: 11, fontWeight: 600, color: "var(--violet-11)", borderBottom: "2px solid var(--violet-4)", textAlign: "left" }}>% Margem</td>
                      {margins.map((m, i) => <td key={i} style={{ ...D, fontSize: 12, fontWeight: m !== null ? 700 : 400, color: marColor(m), borderBottom: "2px solid var(--violet-4)" }}>{fmtPct(m)}</td>)}
                      <td style={{ ...D, fontSize: 12, background: "var(--violet-2)", fontWeight: 700, color: marColor(totalMar), borderBottom: "2px solid var(--violet-4)" }}>{fmtPct(totalMar)}</td>
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>}
      </div>

      {/* CUSTO TABLE */}
      <div>
        <div onClick={() => toggleSection("custo")} style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase", marginBottom: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
          {expandedSections.has("custo") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          CUSTO
          <span style={{ fontSize: 10, fontWeight: 400, color: "var(--gray-7)", textTransform: "none", letterSpacing: 0, marginLeft: 4 }}>Pessoas (horas × CSR) + Expenses por código de projeto</span>
        </div>
        {expandedSections.has("custo") && <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid var(--gray-4)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
            <thead>
              <tr>
                <th style={{ ...B, textAlign: "left", width: 240 }}>PROJETO / BREAKDOWN</th>
                {months.map((mo, i) => (
                  <th key={mo.ps} style={{ ...B, lineHeight: 1.3 }}>
                    <div>{mo.label.toUpperCase()}</div>
                    <div style={{ fontSize: 10, fontWeight: 600, color: "var(--indigo-11)", marginTop: 1 }}>{grandCostTotals[i] > 0 ? fmtCurrency(grandCostTotals[i]) : "—"}</div>
                  </th>
                ))}
                <th style={{ ...B, color: "var(--indigo-11)" }}>TOTAL</th>
              </tr>
            </thead>
            <tbody>
              {allCodes.map((code) => {
                const isOpen = expanded.has(`cost:${code}`);
                const { peopleCost, expCost, total } = projectMonthCost(code);
                const grandTotal = r2(total.reduce((s, v) => s + v, 0));
                const groups = costByProject[code] || {};
                const expData = expensesData[code];
                return (
                  <React.Fragment key={code}>
                    <tr style={{ background: "var(--gray-2)", cursor: "pointer" }} onClick={() => toggleExpand(`cost:${code}`)}>
                      <td style={{ padding: "7px 10px", textAlign: "left", borderBottom: "1px solid var(--gray-3)", fontWeight: 700, fontSize: 12 }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                          <span style={{ background: "var(--amber-3)", border: "1px solid var(--amber-7)", color: "var(--amber-11)", borderRadius: 6, padding: "1px 7px", fontSize: 11 }}>{code}</span>
                        </span>
                      </td>
                      {total.map((v, i) => <td key={i} style={{ ...D, fontWeight: 700, color: v !== 0 ? (v > 0 ? "var(--indigo-11)" : "var(--red-11)") : "var(--gray-7)" }}>{v !== 0 ? fmtCurrency(v) : "—"}</td>)}
                      <td style={{ ...D, background: "var(--indigo-2)", fontWeight: 700, color: grandTotal !== 0 ? (grandTotal > 0 ? "var(--indigo-11)" : "var(--red-11)") : "var(--gray-7)" }}>{grandTotal !== 0 ? fmtCurrency(grandTotal) : "—"}</td>
                    </tr>
                    {isOpen && (
                      <>
                        {Object.values(groups).map((g, gi) => (
                          <tr key={gi} style={{ background: "var(--gray-1)" }}>
                            <td style={{ padding: "5px 10px 5px 28px", textAlign: "left", borderBottom: "1px solid var(--gray-3)", fontSize: 11 }}>
                              <span style={{ color: CONTRACT_COLORS[g.contract] || "var(--gray-10)", fontWeight: 600 }}>{g.contract}</span>
                              {g.classificacao !== "—" && <span style={{ color: "var(--gray-8)", marginLeft: 4 }}>· {g.classificacao}</span>}
                            </td>
                            {g.monthValues.map((v, i) => <td key={i} style={{ ...D, fontSize: 11, color: v > 0 ? "var(--gray-11)" : "var(--gray-6)" }}>{v > 0 ? fmtCurrency(v) : "—"}</td>)}
                            <td style={{ ...D, fontSize: 11 }}>{fmtCurrency(r2(g.monthValues.reduce((s, v) => s + v, 0)))}</td>
                          </tr>
                        ))}
                        {(() => {
                          const hehnCost = projectHENHCost(code);
                          const hehnTotal = r2(hehnCost.reduce((s, v) => s + v, 0));
                          if (hehnTotal === 0) return null;
                          return (
                            <tr key="hehn" style={{ background: "rgba(251,146,60,0.04)" }}>
                              <td style={{ padding: "5px 10px 5px 28px", textAlign: "left", borderBottom: "1px solid var(--gray-3)", fontSize: 11, color: "#fb923c", fontWeight: 700 }}>⚡ HE / HN · Horas Adicionais</td>
                              {hehnCost.map((v, i) => <td key={i} style={{ ...D, fontSize: 11, color: v > 0 ? "#fb923c" : "var(--gray-6)" }}>{v > 0 ? fmtCurrency(v) : "—"}</td>)}
                              <td style={{ ...D, fontSize: 11, color: "#fb923c", fontWeight: 700 }}>{hehnTotal > 0 ? fmtCurrency(hehnTotal) : "—"}</td>
                            </tr>
                          );
                        })()}
                        {DEFAULT_CATEGORIES.map((cat) => {
                          const catMonths = months.map((mo) => {
                            const mk = mo.ps.slice(0, 7);
                            if (!expData?.categories?.[cat.name]) return 0;
                            return r2(Object.values(expData.categories[cat.name]).reduce((s, f) => s + numVal(f?.values?.[mk]), 0));
                          });
                          const catTotal = r2(catMonths.reduce((s, v) => s + v, 0));
                          // Check if actualLineDetail has sub-breakdown for this category
                          const catDetail = expData?.actualLineDetail?.filter(r => r.category === cat.name) || [];
                          const catDetailNames = [...new Set(catDetail.map(r => r.nomeAmigavel).filter(Boolean))];
                          if (catTotal === 0 && catMonths.every(v => v === 0) && !catDetailNames.length) return null;
                          return (
                            <React.Fragment key={cat.name}>
                              {(catTotal !== 0 || !catMonths.every(v => v === 0)) && (
                                <tr style={{ background: "var(--gray-1)" }}>
                                  <td style={{ padding: "5px 10px 5px 28px", textAlign: "left", borderBottom: "1px solid var(--gray-3)", fontSize: 11, color: "var(--gray-10)" }}>📦 {cat.name}</td>
                                  {catMonths.map((v, i) => <td key={i} style={{ ...D, fontSize: 11, color: v !== 0 ? (v > 0 ? "var(--orange-11)" : "var(--red-11)") : "var(--gray-6)" }}>{v !== 0 ? fmtCurrency(v) : "—"}</td>)}
                                  <td style={{ ...D, fontSize: 11, color: catTotal !== 0 ? (catTotal > 0 ? "var(--orange-11)" : "var(--red-11)") : "var(--gray-6)" }}>{catTotal !== 0 ? fmtCurrency(catTotal) : "—"}</td>
                                </tr>
                              )}
                              {/* nomeAmigavel detail rows — same indent as 📦, right after their category */}
                              {catDetailNames.map(nome => {
                                const nomeRows = catDetail.filter(r => r.nomeAmigavel === nome);
                                const nomeMonths = months.map(mo => {
                                  const mk = mo.ps.slice(0, 7);
                                  return r2(nomeRows.reduce((s, r) => s + (r.values?.[mk] || 0), 0));
                                });
                                const nomeTotal = r2(nomeMonths.reduce((s, v) => s + v, 0));
                                if (nomeTotal === 0 && nomeMonths.every(v => v === 0)) return null;
                                return (
                                  <tr key={'det-'+cat.name+'-'+nome} style={{ background: 'rgba(6,182,212,0.03)' }}>
                                    <td style={{ padding: '5px 10px 5px 28px', textAlign: 'left', borderBottom: '1px solid var(--gray-3)', fontSize: 11, color: 'var(--cyan-11)', fontWeight: 600 }}>
                                      📊 {nome}
                                    </td>
                                    {nomeMonths.map((v, i) => <td key={i} style={{ ...D, fontSize: 11, color: v !== 0 ? (v > 0 ? 'var(--cyan-11)' : 'var(--red-11)') : 'var(--gray-6)' }}>{v !== 0 ? fmtCurrency(v) : '—'}</td>)}
                                    <td style={{ ...D, fontSize: 11, color: nomeTotal !== 0 ? (nomeTotal > 0 ? 'var(--cyan-11)' : 'var(--red-11)') : 'var(--gray-6)' }}>{nomeTotal !== 0 ? fmtCurrency(nomeTotal) : '—'}</td>
                                  </tr>
                                );
                              })}
                            </React.Fragment>
                          );
                        })}
                      </>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>}
      </div>

      {/* ── CUSTO POR TIPO DE CONTRATO ── */}
      {Object.keys(costByClassificacao).length > 0 && (() => {
        const clKeys = Object.keys(costByClassificacao).sort();
        const totalRow = months.map((_, i) => r2(clKeys.reduce((s, cl) => s + (costByClassificacao[cl].monthValues[i] || 0), 0)));
        const grandTotalPeople = r2(totalRow.reduce((s, v) => s + v, 0));
        return (
          <div>
            <div onClick={() => toggleSection("tipoCusto")} style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase", marginBottom: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
              {expandedSections.has("tipoCusto") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              CUSTO DE PESSOAS — POR TIPO DE CONTRATO
              <span style={{ fontSize: 10, fontWeight: 400, color: "var(--gray-7)", textTransform: "none", letterSpacing: 0, marginLeft: 4 }}>Horas × CSR agrupado por classificação</span>
            </div>
            {expandedSections.has("tipoCusto") && <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid var(--gray-4)" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
                <thead>
                  <tr>
                    <th style={{ ...B, textAlign: "left", width: 240 }}>TIPO</th>
                    {months.map((mo, i) => (
                      <th key={mo.ps} style={{ ...B, lineHeight: 1.3 }}>
                        <div>{mo.label.toUpperCase()}</div>
                        <div style={{ fontSize: 10, fontWeight: 600, color: "var(--indigo-11)", marginTop: 1 }}>{totalRow[i] > 0 ? fmtCurrency(totalRow[i]) : "—"}</div>
                      </th>
                    ))}
                    <th style={{ ...B, color: "var(--indigo-11)" }}>TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {clKeys.map((cl, ci) => {
                    const { monthValues } = costByClassificacao[cl];
                    const info = CL_DISPLAY[cl] || CL_DISPLAY["—"];
                    const clTotal = r2(monthValues.reduce((s, v) => s + v, 0));
                    const pct = grandTotalPeople > 0 ? Math.round((clTotal / grandTotalPeople) * 100) : 0;
                    const isOpenCl = expandedCl.has(cl);
                    const memberRows = rows.filter(r => r.classificacao === cl);
                    return (
                      <React.Fragment key={cl}>
                        <tr
                          style={{ background: ci % 2 === 0 ? undefined : "var(--gray-1)", cursor: "pointer" }}
                          onClick={() => setExpandedCl(prev => { const n = new Set(prev); n.has(cl) ? n.delete(cl) : n.add(cl); return n; })}
                        >
                          <td style={{ padding: "7px 10px", textAlign: "left", borderBottom: "1px solid var(--gray-3)" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                              {isOpenCl ? <ChevronDown size={13} style={{ color: info.color, flexShrink: 0 }} /> : <ChevronRight size={13} style={{ color: info.color, flexShrink: 0 }} />}
                              <span style={{ fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: info.bg, border: `1px solid ${info.border}`, color: info.color, whiteSpace: "nowrap" }}>{info.label}</span>
                              <span style={{ fontSize: 10, color: "var(--gray-7)" }}>· {info.sub}</span>
                              <span style={{ fontSize: 10, fontWeight: 700, color: info.color, marginLeft: "auto" }}>{pct}%</span>
                            </div>
                          </td>
                          {monthValues.map((v, i) => (
                            <td key={i} style={{ ...D, color: v !== 0 ? info.color : "var(--gray-7)", fontWeight: v !== 0 ? 600 : 400 }}>{v !== 0 ? fmtCurrency(v) : "—"}</td>
                          ))}
                          <td style={{ ...D, background: "var(--gray-2)", fontWeight: 700, color: info.color }}>{clTotal !== 0 ? fmtCurrency(clTotal) : "—"}</td>
                        </tr>
                        {isOpenCl && memberRows.map((r, mi) => {
                          const memberTotal = r2(r.monthValues.reduce((s, v) => s + v, 0));
                          return (
                            <tr key={r.id} style={{ background: mi % 2 === 0 ? `${info.bg}66` : `${info.bg}33` }}>
                              <td style={{ padding: "5px 10px 5px 32px", textAlign: "left", borderBottom: "1px solid var(--gray-3)", fontSize: 11, color: "var(--gray-12)", fontWeight: 500 }}>
                                {r.user?.displayName || r.user?.name || r.user?.email || r.id}
                                {r.user?.contract && <span style={{ marginLeft: 6, fontSize: 10, color: "var(--gray-7)" }}>{r.user.contract}</span>}
                              </td>
                              {r.monthValues.map((v, i) => (
                                <td key={i} style={{ ...D, fontSize: 11, color: v > 0 ? info.color : "var(--gray-6)" }}>{v > 0 ? fmtCurrency(v) : "—"}</td>
                              ))}
                              <td style={{ ...D, fontSize: 11, fontWeight: 600, color: info.color }}>{memberTotal > 0 ? fmtCurrency(memberTotal) : "—"}</td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                  <tr style={{ background: "var(--indigo-2)", borderTop: "2px solid var(--indigo-5)" }}>
                    <td style={{ padding: "7px 10px", textAlign: "left", fontWeight: 800, fontSize: 12, color: "var(--indigo-11)" }}>TOTAL PESSOAS</td>
                    {totalRow.map((v, i) => (
                      <td key={i} style={{ ...D, fontWeight: 700, color: v > 0 ? "var(--indigo-11)" : "var(--gray-7)" }}>{v > 0 ? fmtCurrency(v) : "—"}</td>
                    ))}
                    <td style={{ ...D, background: "var(--indigo-3)", fontWeight: 800, color: "var(--indigo-11)" }}>{grandTotalPeople > 0 ? fmtCurrency(grandTotalPeople) : "—"}</td>
                  </tr>
            </tbody>
          </table>
            </div>}
          </div>
        );
      })()}

      {/* RECEITA TABLE */}
      <div>
        <div onClick={() => toggleSection("receita")} style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "var(--gray-9)", textTransform: "uppercase", marginBottom: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
          {expandedSections.has("receita") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          RECEITA
          <span style={{ fontSize: 10, fontWeight: 400, color: "var(--gray-7)", textTransform: "none", letterSpacing: 0, marginLeft: 4 }}>Receita Net por código de projeto</span>
        </div>
        {expandedSections.has("receita") && <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid var(--green-5)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
            <thead>
              <tr>
                <th style={{ ...B, textAlign: "left", width: 240, background: "var(--green-3)", color: "var(--green-11)" }}>PROJETO</th>
                {months.map((mo, i) => (
                  <th key={mo.ps} style={{ ...B, background: "var(--green-3)", color: "var(--teal-11)", lineHeight: 1.3 }}>
                    <div>{mo.label.toUpperCase()}</div>
                    <div style={{ fontSize: 9, fontWeight: 600, marginTop: 1 }}>{grandRevTotals[i].net !== 0 ? fmtCurrency(grandRevTotals[i].net) : "—"}</div>
                  </th>
                ))}
                <th style={{ ...B, background: "var(--green-3)", color: "var(--teal-11)" }}>TOTAL NET</th>
              </tr>
            </thead>
            <tbody>
              {allCodes.map((code, ci) => {
                const revMonths = projectMonthRevenue(code);
                const totalNet = r2(revMonths.reduce((s, m) => s + m.net, 0));
                return (
                  <tr key={code} style={{ background: ci % 2 === 0 ? undefined : "var(--gray-1)" }}>
                    <td style={{ padding: "6px 10px", textAlign: "left", borderBottom: "1px solid var(--gray-3)", fontSize: 11, fontWeight: 700 }}>
                      <span style={{ background: "var(--amber-3)", border: "1px solid var(--amber-7)", color: "var(--amber-11)", borderRadius: 6, padding: "1px 7px" }}>{code}</span>
                    </td>
                    {revMonths.map((m, mi) => (
                      <td key={mi} style={{ ...D, fontSize: 11, color: m.net !== 0 ? (m.net > 0 ? "var(--teal-11)" : "var(--red-11)") : "var(--gray-6)", fontWeight: m.net !== 0 ? 600 : 400 }}>{m.net !== 0 ? fmtCurrency(m.net) : "—"}</td>
                    ))}
                    <td style={{ ...D, fontSize: 11, background: "var(--teal-2)", fontWeight: 700, color: totalNet > 0 ? "var(--teal-11)" : "var(--gray-7)" }}>{totalNet > 0 ? fmtCurrency(totalNet) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>}
      </div>
    </div>
  );
}
