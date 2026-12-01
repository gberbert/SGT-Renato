import sys

with open("src/components/FinanceiroTermos.jsx", "r") as f:
    src = f.read()

# 1. Add demHrsOverrides state after rcOverrides state
old1 = "  // RC overrides per alocacao (key = alocacao.id)\n  const [rcOverrides, setRcOverrides] = useState(termo.rcOverrides || {});"
new1 = (
    "  // RC overrides per alocacao (key = alocacao.id)\n"
    "  const [rcOverrides, setRcOverrides] = useState(termo.rcOverrides || {});\n"
    "  // Hours overrides per ticket (key = ticket.id) for DEMANDA and DEMANDA FAST blocks\n"
    "  const [demHrsOverrides, setDemHrsOverrides] = useState(termo.demHrsOverrides || {});"
)
assert old1 in src, "PATCH 1 FAILED - string not found"
src = src.replace(old1, new1, 1)

# 2. Add getEffectiveFullH / getEffectiveTicketH after getTicketH closing brace
marker2 = "    return fullH;\n  };\n\n  // RC overrides per alocacao"
replacement2 = (
    "    return fullH;\n  };\n\n"
    "  // Override-aware versions used for DEM and FAST blocks\n"
    "  const getEffectiveFullH = t => {\n"
    "    if (demHrsOverrides[t.id] != null) return Number(demHrsOverrides[t.id]);\n"
    "    return getTicketFullH(t);\n"
    "  };\n\n"
    "  const getEffectiveTicketH = t => {\n"
    "    const fullH = getEffectiveFullH(t);\n"
    '    if (String(t.escopo || "").toUpperCase().trim() === "DEMANDA") {\n'
    "      const slotIdx = t._slotIdx ?? -1;\n"
    "      if (slotIdx >= 0 && slotIdx < MILESTONE_FACTORS.length) {\n"
    "        return Math.round(fullH * MILESTONE_FACTORS[slotIdx] * 10) / 10;\n"
    "      }\n"
    "    }\n"
    "    return fullH;\n"
    "  };\n\n"
    "  // RC overrides per alocacao"
)
assert marker2 in src, "PATCH 2 FAILED - marker not found"
src = src.replace(marker2, replacement2, 1)

# 3. Update totals to use effective functions
old3 = (
    "  const demHrsTotal = r1t(ticketsDemanda.reduce((s, t) => s + getTicketH(t), 0));\n"
    "  const demTotal   = ticketsDemanda.reduce((s, t) => s + getTicketH(t) * valorBase, 0);\n"
    "  const fastHrsTotal = r1t(ticketsFast.reduce((s, t) => s + getTicketH(t), 0));\n"
    "  const fastTotal  = ticketsFast.reduce((s, t) => s + getTicketH(t) * valorBase, 0);"
)
new3 = (
    "  const demHrsTotal = r1t(ticketsDemanda.reduce((s, t) => s + getEffectiveTicketH(t), 0));\n"
    "  const demTotal   = ticketsDemanda.reduce((s, t) => s + getEffectiveTicketH(t) * valorBase, 0);\n"
    "  const fastHrsTotal = r1t(ticketsFast.reduce((s, t) => s + getEffectiveTicketH(t), 0));\n"
    "  const fastTotal  = ticketsFast.reduce((s, t) => s + getEffectiveTicketH(t) * valorBase, 0);"
)
assert old3 in src, "PATCH 3 FAILED - string not found"
src = src.replace(old3, new3, 1)

# 4. Add demHrsOverrides to handleSave
old4 = (
    "        rcOverrides: Object.keys(rcOverrides).length > 0 ? rcOverrides : null,\n"
    "        itensAdicionais:"
)
new4 = (
    "        rcOverrides: Object.keys(rcOverrides).length > 0 ? rcOverrides : null,\n"
    "        demHrsOverrides: Object.keys(demHrsOverrides).length > 0 ? demHrsOverrides : null,\n"
    "        itensAdicionais:"
)
assert old4 in src, "PATCH 4 FAILED - string not found"
src = src.replace(old4, new4, 1)

# 5. Replace blocks 3-5 rendering: change .map((...)=>(  to .map(({...}) => { const isEditable...
# Change the opening of the map callback from arrow returning JSX to block body
old5a = "].map(({ key, label, tickets, total, hrsTotal, color }) => ("
new5a = "].map(({ key, label, tickets, total, hrsTotal, color }) => {\n              const isEditable = key === \"dem\" || key === \"fast\";\n              return ("
assert old5a in src, "PATCH 5a FAILED - string not found"
src = src.replace(old5a, new5a, 1)

# Change the closing of the map: )))} to );\n})}
old5b = (
    "                </div>}\n"
    "              </div>\n"
    "            ))}"
)
new5b = (
    "                </div>}\n"
    "              </div>\n"
    "            );\n"
    "            })}"
)
assert old5b in src, "PATCH 5b FAILED - string not found"
src = src.replace(old5b, new5b, 1)

