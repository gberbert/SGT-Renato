import re

with open("src/components/FinanceiroTermos.jsx", "r") as f:
    src = f.read()

# 1. Fix getEffectiveFullH and getEffectiveTicketH - override is now on FAT(H) directly
old1 = """  // Override-aware versions used for DEM and FAST blocks
  const getEffectiveFullH = t => {
    if (demHrsOverrides[t.id] != null) return Number(demHrsOverrides[t.id]);
    return getTicketFullH(t);
  };

  const getEffectiveTicketH = t => {
    const fullH = getEffectiveFullH(t);
    if (String(t.escopo || "").toUpperCase().trim() === "DEMANDA") {
      const slotIdx = t._slotIdx ?? -1;
      if (slotIdx >= 0 && slotIdx < MILESTONE_FACTORS.length) {
        return Math.round(fullH * MILESTONE_FACTORS[slotIdx] * 10) / 10;
      }
    }
    return fullH;
  };"""
new1 = """  // Override-aware versions used for DEM and FAST blocks
  // demHrsOverrides stores a direct FAT (H) override per ticket
  const getEffectiveFullH = t => getTicketFullH(t); // EST.TOTAL unchanged

  const getEffectiveTicketH = t => {
    // If FAT(H) was manually set on this termo, use it directly
    if (demHrsOverrides[t.id] != null) return Number(demHrsOverrides[t.id]);
    return getTicketH(t);
  };"""
assert old1 in src, "PATCH 1 FAILED"
src = src.replace(old1, new1, 1)

# 2. Fix row variable derivation
old2 = """                        const originalFullH = getTicketFullH(t);
                        const fullH = isEditable ? getEffectiveFullH(t) : originalFullH;
                        const fatH = isEditable ? getEffectiveTicketH(t) : getTicketH(t);
                        const isHrsOverridden = isEditable && demHrsOverrides[t.id] != null && Number(demHrsOverrides[t.id]) !== originalFullH;"""
new2 = """                        const originalFullH = getTicketFullH(t);
                        const fullH = originalFullH; // EST.TOTAL always shows original
                        const originalFatH = getTicketH(t);
                        const fatH = isEditable ? getEffectiveTicketH(t) : originalFatH;
                        const isHrsOverridden = isEditable && demHrsOverrides[t.id] != null;"""
assert old2 in src, "PATCH 2 FAILED"
src = src.replace(old2, new2, 1)

# 3. Revert EST.TOTAL cell to plain display
old3 = '                            <td style={{ ...TDR, color: isHrsOverridden ? "#f59e0b" : "var(--gray-10)", background: isHrsOverridden ? "rgba(245,158,11,0.08)" : undefined, position: "relative" }}>\n                              {editing && isEditable ? (\n                                <div style={{ display: "flex", alignItems: "center", gap: 3, justifyContent: "flex-end" }}>\n                                  <input type="number" min={0} step={0.5}\n                                    value={demHrsOverrides[t.id] ?? originalFullH}\n                                    onChange={e => setDemHrsOverrides(p => ({ ...p, [t.id]: e.target.value !== "" ? Number(e.target.value) : null }))}\n                                    style={{ width: 68, padding: "2px 5px", textAlign: "right", fontSize: 12, fontWeight: 700, borderRadius: 5, border: isHrsOverridden ? "1px solid rgba(245,158,11,0.7)" : "1px solid var(--gray-6)", background: isHrsOverridden ? "rgba(245,158,11,0.08)" : "var(--gray-1)", color: isHrsOverridden ? "#f59e0b" : "var(--gray-12)", outline: "none" }}\n                                  />\n                                  {isHrsOverridden && (\n                                    <button type="button" title={`Resetar para ${originalFullH}h`}\n                                      onClick={() => setDemHrsOverrides(p => { const n = { ...p }; delete n[t.id]; return n; })}\n                                      style={{ padding: "1px 4px", borderRadius: 4, border: "1px solid rgba(245,158,11,0.5)", background: "rgba(245,158,11,0.1)", color: "#f59e0b", fontSize: 9, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}>↺</button>\n                                  )}\n                                </div>\n                              ) : (\n                                <span style={{ color: isHrsOverridden ? "#f59e0b" : undefined }}>\n                                  {fullH}h\n                                  {isHrsOverridden && <span style={{ marginLeft: 3, fontSize: 9, fontWeight: 900, color: "#f59e0b" }}>✎</span>}\n                                </span>\n                              )}\n                            </td>'
new3 = '                            <td style={{ ...TDR, color: "var(--gray-10)" }}>{fullH}h</td>'
if old3 not in src:
    # Try finding it differently
    print("PATCH 3 exact match failed, searching...")
    idx = src.find('value={demHrsOverrides[t.id] ?? originalFullH}')
    if idx == -1:
        print("PATCH 3 FAILED - originalFullH input not found")
        exit(1)
    # Find enclosing td
    td_start = src.rfind('<td style={{ ...TDR,', 0, idx)
    td_end = src.find('</td>', idx) + 5
    old3 = src[td_start:td_end]
src = src.replace(old3, new3, 1)

# 4. Add editable input to FAT (H) cell
old4 = '                            <td style={{ ...TDR, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{fatH}h</td>'
new4 = '''                            <td style={{ ...TDR, fontWeight: 700, fontVariantNumeric: "tabular-nums", color: isHrsOverridden ? "#f59e0b" : undefined, background: isHrsOverridden ? "rgba(245,158,11,0.08)" : undefined, position: "relative" }}>
                              {editing && isEditable ? (
                                <div style={{ display: "flex", alignItems: "center", gap: 3, justifyContent: "flex-end" }}>
                                  <input type="number" min={0} step={0.5}
                                    value={demHrsOverrides[t.id] ?? originalFatH}
                                    onChange={e => setDemHrsOverrides(p => ({ ...p, [t.id]: e.target.value !== "" ? Number(e.target.value) : null }))}
                                    style={{ width: 68, padding: "2px 5px", textAlign: "right", fontSize: 12, fontWeight: 700, borderRadius: 5, border: isHrsOverridden ? "1px solid rgba(245,158,11,0.7)" : "1px solid var(--gray-6)", background: isHrsOverridden ? "rgba(245,158,11,0.08)" : "var(--gray-1)", color: isHrsOverridden ? "#f59e0b" : "var(--gray-12)", outline: "none" }}
                                  />
                                  {isHrsOverridden && (
                                    <button type="button" title={`Resetar para ${originalFatH}h`}
                                      onClick={() => setDemHrsOverrides(p => { const n = { ...p }; delete n[t.id]; return n; })}
                                      style={{ padding: "1px 4px", borderRadius: 4, border: "1px solid rgba(245,158,11,0.5)", background: "rgba(245,158,11,0.1)", color: "#f59e0b", fontSize: 9, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}>↺</button>
                                  )}
                                </div>
                              ) : (
                                <span>
                                  {fatH}h
                                  {isHrsOverridden && <span style={{ marginLeft: 3, fontSize: 9, fontWeight: 900, color: "#f59e0b" }}>✎</span>}
                                </span>
                              )}
                            </td>'''
assert old4 in src, "PATCH 4 FAILED"
src = src.replace(old4, new4, 1)

with open("src/components/FinanceiroTermos.jsx", "w") as f:
    f.write(src)

print("All FAT(H) patches applied successfully!")
