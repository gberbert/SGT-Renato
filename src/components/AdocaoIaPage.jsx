import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { collection, getDocs, getDoc, query, orderBy, doc, updateDoc, addDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { fetchTicketsForRoadmap, PRIORIDADE_INTERNA_OPTIONS } from '../services/operacaoRadarService';
import { Clock, Save, Trash2, Filter, ChevronDown, ChevronRight, Search } from 'lucide-react';
import { WorkflowTab, MultiSelectFilter, ESCOPOS_ALVO, DATE_FIELD_OPTIONS } from './PlanejamentoCicloHelpers';
import DemandaDetailsModal from './operacao/DemandaDetailsModal';
import { stripNumericPrefix } from '../utils/stripNumericPrefix';
import { subscribeToCicloViews, saveCicloView, updateCicloView, deleteCicloView, deserializeFilters } from '../services/cicloViewsService';

const TICKETS_GLOBAL = 'tickets_global';
const STATUS_FIELDS_TO_LOG = new Set(['iaStatusAdocao','iaAnaliseIA','iaAnaliseIAObs','iaAnaliseHumana','iaAnaliseHumanaObs','iaDeployQa','iaDeployQaObs','iaDeployPrd','iaDeployPrdObs','iaEsforcoComIA','estimativaInterna','impedimento','observacaoAdicional','squadPrincipal','prioridadeInterna']);
const STATUS_FIELD_LABELS = { iaStatusAdocao:'IA — Status Adoção', iaAnaliseIA:'IA — Análise IA', iaAnaliseHumana:'IA — Análise Humana', iaDeployQa:'IA — Deploy QA', iaDeployPrd:'IA — Deploy PRD', iaEsforcoComIA:'IA — Esforço (h) com IA', estimativaInterna:'Estimativa Interna (h)', impedimento:'Impedimento', observacaoAdicional:'Motivo Impedimento', squadPrincipal:'Squad Principal', prioridadeInterna:'Prioridade Interna' };

export default function AdocaoIaPage() {
  const [tickets, setTickets] = useState([]);
  const [squads, setSquads] = useState([]);
  const [systems, setSystems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [totalTickets, setTotalTickets] = useState(null);
  const [selectedTicket, setSelectedTicket] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [escopoFilter, setEscopoFilter] = useState(new Set());
  const [squadFilter, setSquadFilter] = useState(new Set());
  const [statusFilter, setStatusFilter] = useState(new Set());
  const [filtersCollapsed, setFiltersCollapsed] = useState(true);

  // Saved views
  const [savedViews, setSavedViews] = useState([]);
  const [showViewsPanel, setShowViewsPanel] = useState(false);
  const [newViewName, setNewViewName] = useState('');
  const [savingView, setSavingView] = useState(false);
  const [activeViewId, setActiveViewId] = useState(null);
  const [activeViewName, setActiveViewName] = useState('');
  const viewsPanelRef = useRef(null);
  const principalApplied = useRef(false);

  useEffect(() => { return subscribeToCicloViews(setSavedViews); }, []);

  useEffect(() => {
    if (!showViewsPanel) return;
    const handler = e => { if (viewsPanelRef.current && !viewsPanelRef.current.contains(e.target)) setShowViewsPanel(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showViewsPanel]);

  // Apply principal view on first load
  useEffect(() => {
    if (principalApplied.current) return;
    const principal = savedViews.find(v => v.isPrincipal);
    if (!principal) return;
    principalApplied.current = true;
    const f = deserializeFilters(principal.filters);
    if (!f) return;
    setSearch(f.search ?? '');
    setEscopoFilter(f.escopoFilter ?? new Set());
    setSquadFilter(f.squadFilter ?? new Set());
    setStatusFilter(f.statusFilter ?? new Set());
  }, [savedViews]);

  // Load tickets
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchTicketsForRoadmap({ escopos: ESCOPOS_ALVO }),
      getDoc(doc(db, 'operacao_stats', 'summary')),
    ]).then(([list, statsSnap]) => {
      if (cancelled) return;
      setTickets(list);
      const statsData = statsSnap.data();
      const rawTs = statsData?.lastSyncAt;
      if (rawTs) {
        let d = null;
        if (typeof rawTs.toDate === 'function') d = rawTs.toDate();
        else if (rawTs._seconds) d = new Date(Number(rawTs._seconds) * 1000);
        else if (rawTs.seconds) d = new Date(Number(rawTs.seconds) * 1000);
        else d = new Date(rawTs);
        if (d && !Number.isNaN(d.getTime())) setLastSyncAt(d);
      }
      const total = statsData?.totalTicketsExact ?? statsData?.totalTickets ?? null;
      if (total != null) setTotalTickets(Number(total));
    }).catch(e => console.error('[AdocaoIaPage]', e))
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    getDocs(query(collection(db, 'squads'), orderBy('createdAt', 'desc')))
      .then(snap => setSquads(snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.name).sort((a, b) => (a.name||'').localeCompare(b.name||'', 'pt-BR'))))
      .catch(() => {});
    getDocs(query(collection(db, 'systems'), orderBy('createdAt', 'asc')))
      .then(snap => setSystems(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
  }, []);

  const resolveSquad = useCallback((t) => {
    if (t.squadPrincipal) return t.squadPrincipal;
    const fromGrupo = stripNumericPrefix(t.grupoSuporte);
    if (fromGrupo) return fromGrupo;
    if (t.squad) return t.squad;
    return null;
  }, []);

  const enrichedTickets = useMemo(() =>
    tickets.map(t => { const r = resolveSquad(t); return r ? { ...t, _resolvedSquad: r } : t; }),
    [tickets, resolveSquad]
  );

  const statusOptions = useMemo(() => {
    const s = new Set();
    enrichedTickets.filter(t => t.adocaoIa).forEach(t => { if (t.status) s.add(t.status); });
    return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [enrichedTickets]);

  const squadOptions = useMemo(() => squads.map(s => s.name).filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR')), [squads]);

  const filteredTickets = useMemo(() => enrichedTickets.filter(t => {
    if (!t.adocaoIa) return false;
    if (escopoFilter.size > 0 && !escopoFilter.has(t.escopo)) return false;
    if (squadFilter.size > 0 && !squadFilter.has(t._resolvedSquad || '')) return false;
    if (statusFilter.size > 0 && !statusFilter.has(t.status)) return false;
    if (search) {
      const q = search.toLowerCase();
      return (t.issueKey || '').toLowerCase().includes(q) || (t.summary || '').toLowerCase().includes(q);
    }
    return true;
  }), [enrichedTickets, escopoFilter, squadFilter, statusFilter, search]);

  const activeFilterCount = [escopoFilter, squadFilter, statusFilter].filter(s => s.size > 0).length + (search ? 1 : 0);

  const handleSaveField = useCallback(async (issueKey, field, value) => {
    setSelectedTicket(prev => prev && (prev.issueKey === issueKey || prev.id === issueKey) ? { ...prev, [field]: value } : prev);
    const t = tickets.find(x => (x.issueKey || x.id) === issueKey);
    if (!t) return;
    try {
      const oldValue = t[field] ?? null;
      await updateDoc(doc(db, TICKETS_GLOBAL, t.id), { [field]: value });
      if (STATUS_FIELDS_TO_LOG.has(field)) {
        const lOld = oldValue == null ? null : String(oldValue);
        const lNew = value == null ? null : String(value);
        if (lOld !== lNew) {
          await addDoc(collection(db, TICKETS_GLOBAL, t.id, 'statusChangeLog'), {
            issueKey: t.issueKey || t.id, field, fieldLabel: STATUS_FIELD_LABELS[field] || field,
            oldValue: lOld, newValue: lNew, changedAt: serverTimestamp(),
            changedBy: auth.currentUser?.displayName || auth.currentUser?.email || 'unknown', source: 'user',
          });
        }
      }
      setTickets(prev => prev.map(x => x.id === t.id ? { ...x, [field]: value } : x));
      setSelectedTicket(prev => prev ? { ...prev, [field]: value } : prev);
    } catch (e) { console.error(e); }
  }, [tickets]);

  const serializeFilters = () => ({ search, escopoFilter, squadFilter, statusFilter });

  const handleSaveView = async () => {
    if (!newViewName.trim()) return;
    setSavingView(true);
    try {
      await saveCicloView(newViewName.trim(), serializeFilters(), false);
      setNewViewName('');
    } finally { setSavingView(false); }
  };

  const handleUpdateView = async () => {
    if (!activeViewId) return;
    setSavingView(true);
    try { await updateCicloView(activeViewId, serializeFilters()); setShowViewsPanel(false); }
    catch (e) { console.error(e); }
    finally { setSavingView(false); }
  };

  const applyView = (view) => {
    const f = deserializeFilters(view.filters);
    if (!f) return;
    setSearch(f.search ?? '');
    setEscopoFilter(f.escopoFilter ?? new Set());
    setSquadFilter(f.squadFilter ?? new Set());
    setStatusFilter(f.statusFilter ?? new Set());
    setActiveViewId(view.id);
    setActiveViewName(view.name);
    setShowViewsPanel(false);
  };

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto' }}>
      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ margin: '0 0 14px 0', fontSize: 22, fontWeight: 700 }}>🤖 Adoção de IA</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {lastSyncAt && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 8, background: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.2)' }}>
              <Clock size={13} color="#38bdf8" />
              <span style={{ fontSize: 12, color: 'var(--gray-10)' }}>
                Última carga: <strong style={{ color: 'var(--gray-12)' }}>
                  {lastSyncAt.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                </strong>
                {totalTickets != null && <span style={{ color: 'var(--gray-9)', fontWeight: 400 }}>{' · '}{totalTickets.toLocaleString('pt-BR')} tickets</span>}
              </span>
            </div>
          )}
          {/* Visões Salvas */}
          <div ref={viewsPanelRef} style={{ position: 'relative' }}>
            <button onClick={() => setShowViewsPanel(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: showViewsPanel ? 'rgba(99,102,241,0.15)' : 'var(--gray-3)', color: showViewsPanel ? '#a5b4fc' : 'var(--gray-10)', border: `1px solid ${showViewsPanel ? 'rgba(99,102,241,0.5)' : 'var(--gray-5)'}`, borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              <Save size={15} /> Visões Salvas{savedViews.length > 0 ? ` (${savedViews.length})` : ''}
            </button>
            {showViewsPanel && (
              <div style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, width: 320, zIndex: 300, background: 'var(--color-panel-solid)', border: '1px solid var(--gray-5)', borderRadius: 12, boxShadow: '0 12px 40px rgba(0,0,0,.45)', padding: 16 }}>
                <p style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 700, color: 'var(--gray-12)' }}>Salvar visão atual</p>
                <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                  <input value={newViewName} onChange={e => setNewViewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleSaveView(); }} placeholder="Nome da visão..." style={{ flex: 1, fontSize: 13, background: 'var(--gray-2)', border: '1px solid var(--indigo-7)', borderRadius: 8, padding: '7px 12px', color: 'var(--gray-12)', outline: 'none' }} />
                  <button onClick={handleSaveView} disabled={savingView || !newViewName.trim()} style={{ padding: '7px 14px', background: 'var(--gray-4)', color: 'var(--gray-11)', border: '1px solid var(--gray-5)', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600, opacity: (!newViewName.trim() || savingView) ? 0.5 : 1 }}>{savingView ? '…' : 'Salvar'}</button>
                </div>
                {activeViewId && (
                  <div style={{ marginBottom: 12, padding: '8px 10px', borderRadius: 8, background: 'rgba(99,102,241,0.07)', border: '1px solid rgba(99,102,241,0.25)' }}>
                    <div style={{ fontSize: 11, color: 'var(--gray-10)', marginBottom: 6 }}>Visão ativa: <strong style={{ color: 'var(--indigo-11)' }}>{activeViewName}</strong></div>
                    <button onClick={handleUpdateView} disabled={savingView} style={{ width: '100%', padding: '6px 12px', borderRadius: 7, border: '1px solid rgba(99,102,241,0.5)', background: 'rgba(99,102,241,0.15)', color: 'var(--indigo-11)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{savingView ? 'Salvando…' : '💾 Salvar alterações na visão atual'}</button>
                  </div>
                )}
                {savedViews.length > 0 && (
                  <>
                    <p style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 700, color: 'var(--gray-12)' }}>Carregar visão</p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                      {savedViews.map(view => (
                        <div key={view.id} onClick={() => applyView(view)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, cursor: 'pointer', background: 'var(--gray-3)', border: '1px solid var(--gray-5)' }}>
                          <input type="checkbox" readOnly checked={activeViewId === view.id} style={{ accentColor: 'var(--indigo-9)', width: 13, height: 13, flexShrink: 0 }} />
                          <span style={{ flex: 1, fontSize: 13, color: 'var(--gray-12)', fontWeight: 500 }}>{view.name}</span>
                          {view.isPrincipal && <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 8, background: 'var(--indigo-9)', color: '#fff' }}>principal</span>}
                          <button onClick={e => { e.stopPropagation(); deleteCicloView(view.id); }} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: 'var(--red-9)', display: 'flex', alignItems: 'center', flexShrink: 0 }}><Trash2 size={14} /></button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Search bar */}
      <div style={{ marginBottom: 12 }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="🔍  Buscar por chave ou título…" style={{ width: '100%', boxSizing: 'border-box', fontSize: 13, background: 'var(--gray-2)', border: '1px solid var(--gray-5)', borderRadius: 8, padding: '8px 14px', color: 'var(--gray-12)', outline: 'none' }} />
      </div>

      {/* Filter bar */}
      <div style={{ background: 'var(--gray-2)', border: '1px solid var(--gray-5)', borderRadius: 10, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderBottom: filtersCollapsed ? 'none' : '1px solid var(--gray-5)', cursor: 'pointer', userSelect: 'none', borderRadius: filtersCollapsed ? 10 : '10px 10px 0 0' }} onClick={() => setFiltersCollapsed(v => !v)}>
          <Filter size={13} color="var(--gray-9)" />
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-10)', letterSpacing: '0.05em' }}>FILTROS</span>
          {activeFilterCount > 0 && <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 10, background: 'var(--indigo-9)', color: '#fff' }}>{activeFilterCount} ativo{activeFilterCount !== 1 ? 's' : ''}</span>}
          <span style={{ marginLeft: 'auto', color: 'var(--gray-9)', display: 'flex' }}>{filtersCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}</span>
        </div>
        {!filtersCollapsed && (
          <div style={{ padding: '10px 14px 6px', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', borderBottom: '1px solid var(--gray-5)' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-10)', flexShrink: 0 }}>ESCOPO</span>
            {ESCOPOS_ALVO.map(esc => {
              const active = escopoFilter.has(esc);
              return <button key={esc} type="button" onClick={() => { const n = new Set(escopoFilter); active ? n.delete(esc) : n.add(esc); setEscopoFilter(n); }} style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 10, cursor: 'pointer', border: active ? '1px solid rgba(52,211,153,0.7)' : '1px solid var(--gray-5)', background: active ? 'rgba(52,211,153,0.15)' : 'var(--gray-3)', color: active ? '#6ee7b7' : 'var(--gray-10)', transition: 'all 0.12s' }}>{esc}</button>;
            })}
            {activeFilterCount > 0 && <button onClick={() => { setEscopoFilter(new Set()); setSquadFilter(new Set()); setStatusFilter(new Set()); setSearch(''); }} style={{ fontSize: 11, padding: '3px 10px', background: 'none', border: '1px solid var(--gray-5)', borderRadius: 6, cursor: 'pointer', color: 'var(--gray-10)', marginLeft: 'auto' }}>Limpar filtros</button>}
          </div>
        )}
        {!filtersCollapsed && (
          <div style={{ padding: '8px 14px', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-10)', flexShrink: 0 }}>SQUAD</span>
            {squadOptions.map(sq => {
              const active = squadFilter.has(sq);
              return <button key={sq} type="button" onClick={() => { const n = new Set(squadFilter); active ? n.delete(sq) : n.add(sq); setSquadFilter(n); }} style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 10, cursor: 'pointer', border: active ? '1px solid rgba(99,102,241,0.7)' : '1px solid var(--gray-5)', background: active ? 'rgba(99,102,241,0.2)' : 'var(--gray-3)', color: active ? '#a5b4fc' : 'var(--gray-10)', transition: 'all 0.12s' }}>{sq}</button>;
            })}
            <span style={{ width: 1, height: 20, background: 'var(--gray-5)', margin: '0 4px', flexShrink: 0 }} />
            <MultiSelectFilter options={statusOptions} selected={statusFilter} onChange={setStatusFilter} placeholder="Status" maxWidth={180} />
          </div>
        )}
      </div>

      {/* Loading */}
      {loading && <div style={{ textAlign: 'center', padding: 40, color: 'var(--gray-10)' }}>Carregando tickets…</div>}

      {/* Content */}
      {!loading && (
        <WorkflowTab
          filteredTickets={filteredTickets}
          escopoFilter={escopoFilter}
          showIaStats={true}
          onTicketClick={setSelectedTicket}
          dateField="none"
          showEstimativa={false}
        />
      )}

      {/* Ticket detail modal */}
      {selectedTicket && (
        <DemandaDetailsModal
          ticket={selectedTicket}
          mode="edit"
          onClose={() => setSelectedTicket(null)}
          onSave={handleSaveField}
        />
      )}
    </div>
  );
}
