with open("src/components/FinanceiroHorasEvolutivos.jsx", "r") as f:
    src = f.read()

# 1. Revert estimativaTotal case to original (no override indicator)
old1 = """                      case "estimativaTotal": {
                        const hasHrsOverride = demHrsOverridesMap[t.id] != null;
                        return (
                          <td key={id} style={{ ...D, textAlign: "right", background: hasHrsOverride ? "rgba(245,158,11,0.08)" : undefined, position: "relative" }}>
                            {hasHrsOverride && (
                              <span title="Horas ajustadas manualmente no termo" style={{ position: "absolute", top: 2, right: 3, fontSize: 8, fontWeight: 900, color: "#f59e0b", lineHeight: 1 }}>✎</span>
                            )}
                            <span style={{ fontSize: 12, fontWeight: 600, color: hasHrsOverride ? "#f59e0b" : "var(--gray-11)", fontVariantNumeric: "tabular-nums" }}>
                              {hasHrsOverride ? demHrsOverridesMap[t.id] : (t.estimativaTotal != null ? t.estimativaTotal : (t.estimativaMacroJira != null ? t.estimativaMacroJira : "—"))}
                            </span>
                          </td>
                        );
                      }"""
new1 = """                      case "estimativaTotal": return (
                        <td key={id} style={{ ...D, textAlign: "right" }}>
                          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--gray-11)", fontVariantNumeric: "tabular-nums" }}>
                            {t.estimativaTotal != null ? t.estimativaTotal : (t.estimativaMacroJira != null ? t.estimativaMacroJira : "—")}
                          </span>
                        </td>
                      );"""
assert old1 in src, "PATCH 1 FAILED - estimativaTotal case not found"
src = src.replace(old1, new1, 1)

# 2. Add override indicator to fatFaturadas case (FAT H column)
old2 = """                      case "fatFaturadas": {
                        const fat = getFaturadas(t);
                        const isAny = STATUS_30PCT.has(t.status) || STATUS_60PCT.has(t.status) || STATUS_10PCT.has(t.status);
                        return (
                          <td key={id} style={{ ...D, textAlign: "right", background: isAny ? "rgba(167,139,250,0.08)" : undefined }}>
                            {fat != null && fat > 0
                              ? <span style={{ fontSize: 12, fontWeight: 700, color: "#a78bfa", fontVariantNumeric: "tabular-nums" }}>{fat}</span>
                              : fat === 0 && getEstTotal(t) != null
                                ? <span style={{ fontSize: 11, color: "var(--gray-6)" }}>0</span>
                                : <span style={{ color: "var(--gray-6)", fontSize: 11 }}>—</span>}
                          </td>
                        );
                      }"""
new2 = """                      case "fatFaturadas": {
                        const fat = getFaturadas(t);
                        const isAny = STATUS_30PCT.has(t.status) || STATUS_60PCT.has(t.status) || STATUS_10PCT.has(t.status);
                        const hasHrsOverride = demHrsOverridesMap[t.id] != null;
                        const fatDisplay = hasHrsOverride ? demHrsOverridesMap[t.id] : fat;
                        return (
                          <td key={id} style={{ ...D, textAlign: "right", background: hasHrsOverride ? "rgba(245,158,11,0.08)" : (isAny ? "rgba(167,139,250,0.08)" : undefined), position: "relative" }}>
                            {hasHrsOverride && (
                              <span title="Horas ajustadas manualmente no termo" style={{ position: "absolute", top: 2, right: 3, fontSize: 8, fontWeight: 900, color: "#f59e0b", lineHeight: 1 }}>✎</span>
                            )}
                            {fatDisplay != null && fatDisplay > 0
                              ? <span style={{ fontSize: 12, fontWeight: 700, color: hasHrsOverride ? "#f59e0b" : "#a78bfa", fontVariantNumeric: "tabular-nums" }}>{fatDisplay}</span>
                              : fatDisplay === 0 && getEstTotal(t) != null
                                ? <span style={{ fontSize: 11, color: "var(--gray-6)" }}>0</span>
                                : <span style={{ color: "var(--gray-6)", fontSize: 11 }}>—</span>}
                          </td>
                        );
                      }"""
assert old2 in src, "PATCH 2 FAILED - fatFaturadas case not found"
src = src.replace(old2, new2, 1)

with open("src/components/FinanceiroHorasEvolutivos.jsx", "w") as f:
    f.write(src)

print("FinanceiroHorasEvolutivos FAT(H) patches applied successfully!")
