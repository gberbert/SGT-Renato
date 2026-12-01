import re

with open("src/components/GestaoReleaseTab.jsx", "r") as f:
    src = f.read()

# 1. Add subView + sistemasCAB state after statusReleaseFilter
old1 = "  // Filter releases list by statusRelease — default: only Unreleased\n  const [statusReleaseFilter, setStatusReleaseFilter] = useState(new Set(['Unreleased']));"
new1 = (
    "  // Filter releases list by statusRelease — default: only Unreleased\n"
    "  const [statusReleaseFilter, setStatusReleaseFilter] = useState(new Set(['Unreleased']));\n"
    "  // Sub-view: 'releases' | 'cab'\n"
    "  const [subView, setSubView] = useState('releases');\n"
    "  // Sistemas Alterados loaded for CAB view\n"
    "  const [sistemasCAB, setSistemasCAB] = useState([]);\n\n"
    "  useEffect(() => {\n"
    "    const q = query(collection(db, 'sistemas_alterados'), orderBy('createdAt', 'asc'));\n"
    "    return onSnapshot(q, snap => setSistemasCAB(snap.docs.map(d => ({ id: d.id, ...d.data() }))), () => {});\n"
    "  }, []);"
)
assert old1 in src, "PATCH 1 FAILED"
src = src.replace(old1, new1, 1)

# 2. Add sub-view toggle to the header (after the releases count badge, before the status filter)
old2 = """        </div>
        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
          {RELEASE_STATUS_OPTIONS.map(opt => {
            const active = statusReleaseFilter.has(opt.value);
            return (
              <button key={opt.value} type="button"
                onClick={() => setStatusReleaseFilter(p => { const n = new Set(p); active ? n.delete(opt.value) : n.add(opt.value); return n; })}
                style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 8, cursor: 'pointer', border: active ? `1px solid ${opt.border}` : '1px solid var(--gray-5)', background: active ? opt.bg : 'transparent', color: active ? opt.color : 'var(--gray-9)', whiteSpace: 'nowrap', transition: 'all 0.12s' }}>
                {opt.value}
              </button>
            );
          })}
          {statusReleaseFilter.size > 0 && (
            <button type="button" onClick={() => setStatusReleaseFilter(new Set())} style={{ fontSize: 10, padding: '2px 6px', borderRadius: 5, border: '1px solid var(--gray-6)', background: 'transparent', color: 'var(--gray-9)', cursor: 'pointer' }}>Todos</button>
          )}
        </div>
        <button
          onClick={() => setShowNewRelease(true)}
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 16px', borderRadius: 8, border: 'none', background: 'var(--indigo-9)', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
        >
          <Plus size={14} /> Nova Release
        </button>
      </div>"""

new2 = """        </div>
        {/* Sub-view toggle */}
        <div style={{ display: 'flex', borderRadius: 8, border: '1px solid var(--gray-5)', overflow: 'hidden' }}>
          {[{ id: 'releases', label: '📦 Releases' }, { id: 'cab', label: '📋 Controle CAB' }].map(sv => (
            <button key={sv.id} type="button" onClick={() => setSubView(sv.id)}
              style={{ padding: '6px 14px', fontSize: 12, fontWeight: 700, border: 'none', cursor: 'pointer', background: subView === sv.id ? 'var(--indigo-9)' : 'var(--gray-2)', color: subView === sv.id ? '#fff' : 'var(--gray-10)', transition: 'all 0.15s' }}>
              {sv.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
          {RELEASE_STATUS_OPTIONS.map(opt => {
            const active = statusReleaseFilter.has(opt.value);
            return (
              <button key={opt.value} type="button"
                onClick={() => setStatusReleaseFilter(p => { const n = new Set(p); active ? n.delete(opt.value) : n.add(opt.value); return n; })}
                style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 8, cursor: 'pointer', border: active ? `1px solid ${opt.border}` : '1px solid var(--gray-5)', background: active ? opt.bg : 'transparent', color: active ? opt.color : 'var(--gray-9)', whiteSpace: 'nowrap', transition: 'all 0.12s' }}>
                {opt.value}
              </button>
            );
          })}
          {statusReleaseFilter.size > 0 && (
            <button type="button" onClick={() => setStatusReleaseFilter(new Set())} style={{ fontSize: 10, padding: '2px 6px', borderRadius: 5, border: '1px solid var(--gray-6)', background: 'transparent', color: 'var(--gray-9)', cursor: 'pointer' }}>Todos</button>
          )}
        </div>
        {subView === 'releases' && (
          <button
            onClick={() => setShowNewRelease(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 16px', borderRadius: 8, border: 'none', background: 'var(--indigo-9)', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
          >
            <Plus size={14} /> Nova Release
          </button>
        )}
      </div>"""

