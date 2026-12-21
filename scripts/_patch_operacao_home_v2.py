#!/usr/bin/env python3
"""Patch OperacaoHome.jsx with all required changes."""

with open('src/components/operacao/OperacaoHome.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

changes = 0

# 1. Default geralFilaFilter: NTT Data + CPFL
old = "  // GERAL tab fila filter\n  const [geralFilaFilter, setGeralFilaFilter] = useState(() => new Set());"
new = "  // GERAL tab fila filter\n  const [geralFilaFilter, setGeralFilaFilter] = useState(() => new Set(['NTT Data', 'CPFL']));"
if old in content:
    content = content.replace(old, new, 1); changes += 1; print("OK 1")
else:
    print("MISS 1")

# 2. hashColor sem squad grey
old = "                                    const hashColor = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0xffff; return COLORS[h % COLORS.length]; };"
new = "                                    const hashColor = (s) => { if (s === '(sem squad)') return 'rgba(140,140,140,0.4)'; let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0xffff; return COLORS[h % COLORS.length]; };"
if old in content:
    content = content.replace(old, new, 1); changes += 1; print("OK 2")
else:
    print("MISS 2")

# 3. Build grupoSolucionadorGroups
old = "                                    // Squad options (from squads list already loaded at component level)"
new = (
    "                                    // Build grouped structure by contratoNome\n"
    "                                    const _grupoSolMap = {};\n"
    "                                    for (const item of allGrupoSolucionador) {\n"
    "                                      const key = item.contratoNome || 'Sem Contrato';\n"
    "                                      if (!_grupoSolMap[key]) _grupoSolMap[key] = [];\n"
    "                                      _grupoSolMap[key].push(item);\n"
    "                                    }\n"
    "                                    const grupoSolucionadorGroups = Object.entries(_grupoSolMap)\n"
    "                                      .sort(([a], [b]) => { if (a === 'Sem Contrato') return 1; if (b === 'Sem Contrato') return -1; return a.localeCompare(b, 'pt-BR'); })\n"
    "                                      .map(([lbl, items]) => ({ label: lbl, items }));\n"
    "                                    // Squad options (from squads list already loaded at component level)"
)
if old in content:
    content = content.replace(old, new, 1); changes += 1; print("OK 3")
else:
    print("MISS 3")

# 4. hasAnyFilter with filaIsDefault
old = (
    "                                    const hasAnyFilter = geralStatusFilter.size > 0 || geralIssueTypeFilter.size > 0 ||\n"
    "                                      geralEscopoFilter.size < 5 || geralFilaFilter.size > 0 || geralGrupoSuporteFilter.size > 0 || geralGrupoSolucionadorFilter.size > 0 || geralSquadFilter.size > 0 || !isDefault2;"
)
new = (
    "                                    const filaIsDefault = geralFilaFilter.size === 2 && geralFilaFilter.has('NTT Data') && geralFilaFilter.has('CPFL');\n"
    "                                    const hasAnyFilter = geralStatusFilter.size > 0 || geralIssueTypeFilter.size > 0 ||\n"
    "                                      geralEscopoFilter.size < 5 || !filaIsDefault || geralGrupoSuporteFilter.size > 0 || geralGrupoSolucionadorFilter.size > 0 || geralSquadFilter.size > 0 || !isDefault2;"
)
if old in content:
    content = content.replace(old, new, 1); changes += 1; print("OK 4")
else:
    print("MISS 4")

# 5. Clear button reset fila to defaults
old = "setGeralFilaFilter(new Set()); setGeralGrupoSuporteFilter(new Set()); setGeralGrupoSolucionadorFilter(new Set()); setGeralSquadFilter(new Set()); setGeralDateFrom('2024-01-01'); setGeralDateTo(new Date().toISOString().slice(0, 10)); setGeralActiveEscopo(new Set()); }}"
new = "setGeralFilaFilter(new Set(['NTT Data', 'CPFL'])); setGeralGrupoSuporteFilter(new Set()); setGeralGrupoSolucionadorFilter(new Set()); setGeralSquadFilter(new Set()); setGeralDateFrom('2024-01-01'); setGeralDateTo(new Date().toISOString().slice(0, 10)); setGeralActiveEscopo(new Set()); }}"
if old in content:
    content = content.replace(old, new, 1); changes += 1; print("OK 5")
else:
    print("MISS 5")

# 6. Grupo Solucionador combobox: use groups prop
# Find and replace the allGrupoSolucionador combobox block
import re
pattern = (
    r'\{allGrupoSolucionador\.length > 0 && \(\s*'
    r'<Box style=\{\{ position: .relative., flexShrink: 0 \}\}>\s*'
    r'<OperacaoMultiCombobox\s*'
    r'label="Grupo Solucionador"\s*'
    r'placeholder=\{[^}]+\}\s*'
    r'options=\{allGrupoSolucionador\}\s*'
    r'selected=\{geralGrupoSolucionadorFilter\}\s*'
    r'onChange=\{setGeralGrupoSolucionadorFilter\}\s*'
    r'formatOption=\{[^}]+\}\s*'
    r'formatMeta=\{[^}]+\}\s*'
    r'/>\s*</Box>\s*\)\}'
)
replacement = (
    '{grupoSolucionadorGroups.length > 0 && (\n'
    '                                            <Box style={{ position: \'relative\', flexShrink: 0 }}>\n'
    '                                              <OperacaoMultiCombobox\n'
    '                                                label="Grupo Solucionador"\n'
    '                                                placeholder={geralGrupoSolucionadorFilter.size === 0 ? \'Todos\' : `${geralGrupoSolucionadorFilter.size} sel.`}\n'
    '                                                groups={grupoSolucionadorGroups}\n'
    '                                                selected={geralGrupoSolucionadorFilter}\n'
    '                                                onChange={setGeralGrupoSolucionadorFilter}\n'
    '                                                formatOption={(item) => item.nome}\n'
    '                                              />\n'
    '                                            </Box>\n'
    '                                          )}'
)
new_content, n = re.subn(pattern, replacement, content, count=1, flags=re.DOTALL)
if n > 0:
    content = new_content; changes += 1; print("OK 6")
else:
    print("MISS 6 - trying literal")
    old6 = (
        "{allGrupoSolucionador.length > 0 && (\n"
        "                                            <Box style={{ position: 'relative', flexShrink: 0 }}>\n"
        "                                              <OperacaoMultiCombobox\n"
        "                                                label=\"Grupo Solucionador\"\n"
        "                                                placeholder={geralGrupoSolucionadorFilter.size === 0 ? 'Todos' : `${geralGrupoSolucionadorFilter.size} sel.`}\n"
        "                                                options={allGrupoSolucionador}\n"
        "                                                selected={geralGrupoSolucionadorFilter}\n"
        "                                                onChange={setGeralGrupoSolucionadorFilter}\n"
        "                                                formatOption={(item) => item.nome}\n"
        "                                                formatMeta={(item) => item.contratoNome ? `\U0001F4CB ${item.contratoNome}` : ''}\n"
        "                                              />\n"
        "                                            </Box>\n"
        "                                          )}"
    )
    new6 = (
        "{grupoSolucionadorGroups.length > 0 && (\n"
        "                                            <Box style={{ position: 'relative', flexShrink: 0 }}>\n"
        "                                              <OperacaoMultiCombobox\n"
        "                                                label=\"Grupo Solucionador\"\n"
        "                                                placeholder={geralGrupoSolucionadorFilter.size === 0 ? 'Todos' : `${geralGrupoSolucionadorFilter.size} sel.`}\n"
        "                                                groups={grupoSolucionadorGroups}\n"
        "                                                selected={geralGrupoSolucionadorFilter}\n"
        "                                                onChange={setGeralGrupoSolucionadorFilter}\n"
        "                                                formatOption={(item) => item.nome}\n"
        "                                              />\n"
        "                                            </Box>\n"
        "                                          )}"
    )
    if old6 in content:
        content = content.replace(old6, new6, 1); changes += 1; print("OK 6 (literal)")
    else:
        idx = content.find("allGrupoSolucionador.length > 0")
        print(f"  idx={idx}, context: {repr(content[idx:idx+300]) if idx>=0 else 'not found'}")

# 7. Squad chart: clickable segments + PROBLEMAS subtotals
squad_old = (
    "                              <Box style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>\n"
    "                                {escopoSquadEntries.map(({ esc, total, squadCounts }) => {\n"
    "                                  const barW = (total / maxEscopoSquadTotal) * 100;\n"
    "                                  const squadEntries = Object.entries(squadCounts).sort((a, b) => b[1] - a[1]);\n"
    "                                  return (\n"
    "                                    <button key={esc} type=\"button\" disabled={drillLoading}\n"
    "                                      onClick={() => openDrillDirect(filteredTickets.filter(t => String(t.escopo || '').toUpperCase() === esc), `Escopo: ${ESCOPO_LABELS2[esc]}`)}\n"
    "                                      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>\n"
    "                                      <Flex align=\"center\" gap=\"3\">\n"
    "                                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-12)', minWidth: 44, textAlign: 'right', flexShrink: 0 }}>{formatNumber(total)}</span>\n"
    "                                        <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)', minWidth: 100, flexShrink: 0 }}>{ESCOPO_LABELS2[esc]}</span>\n"
    "                                        <Box style={{ flex: 1, height: 10, borderRadius: 99, background: 'rgba(255,255,255,0.07)', overflow: 'hidden', display: 'flex' }}>\n"
    "                                          {squadEntries.map(([sq, count]) => {\n"
    "                                            if (!count) return null;\n"
    "                                            const segW = (count / total) * barW;\n"
    "                                            return <Box key={sq} style={{ height: '100%', width: `${segW}%`, background: squadColorMap[sq] || '#888', flexShrink: 0 }} title={`${sq}: ${count}`} />;\n"
    "                                          })}\n"
    "                                        </Box>\n"
    "                                      </Flex>\n"
    "                                    </button>\n"
    "                                  );\n"
    "                                })}\n"
    "                              </Box>"
)
squad_new = (
    "                              <Box style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>\n"
    "                                {escopoSquadEntries.map(({ esc, total, squadCounts }) => {\n"
    "                                  const barW = (total / maxEscopoSquadTotal) * 100;\n"
    "                                  const squadEntries = Object.entries(squadCounts).sort((a, b) => b[1] - a[1]);\n"
    "                                  const isProblemas2 = esc === 'PROBLEMAS';\n"
    "                                  const escTix2 = filteredTickets.filter(t => String(t.escopo || '').toUpperCase() === esc);\n"
    "                                  let p2Count = 0, f2Count = 0;\n"
    "                                  if (isProblemas2) { for (const t of escTix2) { const it = (t.issueType||'').trim(); if (it==='Problema'||it==='Problem') p2Count++; else f2Count++; } }\n"
    "                                  return (\n"
    "                                    <div key={esc}>\n"
    "                                      <button type=\"button\" disabled={drillLoading}\n"
    "                                        onClick={() => openDrillDirect(escTix2, `Escopo: ${ESCOPO_LABELS2[esc]}`)}\n"
    "                                        style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', width: '100%' }}>\n"
    "                                        <Flex align=\"center\" gap=\"3\">\n"
    "                                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-12)', minWidth: 44, textAlign: 'right', flexShrink: 0 }}>{formatNumber(total)}</span>\n"
    "                                          <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)', minWidth: 100, flexShrink: 0 }}>{ESCOPO_LABELS2[esc]}</span>\n"
    "                                          <Box style={{ flex: 1, height: 10, borderRadius: 99, background: 'rgba(255,255,