# 6. Replace EST. TOTAL cell: use effective values and editable input
old6 = (
    "                      {tickets.map(t => {\n"
    "                        const fatH = getTicketH(t);\n"
    "                        const fullH = getTicketFullH(t);\n"
    "                        const isDem = String(t.escopo || \"\").toUpperCase().trim() === \"DEMANDA\";\n"
    "                        const slotIdx = isDem ? (t._slotIdx ?? -1) : -1;\n"
    "                        const milePct = slotIdx >= 0 ? (MILESTONE_FACTORS[slotIdx] * 100).toFixed(0) + \"%\" : null;\n"
    "                        const mileColors = [\"#fb923c\", \"#38bdf8\", \"#4ade80\"];\n"
    "                        const mileCol = slotIdx >= 0 ? mileColors[slotIdx] : \"#a78bfa\";\n"
    "                        const squad = t.squadPrincipal || t.squad || \"—\";"
)
new6 = (
    "                      {tickets.map(t => {\n"
    "                        const originalFullH = getTicketFullH(t);\n"
    "                        const fullH = isEditable ? getEffectiveFullH(t) : originalFullH;\n"
    "                        const fatH = isEditable ? getEffectiveTicketH(t) : getTicketH(t);\n"
    "                        const isHrsOverridden = isEditable && demHrsOverrides[t.id] != null && Number(demHrsOverrides[t.id]) !== originalFullH;\n"
    "                        const isDem = String(t.escopo || \"\").toUpperCase().trim() === \"DEMANDA\";\n"
    "                        const slotIdx = isDem ? (t._slotIdx ?? -1) : -1;\n"
    "                        const milePct = slotIdx >= 0 ? (MILESTONE_FACTORS[slotIdx] * 100).toFixed(0) + \"%\" : null;\n"
    "                        const mileColors = [\"#fb923c\", \"#38bdf8\", \"#4ade80\"];\n"
    "                        const mileCol = slotIdx >= 0 ? mileColors[slotIdx] : \"#a78bfa\";\n"
    "                        const squad = t.squadPrincipal || t.squad || \"—\";"
)
assert old6 in src, "PATCH 6 FAILED - string not found"
src = src.replace(old6, new6, 1)

# 7. Replace EST. TOTAL display cell with editable input
old7 = '                            <td style={{ ...TDR, color: "var(--gray-10)" }}>{fullH}h</td>'
new7 = (
    "                            <td style={{ ...TDR, color: isHrsOverridden ? \"#f59e0b\" : \"var(--gray-10)\", background: isHrsOverridden ? \"rgba(245,158,11,0.08)\" : undefined, position: \"relative\" }}>\n"
    "                              {editing && isEditable ? (\n"
    "                                <div style={{ display: \"flex\", alignItems: \"center\", gap: 3, justifyContent: \"flex-end\" }}>\n"
    "                                  <input type=\"number\" min={0} step={0.5}\n"
    "                                    value={demHrsOverrides[t.id] ?? originalFullH}\n"
    "                                    onChange={e => setDemHrsOverrides(p => ({ ...p, [t.id]: e.target.value !== \"\" ? Number(e.target.value) : null }))}\n"
    "                                    style={{ width: 68, padding: \"2px 5px\", textAlign: \"right\", fontSize: 12, fontWeight: 700, borderRadius: 5, border: isHrsOverridden ? \"1px solid rgba(245,158,11,0.7)\" : \"1px solid var(--gray-6)\", background: isHrsOverridden ? \"rgba(245,158,11,0.08)\" : \"var(--gray-1)\", color: isHrsOverridden ? \"#f59e0b\" : \"var(--gray-12)\", outline: \"none\" }}\n"
    "                                  />\n"
    "                                  {isHrsOverridden && (\n"
    "                                    <button type=\"button\" title={`Resetar para ${originalFullH}h`}\n"
    "                                      onClick={() => setDemHrsOverrides(p => { const n = { ...p }; delete n[t.id]; return n; })}\n"
    "                                      style={{ padding: \"1px 4px\", borderRadius: 4, border: \"1px solid rgba(245,158,11,0.5)\", background: \"rgba(245,158,11,0.1)\", color: \"#f59e0b\", fontSize: 9, cursor: \"pointer\", whiteSpace: \"nowrap\", flexShrink: 0 }}>↺</button>\n"
    "                                  )}\n"
    "                                </div>\n"
    "                              ) : (\n"
    "                                <span style={{ color: isHrsOverridden ? \"#f59e0b\" : undefined }}>\n"
    "                                  {fullH}h\n"
    "                                  {isHrsOverridden && <span style={{ marginLeft: 3, fontSize: 9, fontWeight: 900, color: \"#f59e0b\" }}>✎</span>}\n"
    "                                </span>\n"
    "                              )}\n"
    "                            </td>"
)
assert old7 in src, "PATCH 7 FAILED - string not found"
src = src.replace(old7, new7, 1)

with open("src/components/FinanceiroTermos.jsx", "w") as f:
    f.write(src)

print("All patches applied successfully!")