assert old2 in src, "PATCH 2 FAILED"
src = src.replace(old2, new2, 1)

# 3. Wrap releases list section with subView === 'releases' check and add CAB view
# Find the releases list section start
old3 = """      {/* ── Releases list ── */}
      {filteredReleases.length === 0 ? ("""

new3_prefix = """      {/* ── CONTROLE CAB view ── */}
      {subView === 'cab' && (() => {
        const TH = { padding: '7px 10px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--gray-9)', borderBottom: '2px solid var(--gray-5)', background: 'var(--gray-3)', whiteSpace: 'nowrap', textAlign: 'left', position: 'sticky', top: 0, zIndex: 2 };
        const THC = { ...TH, textAlign: 'center', width: 60 };
        const TD = { padding: '6px 10px', fontSize: 12, borderBottom: '1px solid var(--gray-3)', verticalAlign: 'middle', color: 'var(--gray-12)' };
        const TDC = { ...TD, textAlign: 'center' };
        const fmtJanela = (rel, type) => {
          const j = (rel.janelas || []).filter(x => x.tipo === type).sort((a,b) => a.data > b.data ? 1 : -1);
          if (!j.length) return '—';
          const p = (j[0].data || '').split('-');
          return p.length === 3 ? p[2]+'/'+p[1]+'/'+p[0] : (j[0].data || '—');
        };
        const hasSystem = (t, sisNome) => {
          const afetados = t.sistemasAfetados || t.sistemasImpactados || [];
          const arr = Array.isArray(afetados) ? afetados : (typeof afetados === 'string' ? afetados.split(',').map(s => s.trim()) : []);
          return arr.some(s => String(s).trim().toLowerCase() === sisNome.trim().toLowerCase());
        };
        return (
          <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--gray-5)' }}>
            {filteredReleases.length === 0 ? (
              <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--gray-9)', fontSize: 13 }}>Nenhuma release para o filtro selecionado.</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 500 + sistemasCAB.length * 70 }}>
                <thead>
                  <tr>
                    <th style={{ ...TH, minWidth: 100 }}>FRENTE</th>
                    <th style={{ ...TH, minWidth: 220 }}>ENTREGAS</th>
                    <th style={{ ...TH, minWidth: 100 }}>DATA ALVO</th>
                    <th style={{ ...TH, minWidth: 90 }}>DEPLOY</th>
                    <th style={{ ...TH, minWidth: 90 }}>CAB</th>
                    {sistemasCAB.map(sis => (
                      <th key={sis.id} style={THC} title={sis.nome}>
                        <div style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', fontSize: 9, fontWeight: 800, letterSpacing: '0.04em', maxHeight: 80, overflow: 'hidden' }}>
                          {sis.nome}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredReleases
                    .slice()
                    .sort((a, b) => (a.dataAlvo || '9999') > (b.dataAlvo || '9999') ? 1 : -1)
                    .map(rel => {
                      const relTickets = tickets.filter(t => t.pacote && t.pacote === rel.nome);
                      if (relTickets.length === 0) return null;
                      const deployDate = fmtJanela(rel, 'deploy');
                      const cabDate = fmtJanela(rel, 'cab');
                      const relOpt = RELEASE_STATUS_OPTIONS.find(o => o.value === (rel.statusRelease || 'Unreleased')) || RELEASE_STATUS_OPTIONS[0];
                      return (
                        <React.Fragment key={rel.id}>
                          {/* Release header row */}
                          <tr>
                            <td colSpan={5 + sistemasCAB.length}
                              style={{ padding: '6px 10px', background: `${relOpt.color}18`, borderBottom: `2px solid ${relOpt.color}44`, borderTop: '2px solid var(--gray-5)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span style={{ fontSize: 11, fontWeight: 800, color: relOpt.color }}>{rel.nome}</span>
                                <span style={{ fontSize: 9, fontWeight: 700, padding: '1px 6px', borderRadius: 6, background: relOpt.bg, color: relOpt.color, border: `1px solid ${relOpt.border}` }}>{rel.statusRelease || 'Unreleased'}</span>
                                {rel.dataAlvo && <span style={{ fontSize: 10, color: 'var(--gray-9)' }}>🎯 {fmtBr(rel.dataAlvo)}</span>}
                                {rel.changeTicket && <span style={{ fontSize: 10, color: 'var(--indigo-11)', fontWeight: 700 }}>🔗 {rel.changeTicket}</span>}
                                <span style={{ fontSize: 10, color: 'var(--gray-8)', marginLeft: 4 }}>{relTickets.length} ticket{relTickets.length !== 1 ? 's' : ''}</span>
                              </div>
                            </td>
                          </tr>
                          {/* Ticket rows */}
                          {relTickets
                            .slice()
                            .sort((a, b) => {
                              const da = a.dataFimHomologacao || a.dataConclusao || '';
                              const db2 = b.dataFimHomologacao || b.dataConclusao || '';
                              return da > db2 ? 1 : -1;
                            })
                            .map((t, ti) => (
                              <tr key={t.id || t.issueKey} style={{ background: ti % 2 === 0 ? undefined : 'var(--gray-1)' }}>
                                <td style={TD}>
                                  <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 5,
                                    background: t.escopo === 'DEMANDA' ? 'rgba(59,130,246,0.15)' : t.escopo?.includes('FAST') ? 'rgba(245,158,11,0.15)' : 'rgba(168,85,247,0.15)',
                                    color: t.escopo === 'DEMANDA' ? '#3b82f6' : t.escopo?.includes('FAST') ? '#f59e0b' : '#a855f7',
                                    whiteSpace: 'nowrap' }}>{t.escopo || '—'}</span>
                                  {(t._resolvedSquad || t.squadPrincipal) && (
                                    <div style={{ fontSize: 10, color: '#6ee7b7', marginTop: 2, fontWeight: 700 }}>{t._resolvedSquad || t.squadPrincipal}</div>
                                  )}
                                </td>
                                <td style={{ ...TD, maxWidth: 300, overflow: 'hidden' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--indigo-11)', fontFamily: 'monospace', whiteSpace: 'nowrap', flexShrink: 0 }}>{t.issueKey}</span>
                                    <span style={{ fontSize: 11, color: 'var(--gray-10)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={t.summary}>{t.summary}</span>
                                  </div>
                                </td>
                                <td style={{ ...TD, whiteSpace: 'nowrap', color: 'var(--gray-9)', fontSize: 11 }}>{fmtBr(rel.dataAlvo)}</td>
                                <td style={{ ...TD, whiteSpace: 'nowrap', fontSize: 11, color: '#22d3ee' }}>{deployDate}</td>
                                <td style={{ ...TD, whiteSpace: 'nowrap', fontSize: 11, color: '#fb923c' }}>{cabDate}</td>
                                {sistemasCAB.map(sis => {
                                  const hit = hasSystem(t, sis.nome);
                                  const cc = catStyle(sis.categoria);
                                  return (
                                    <td key={sis.id} style={{ ...TDC, background: hit ? `${cc.color}18` : undefined }}>
                                      {hit ? <span style={{ fontSize: 13, color: cc.color, fontWeight: 900 }}>✕</span> : null}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                        </React.Fragment>
                      );
                    })}
                </tbody>
              </table>
            )}
          </div>
        );
      })()}

      {/* ── Releases list (only when subView=releases) ── */}
      {subView === 'releases' && <>
      {/* ── Releases list ── */}
      {filteredReleases.length === 0 ? ("""

assert old3 in src, "PATCH 3 FAILED"
src = src.replace(old3, new3_prefix, 1)

# 4. Find the end of the releases section and wrap it
old4 = """      {/* ── Sistemas Alterados ── */}
      <SistemasAlteradosSection />"""

new4 = """      {/* ── Sistemas Alterados ── */}
      <SistemasAlteradosSection />
      </>}"""

assert old4 in src, "PATCH 4 FAILED"
src = src.replace(old4, new4, 1)

with open("src/components/GestaoReleaseTab.jsx", "w") as f:
    f.write(src)

print("CAB view patches applied successfully!")
