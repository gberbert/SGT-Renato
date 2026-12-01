with open("src/components/FinanceiroHorasEvolutivos.jsx", "r") as f:
    src = f.read()

# 1. Build demHrsOverridesMap from termos (after the termos useState)
old1 = "  const resolutionOptions = useMemo(() => {"
new1 = (
    "  // Build a map of ticketId -> override hours from all termos that have demHrsOverrides\n"
    "  const demHrsOverridesMap = useMemo(() => {\n"
    "    const map = {};\n"
    "    termos.forEach(trm => {\n"
    "      if (trm.demHrsOverrides && typeof trm.demHrsOverrides === 'object') {\n"
    "        Object.entries(trm.demHrsOverrides).forEach(([ticketId, hrs]) => {\n"
    "          if (map[ticketId] == null) map[ticketId] = Number(hrs);\n"
    "        });\n"
    "      }\n"
    "    });\n"
    "    return map;\n"
    "  }, [termos]);\n\n"
    "  const resolutionOptions = useMemo(() => {"
)
assert old1 in src, "PATCH 1 FAILED - resolutionOptions not found"
src = src.replace(old1, new1, 1)

# 2. Mark estimativaTotal cell with override indicator (DEMANDA tab)
old2 = (
    "                      case \"estimativaTotal\": return (\n"
    "                        <td key={id} style={{ ...D, textAlign: \"right\" }}>\n"
    "                          <span style={{ fontSize: 12, fontWeight: 600, color: \"var(--gray-11)\", fontVariantNumeric: \"tabular-nums\" }}>\n"
    "                            {t.estimativaTotal != null ? t.estimativaTotal : (t.estimativaMacroJira != null ? t.estimativaMacroJira : \"—\")}\n"
    "                          </span>\n"
    "                        </td>\n"
    "                      );"
)
new2 = (
    "                      case \"estimativaTotal\": {\n"
    "                        const hasHrsOverride = demHrsOverridesMap[t.id] != null;\n"
    "                        return (\n"
    "                          <td key={id} style={{ ...D, textAlign: \"right\", background: hasHrsOverride ? \"rgba(245,158,11,0.08)\" : undefined, position: \"relative\" }}>\n"
    "                            {hasHrsOverride && (\n"
    "                              <span title=\"Horas ajustadas manualmente no termo\" style={{ position: \"absolute\", top: 2, right: 3, fontSize: 8, fontWeight: 900, color: \"#f59e0b\", lineHeight: 1 }}>✎</span>\n"
    "                            )}\n"
    "                            <span style={{ fontSize: 12, fontWeight: 600, color: hasHrsOverride ? \"#f59e0b\" : \"var(--gray-11)\", fontVariantNumeric: \"tabular-nums\" }}>\n"
    "                              {hasHrsOverride ? demHrsOverridesMap[t.id] : (t.estimativaTotal != null ? t.estimativaTotal : (t.estimativaMacroJira != null ? t.estimativaMacroJira : \"—\"))}\n"
    "                            </span>\n"
    "                          </td>\n"
    "                        );\n"
    "                      }"
)
assert old2 in src, "PATCH 2 FAILED - estimativaTotal case not found"
src = src.replace(old2, new2, 1)

# 3. Mark plHrsFast cell with override indicator (DEMANDA FAST tab)
old3 = (
    "                      case \"plHrsFast\": return (\n"
    "                        <td key={id} style={{ ...D, textAlign: \"right\" }}>\n"
    "                          <span style={{ fontSize: 12, fontWeight: 600, color: isFast ? \"#fbbf24\" : \"var(--gray-9)\", fontVariantNumeric: \"tabular-nums\" }}>\n"
    "                            {t.planejamentoHorasDemandaFast != null ? t.planejamentoHorasDemandaFast : \"—\"}\n"
    "                          </span>\n"
    "                        </td>\n"
    "                      );"
)
new3 = (
    "                      case \"plHrsFast\": {\n"
    "                        const hasHrsOverrideFast = demHrsOverridesMap[t.id] != null;\n"
    "                        return (\n"
    "                          <td key={id} style={{ ...D, textAlign: \"right\", background: hasHrsOverrideFast ? \"rgba(245,158,11,0.08)\" : undefined, position: \"relative\" }}>\n"
    "                            {hasHrsOverrideFast && (\n"
    "                              <span title=\"Horas ajustadas manualmente no termo\" style={{ position: \"absolute\", top: 2, right: 3, fontSize: 8, fontWeight: 900, color: \"#f59e0b\", lineHeight: 1 }}>✎</span>\n"
    "                            )}\n"
    "                            <span style={{ fontSize: 12, fontWeight: 600, color: hasHrsOverrideFast ? \"#f59e0b\" : (isFast ? \"#fbbf24\" : \"var(--gray-9)\"), fontVariantNumeric: \"tabular-nums\" }}>\n"
    "                              {hasHrsOverrideFast ? demHrsOverridesMap[t.id] : (t.planejamentoHorasDemandaFast != null ? t.planejamentoHorasDemandaFast : \"—\")}\n"
    "                            </span>\n"
    "                          </td>\n"
    "                        );\n"
    "                      }"
)
assert old3 in src, "PATCH 3 FAILED - plHrsFast case not found"
src = src.replace(old3, new3, 1)

with open("src/components/FinanceiroHorasEvolutivos.jsx", "w") as f:
    f.write(src)

print("All FinanceiroHorasEvolutivos patches applied successfully!")
