import React, { useState, useEffect, useRef } from 'react';
import { Plus, Trash2, Package, Pencil, Save, X, Layers, Edit2 } from 'lucide-react';
import { subscribeToReleases, deleteRelease, updateRelease } from '../services/releaseService';
import { NewReleaseModal, AddJanelaModal, EditReleaseModal, RELEASE_STATUS_OPTIONS } from './GestaoReleaseModals';
import ReleaseCalendar from './GestaoReleaseCalendar';
import { db } from '../firebase';
import { collection, query, orderBy, onSnapshot, addDoc, updateDoc, deleteDoc, doc, getDocs, serverTimestamp } from 'firebase/firestore';

const SISTEMAS_COL = 'sistemas_alterados';
const CATEGORIAS = ['Modernizado', 'Legado'];
function catStyle(c) { return c === 'Modernizado' ? { color: '#22d3ee', bg: 'rgba(34,211,238,0.1)', border: 'rgba(34,211,238,0.35)' } : { color: '#fb923c', bg: 'rgba(251,146,60,0.1)', border: 'rgba(251,146,60,0.35)' }; }

function SquadCheckPicker({ sel, squads, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const h = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  const toggle = sq => { const ex = sel.find(s => s.id === sq.id); onChange(ex ? sel.filter(s => s.id !== sq.id) : [...sel, { id: sq.id, name: sq.name }]); };
  return (
    <div ref={ref} style={{ position: 'relative', minWidth: 180 }}>
      <button type="button" onClick={() => setOpen(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', padding: '5px 9px', borderRadius: 6, border: '1px solid var(--gray-6)', background: 'var(--gray-1)', cursor: 'pointer', minWidth: 180, minHeight: 32, width: '100%', textAlign: 'left' }}>
        {sel.length === 0
          ? <span style={{ fontSize: 11, color: 'var(--gray-8)' }}>— Squad(s) —</span>
          : sel.map(s => <span key={s.id} style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 5, background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.3)', color: '#6ee7b7', whiteSpace: 'nowrap' }}>{s.name}</span>)}
        <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--gray-8)', flexShrink: 0 }}>&#x25BE;</span>
      </button>
      {open && (
        <div style={{ position: 'absolute', top: '105%', left: 0, zIndex: 300, background: 'var(--color-panel-solid)', border: '1px solid var(--gray-5)', borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,.35)', minWidth: 200, maxHeight: 240, overflowY: 'auto', padding: '4px 0' }}>
          {squads.length === 0 && <div style={{ padding: '8px 12px', fontSize: 11, color: 'var(--gray-8)' }}>Nenhuma squad cadastrada.</div>}
          {squads.map(sq => { const checked = !!sel.find(s => s.id === sq.id); return (
            <label key={sq.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', cursor: 'pointer', background: 'none' }}
              onMouseEnter={e => e.currentTarget.style.background='var(--gray-3)'} onMouseLeave={e => e.currentTarget.style.background='none'}>
              <input type="checkbox" checked={checked} onChange={() => toggle(sq)} style={{ width: 14, height: 14, accentColor: '#6ee7b7', cursor: 'pointer', flexShrink: 0 }} />
              <span style={{ fontSize: 12, color: 'var(--gray-12)', fontWeight: checked ? 700 : 400 }}>{sq.name}</span>
            </label>
          ); })}
        </div>
      )}
    </div>
  );
}

function SistemasAlteradosSection() {
  const [sistemas, setSistemas] = useState([]);
  const [squads, setSquads] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ nome: '', categoria: 'Modernizado', squads: [] });
  const [addMore, setAddMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  useEffect(() => { const q = query(collection(db, SISTEMAS_COL), orderBy('createdAt', 'asc')); return onSnapshot(q, snap => setSistemas(snap.docs.map(d => ({ id: d.id, ...d.data() }))), () => {}); }, []);
  useEffect(() => { getDocs(query(collection(db, 'squads'), orderBy('createdAt', 'desc'))).then(snap => setSquads(snap.docs.map(d => ({ id: d.id, ...d.data() })))).catch(() => {}); }, []);
  const startNew = () => { setForm({ nome: '', categoria: 'Modernizado', squads: [] }); setEditingId('new'); setAddMore(false); };
  const startEdit = s => { setForm({ nome: s.nome || '', categoria: s.categoria || 'Modernizado', squads: s.squads || [] }); setEditingId(s.id); };
  const cancel = () => { setEditingId(null); setForm({ nome: '', categoria: 'Modernizado', squads: [] }); setAddMore(false); };
  const onSquads = e => { const sel = Array.from(e.target.selectedOptions).map(o => ({ id: o.value, name: o.text })); setForm(p => ({ ...p, squads: sel })); };
  const handleSave = async () => {
    if (!form.nome.trim()) return; setSaving(true);
    try {
      const d = { nome: form.nome.trim(), categoria: form.categoria, squads: form.squads };
      if (editingId === 'new') { await addDoc(collection(db, SISTEMAS_COL), { ...d, createdAt: serverTimestamp() }); setForm({ nome: '', categoria: 'Modernizado', squads: [] }); setAddMore(true); }
      else { await updateDoc(doc(db, SISTEMAS_COL, editingId), { ...d, updatedAt: serverTimestamp() }); cancel(); }
    } catch { } finally { setSaving(false); }
  };
  const handleDel = async id => {
    if (!window.confirm('Excluir este sistema?')) return; setDeletingId(id);
    try { await deleteDoc(doc(db, SISTEMAS_COL, id)); } catch { } finally { setDeletingId(null); }
  };
  const inp = { padding: '5px 9px', borderRadius: 6, border: '1px solid var(--gray-6)', background: 'var(--gray-1)', color: 'var(--gray-12)', fontSize: 12, outline: 'none' };
  return (
    <div style={{ marginTop: 24, borderTop: '2px solid var(--gray-5)', paddingTop: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Layers size={14} color="var(--indigo-11)" />
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-10)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>Ambientes Afetados</span>
          {sistemas.length > 0 && <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 8, background: 'rgba(99,102,241,0.15)', color: 'var(--indigo-11)', border: '1px solid rgba(99,102,241,0.3)' }}>{sistemas.length}</span>}
        </div>
        {editingId === null && <button type="button" onClick={startNew} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 12px', borderRadius: 7, border: 'none', background: 'var(--indigo-9)', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}><Plus size={12} /> Novo Sistema</button>}
      </div>
      {editingId === 'new' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '10px 12px', borderRadius: 9, background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.3)', marginBottom: 8 }}>
          <input autoFocus value={form.nome} onChange={e => setForm(p => ({ ...p, nome: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') handleSave(); if (e.key === 'Escape') cancel(); }} placeholder="Nome do sistema *" style={{ ...inp, flex: 2, minWidth: 160, border: '1px solid rgba(99,102,241,0.5)', background: 'rgba(99,102,241,0.05)' }} />
          <select value={form.categoria} onChange={e => setForm(p => ({ ...p, categoria: e.target.value }))} style={{ ...inp, minWidth: 130, cursor: 'pointer' }}>{CATEGORIAS.map(c => <option key={c} value={c}>{c}</option>)}</select>
          <SquadCheckPicker sel={form.squads} squads={squads} onChange={v => setForm(p => ({ ...p, squads: v }))} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <button type="button" onClick={handleSave} disabled={saving || !form.nome.trim()} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 12px', borderRadius: 6, border: 'none', background: 'var(--indigo-9)', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', opacity: (!form.nome.trim() || saving) ? 0.6 : 1 }}><Save size={12} /> {saving ? '...' : 'Salvar'}</button>
            {addMore && <span style={{ fontSize: 10, color: '#4ade80', textAlign: 'center', fontWeight: 700 }}>&#10003; salvo</span>}
            <button type="button" onClick={cancel} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4px 10px', borderRadius: 6, border: '1px solid var(--gray-6)', background: 'var(--gray-3)', color: 'var(--gray-11)', fontSize: 11, cursor: 'pointer' }}>Fechar</button>
          </div>
        </div>
      )}
      {sistemas.length === 0 && editingId === null ? (
        <div style={{ padding: '20px 14px', textAlign: 'center', fontSize: 12, color: 'var(--gray-9)', background: 'var(--gray-2)', border: '1px solid var(--gray-5)', borderRadius: 9 }}>Nenhum sistema cadastrado. Clique em <strong>Novo Sistema</strong> para comecar.</div>
      ) : sistemas.length > 0 ? (
        <div style={{ borderRadius: 9, border: '1px solid var(--gray-5)', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr style={{ background: 'var(--gray-3)' }}>{['NOME','CATEGORIA','SQUAD',''].map((h,i) => <th key={i} style={{ padding: '7px 12px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--gray-9)', textAlign: i===3?'center':'left', borderBottom: '1px solid var(--gray-5)' }}>{h}</th>)}</tr></thead>
            <tbody>{sistemas.map((s, idx) => {
              const cc = catStyle(s.categoria); const isEdit = editingId === s.id;
              return (
                <tr key={s.id} style={{ borderBottom: idx < sistemas.length-1 ? '1px solid var(--gray-4)' : 'none', background: isEdit ? 'rgba(99,102,241,0.04)' : idx%2!==0 ? 'var(--gray-1)' : undefined }}>
                  <td style={{ padding: '7px 12px', fontSize: 13, color: 'var(--gray-12)', fontWeight: 600 }}>
                    {isEdit ? <input autoFocus value={form.nome} onChange={e => setForm(p => ({ ...p, nome: e.target.value }))} onKeyDown={e => { if (e.key==='Enter') handleSave(); if (e.key==='Escape') cancel(); }} style={{ ...inp, width: '100%', border: '1px solid rgba(99,102,241,0.5)' }} /> : (s.nome||'—')}
                  </td>
                  <td style={{ padding: '7px 12px' }}>
                    {isEdit ? <select value={form.categoria} onChange={e => setForm(p => ({ ...p, categoria: e.target.value }))} style={{ ...inp, cursor: 'pointer' }}>{CATEGORIAS.map(c => <option key={c} value={c}>{c}</option>)}</select>
                    : <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 9px', borderRadius: 7, background: cc.bg, border: `1px solid ${cc.border}`, color: cc.color, whiteSpace: 'nowrap' }}>{s.categoria||'—'}</span>}
                  </td>
                  <td style={{ padding: '7px 12px' }}>
                    {isEdit
                      ? <SquadCheckPicker sel={form.squads} squads={squads} onChange={v => setForm(p => ({ ...p, squads: v }))} />
                      : (s.squads?.length
                          ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>{s.squads.map(sq => <span key={sq.id} style={{ fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 5, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', color: '#6ee7b7', whiteSpace: 'nowrap' }}>{sq.name}</span>)}</div>
                          : s.squadNome ? <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 7, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', color: '#6ee7b7' }}>{s.squadNome}</span> : <span style={{ fontSize: 11, color: 'var(--gray-7)' }}>—</span>)}
                  </td>
                  <td style={{ padding: '7px 10px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                    {isEdit ? (
                      <div style={{ display: 'flex', gap: 5, justifyContent: 'center' }}>
                        <button type="button" onClick={handleSave} disabled={saving||!form.nome.trim()} style={{ display:'flex', alignItems:'center', gap:4, padding:'4px 10px', borderRadius:6, border:'none', background:'var(--indigo-9)', color:'#fff', fontSize:11, fontWeight:700, cursor:'pointer', opacity:(!form.nome.trim()||saving)?0.6:1 }}><Save size={11}/> {saving?'...':'Ok'}</button>
                        <button type="button" onClick={cancel} style={{ display:'flex', alignItems:'center', padding:'4px 7px', borderRadius:6, border:'1px solid var(--gray-6)', background:'var(--gray-3)', color:'var(--gray-11)', fontSize:11, cursor:'pointer' }}><X size={11}/></button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                        <button type="button" onClick={() => startEdit(s)} style={{ padding:'4px 7px', borderRadius:6, border:'1px solid var(--indigo-6)', background:'var(--indigo-3)', color:'var(--indigo-11)', cursor:'pointer', display:'flex', alignItems:'center' }}><Pencil size={12}/></button>
                        <button type="button" disabled={deletingId===s.id} onClick={() => handleDel(s.id)} style={{ padding:'4px 7px', borderRadius:6, border:'1px solid var(--red-6)', background:'var(--red-3)', color:'var(--red-10)', cursor:'pointer', display:'flex', alignItems:'center', opacity:deletingId===s.id?0.5:1 }}><Trash2 size={12}/></button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

function fmtBr(iso) {
  if (!iso) return '—';
  const p = String(iso).split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso;
}

function AmbienteBadge({ ambiente }) {
  if (!ambiente) return null;
  const h = ambiente === 'Homologação';
  return (
    <span style={{
      fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 10, whiteSpace: 'nowrap',
      background: h ? 'rgba(251,191,36,0.15)' : 'rgba(239,68,68,0.15)',
      color: h ? '#fbbf24' : '#f87171',
      border: `1px solid ${h ? 'rgba(251,191,36,0.45)' : 'rgba(239,68,68,0.45)'}`,
    }}>{ambiente}</span>
  );
}

function TipoBadge({ tipo }) {
  if (!tipo) return null;
  const f = tipo === 'Janela Fixa';
  return (
    <span style={{
      fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 10, whiteSpace: 'nowrap',
      background: f ? 'rgba(99,102,241,0.15)' : 'rgba(6,182,212,0.15)',
      color: f ? '#a5b4fc' : '#22d3ee',
      border: `1px solid ${f ? 'rgba(99,102,241,0.4)' : 'rgba(6,182,212,0.4)'}`,
    }}>{tipo}</span>
  );
}

function ReleaseStatusBadge({ releaseId, status, onClick }) {
  const opt = RELEASE_STATUS_OPTIONS.find(o => o.value === status) || RELEASE_STATUS_OPTIONS[0];
  return (
    <span
      title="Clique para alterar status"
      onClick={e => { e.stopPropagation(); onClick && onClick(e); }}
      style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 10, whiteSpace: 'nowrap', background: opt.bg, color: opt.color, border: `1px solid ${opt.border}`, cursor: 'pointer', userSelect: 'none' }}>
      {opt.value || 'Unreleased'} ▾
    </span>
  );
}

function ReleaseStatusDropdown({ releaseId, currentStatus, anchorEl, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!anchorEl) return;
    const h = e => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [anchorEl, onClose]);
  if (!anchorEl) return null;
  const rect = anchorEl.getBoundingClientRect();
  return (
    <div ref={ref} onClick={e => e.stopPropagation()} style={{ position: 'fixed', top: rect.bottom + 4, left: rect.left, zIndex: 500, background: 'var(--color-panel-solid)', border: '1px solid var(--gray-5)', borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,.4)', padding: '4px 0', minWidth: 130 }}>
      {RELEASE_STATUS_OPTIONS.map(opt => {
        const active = currentStatus === opt.value;
        return (
          <button key={opt.value} type="button"
            onClick={async () => { await updateRelease(releaseId, { statusRelease: opt.value }); onClose(); }}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px', border: 'none', background: active ? opt.bg : 'none', cursor: 'pointer', textAlign: 'left' }}
            onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'var(--gray-3)'; }}
            onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'none'; }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: opt.color, flexShrink: 0 }} />
            <span style={{ fontSize: 12, fontWeight: active ? 800 : 600, color: active ? opt.color : 'var(--gray-12)' }}>{opt.value}</span>
            {active && <span style={{ marginLeft: 'auto', fontSize: 10, color: opt.color }}>✓</span>}
          </button>
        );
      })}
    </div>
  );
}

export default function GestaoReleaseTab({ tickets = [], onTicketClick }) {
  const [releases, setReleases] = useState([]);
  const [showNewRelease, setShowNewRelease] = useState(false);
  const [editReleaseFor, setEditReleaseFor] = useState(null); // release object
  const [addJanelaFor, setAddJanelaFor] = useState(null); // release object
  const [selectedRelease, setSelectedRelease] = useState(null); // id
  const [squadFilter, setSquadFilter] = useState(new Set()); // filter tickets by squad
  const [statusDropAnchor, setStatusDropAnchor] = useState(null); // { el, releaseId, currentStatus }
  // Filter releases list by statusRelease — default: only Unreleased
  const [statusReleaseFilter, setStatusReleaseFilter] = useState(new Set(['Unreleased']));
  // Sub-view: 'releases' | 'cab'
  const [subView, setSubView] = useState('releases');
  // Sistemas Alterados loaded for CAB view
  const [sistemasCAB, setSistemasCAB] = useState([]);

  useEffect(() => {
    const q = query(collection(db, 'sistemas_alterados'), orderBy('createdAt', 'asc'));
    return onSnapshot(q, snap => setSistemasCAB(snap.docs.map(d => ({ id: d.id, ...d.data() }))), () => {});
  }, []);

  useEffect(() => {
    return subscribeToReleases(list => {
      setReleases(list);
      // Auto-select first release if none selected
      setSelectedRelease(prev => {
        if (prev) return prev;
        return list[0]?.id || null;
      });
    });
  }, []);

  const handleDelete = async (id) => {
    if (!window.confirm('Excluir esta release?')) return;
    try { await deleteRelease(id); } catch (e) { console.error(e); }
  };

  // Apply statusRelease filter to the list; "all" (empty set) shows all
  const filteredReleases = (statusReleaseFilter.size > 0
    ? releases.filter(r => statusReleaseFilter.has(r.statusRelease || 'Unreleased'))
    : releases
  ).slice().sort((a, b) => {
    const da = a.dataAlvo || '9999-99-99';
    const db = b.dataAlvo || '9999-99-99';
    return da < db ? -1 : da > db ? 1 : 0;
  });

  const selected = releases.find(r => r.id === selectedRelease) || null;
  const calendarReleases = selected ? [selected] : releases;
  // Tickets vinculados ao pacote selecionado, filtrados por squad se necessário
  const allReleaseTickets = selected
    ? tickets.filter(t => t.pacote && t.pacote === selected.nome)
    : [];
  const releaseTickets = squadFilter.size > 0
    ? allReleaseTickets.filter(t => squadFilter.has(t._resolvedSquad || t.squadPrincipal || ''))
    : allReleaseTickets;
  // Available squads from the package tickets
  const squadsInRelease = [...new Set(allReleaseTickets.map(t => t._resolvedSquad || t.squadPrincipal).filter(Boolean))].sort();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* ── Section header ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Package size={18} color="var(--indigo-11)" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--gray-12)' }}>
            Gestão de Release
          </h3>
          {releases.length > 0 && (
            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: 'rgba(99,102,241,0.15)', color: 'var(--indigo-11)', border: '1px solid rgba(99,102,241,0.3)' }}>
              {releases.length}
            </span>
          )}
        </div>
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
      </div>

      {/* ── CONTROLE CAB view ── */}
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
          const afetados = t.sistemasAfetados;
          if (Array.isArray(afetados) && afetados.length > 0) {
            // Array of objects {id, nome} or strings
            return afetados.some(s => {
              const name = (typeof s === 'object' && s !== null) ? (s.nome || '') : String(s || '');
              return name.trim().toLowerCase() === sisNome.trim().toLowerCase();
            });
          }
          // Fallback: sistemasImpactados (comma-separated string)
          const impactados = t.sistemasImpactados || '';
          if (impactados) {
            return String(impactados).split(',').map(s => s.trim()).some(s => s.toLowerCase() === sisNome.trim().toLowerCase());
          }
          return false;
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
                              <tr key={t.id || t.issueKey} style={{ background: ti % 2 === 0 ? undefined : 'var(--gray-1)', cursor: onTicketClick ? 'pointer' : 'default' }}
                                onClick={() => onTicketClick && onTicketClick(t)}
                              >
                                <td style={TD}>
                                  <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 5,
                                    background: t.escopo === 'DEMANDA' ? 'rgba(59,130,246,0.15)' : t.escopo?.includes('FAST') ? 'rgba(245,158,11,0.15)' : 'rgba(168,85,247,0.15)',
                                    color: t.escopo === 'DEMANDA' ? '#3b82f6' : t.escopo?.includes('FAST') ? '#f59e0b' : '#a855f7',
                                    whiteSpace: 'nowrap' }}>{t.escopo || '—'}</span>
                                </td>
                                <td style={{ ...TD, maxWidth: 300, overflow: 'hidden' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                    {(t._resolvedSquad || t.squadPrincipal) && (
                                      <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 6, background: 'rgba(16,185,129,0.12)', color: '#6ee7b7', border: '1px solid rgba(16,185,129,0.3)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                                        {t._resolvedSquad || t.squadPrincipal}
                                      </span>
                                    )}
                                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--indigo-11)', fontFamily: 'monospace', whiteSpace: 'nowrap', flexShrink: 0, textDecoration: onTicketClick ? 'underline' : 'none' }}>{t.issueKey}</span>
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
      {filteredReleases.length === 0 ? (
        <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--gray-9)', fontSize: 13 }}>
          {releases.length === 0 ? <>Nenhuma release cadastrada. Clique em <strong>Nova Release</strong> para começar.</> : 'Nenhuma release para o filtro selecionado.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {filteredReleases.map(rel => {
            const isSelected = rel.id === selectedRelease;
            const janelaCount = (rel.janelas || []).length;
            return (
              <div
                key={rel.id}
                onClick={() => setSelectedRelease(isSelected ? null : rel.id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px',
                  borderRadius: 10, cursor: 'pointer', flexWrap: 'wrap',
                  border: isSelected ? '1px solid rgba(99,102,241,0.6)' : '1px solid var(--gray-5)',
                  background: isSelected ? 'rgba(99,102,241,0.07)' : 'var(--gray-2)',
                  transition: 'all 0.12s',
                }}
              >
                <Package size={15} color={isSelected ? 'var(--indigo-11)' : 'var(--gray-9)'} style={{ flexShrink: 0 }} />
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--gray-12)', marginRight: 4 }}>
                  {rel.nome}
                </span>
                <ReleaseStatusBadge
                  releaseId={rel.id}
                  status={rel.statusRelease || 'Unreleased'}
                  onClick={e => setStatusDropAnchor(d => d?.releaseId === rel.id ? null : { el: e.currentTarget, releaseId: rel.id, currentStatus: rel.statusRelease || 'Unreleased' })}
                />
                <AmbienteBadge ambiente={rel.ambiente} />
                <TipoBadge tipo={rel.tipo} />
                {rel.dataAlvo && (
                  <span style={{ fontSize: 11, color: 'var(--gray-9)', whiteSpace: 'nowrap' }}>
                    🎯 {fmtBr(rel.dataAlvo)}
                  </span>
                )}
                {rel.changeTicket && (
                  <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 8, whiteSpace: 'nowrap', background: 'rgba(99,102,241,0.1)', color: 'var(--indigo-11)', border: '1px solid rgba(99,102,241,0.3)' }}>
                    🔗 {rel.changeTicket}
                  </span>
                )}
                {/* Janelas chips — inline with other badges */}
                {(rel.janelas || [])
                  .slice()
                  .sort((a, b) => (a.data > b.data ? 1 : -1))
                  .map((j, i) => {
                    const isDeploy = j.tipo === 'deploy';
                    const color = isDeploy ? '#22d3ee' : '#fb923c';
                    const bg = isDeploy ? 'rgba(34,211,238,0.10)' : 'rgba(251,146,60,0.10)';
                    const border = isDeploy ? 'rgba(34,211,238,0.3)' : 'rgba(251,146,60,0.3)';
                    const p = j.data ? j.data.split('-') : [];
                    const dateFmt = p.length === 3 ? `${p[2]}/${p[1]}` : j.data;
                    return (
                      <span
                        key={j.id || i}
                        title={`${isDeploy ? 'Deploy' : 'CAB'}${j.hora ? ' · ' + j.hora : ''}${j.descricao ? ' — ' + j.descricao : ''}`}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 3,
                          fontSize: 10, fontWeight: 700, padding: '2px 7px',
                          borderRadius: 8, whiteSpace: 'nowrap',
                          background: bg, color, border: `1px solid ${border}`,
                          flexShrink: 0,
                        }}
                      >
                        {isDeploy ? '🚀' : '📋'} {dateFmt}{j.hora ? ` ${j.hora}` : ''}
                      </span>
                    );
                  })}
                {/* Spacer pushes action buttons to the right */}
                <span style={{ flex: 1 }} />
                {/* Escopo counters — right-aligned before action buttons */}
                {(() => {
                  const pkgTickets = tickets.filter(t => t.pacote && t.pacote === rel.nome);
                  if (pkgTickets.length === 0) return null;
                  const counts = {};
                  pkgTickets.forEach(t => {
                    const esc = String(t.escopo || '').trim().toUpperCase();
                    if (esc) counts[esc] = (counts[esc] || 0) + 1;
                  });
                  const ESCOPO_COLORS = { 'DEMANDA': '#3b82f6', 'DEMANDA FAST': '#f59e0b', 'CATALOGO': '#a855f7' };
                  return Object.entries(counts).map(([esc, cnt]) => {
                    const col = ESCOPO_COLORS[esc] || '#6b7280';
                    const label = esc === 'DEMANDA FAST' ? 'DEM. FAST' : esc === 'DEMANDA' ? 'DEMANDA' : esc;
                    return (
                      <span key={esc} style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 8, whiteSpace: 'nowrap', background: `${col}18`, color: col, border: `1px solid ${col}44`, flexShrink: 0 }}>
                        {cnt} {label}
                      </span>
                    );
                  });
                })()}
                {(rel.statusRelease || 'Unreleased') === 'Unreleased' && (
                  <button
                    type="button"
                    title="Editar release"
                    onClick={e => { e.stopPropagation(); setEditReleaseFor(rel); }}
                    style={{ background: 'none', border: '1px solid var(--indigo-6)', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', color: 'var(--indigo-11)', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, flexShrink: 0 }}
                  >
                    <Edit2 size={11} /> Editar
                  </button>
                )}
                <button
                  type="button"
                  title="Adicionar janela/CAB"
                  onClick={e => { e.stopPropagation(); setAddJanelaFor(rel); }}
                  style={{ background: 'none', border: '1px solid var(--gray-5)', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', color: 'var(--gray-10)', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, flexShrink: 0 }}
                >
                  <Plus size={11} /> Janela
                </button>
                <button
                  type="button"
                  title="Excluir release"
                  onClick={e => { e.stopPropagation(); handleDelete(rel.id); }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red-9)', padding: 4, display: 'flex', alignItems: 'center', flexShrink: 0 }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Calendar + Tickets section ── */}
      {releases.length > 0 && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, paddingBottom: 8, borderBottom: '1px solid var(--gray-5)' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-10)', letterSpacing: '0.05em' }}>
              CALENDÁRIO DE JANELAS E CABs
            </span>
            {selected && (
              <span style={{ fontSize: 11, color: 'var(--indigo-11)', fontWeight: 600 }}>
                — {selected.nome}
              </span>
            )}
            {!selected && (
              <span style={{ fontSize: 11, color: 'var(--gray-9)' }}>
                (selecione uma release acima para filtrar)
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {/* Calendar */}
            <ReleaseCalendar releases={calendarReleases} />

            {/* Tickets do pacote selecionado */}
            {selected && (
              <div style={{ flex: 1, minWidth: 280 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', letterSpacing: '0.06em', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  TICKETS DO PACOTE
                  <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 8, background: 'rgba(99,102,241,0.15)', color: 'var(--indigo-11)', border: '1px solid rgba(99,102,241,0.3)' }}>
                    {releaseTickets.length}{squadFilter.size > 0 ? ` / ${allReleaseTickets.length}` : ''}
                  </span>
                  {/* Squad filter chips */}
                  {squadsInRelease.length > 1 && squadsInRelease.map(sq => {
                    const active = squadFilter.has(sq);
                    return (
                      <button key={sq} type="button"
                        onClick={() => setSquadFilter(p => { const n = new Set(p); active ? n.delete(sq) : n.add(sq); return n; })}
                        style={{ fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 5, cursor: 'pointer', border: active ? '1px solid rgba(16,185,129,0.6)' : '1px solid var(--gray-5)', background: active ? 'rgba(16,185,129,0.15)' : 'var(--gray-3)', color: active ? '#6ee7b7' : 'var(--gray-9)', whiteSpace: 'nowrap' }}>
                        {sq}
                      </button>
                    );
                  })}
                  {squadFilter.size > 0 && (
                    <button type="button" onClick={() => setSquadFilter(new Set())} style={{ fontSize: 9, padding: '1px 6px', borderRadius: 4, border: '1px solid var(--red-6)', background: 'var(--red-3)', color: 'var(--red-10)', cursor: 'pointer' }}>✕</button>
                  )}
                </div>
                {releaseTickets.length === 0 ? (
                  <div style={{ padding: '20px 14px', textAlign: 'center', fontSize: 12, color: 'var(--gray-9)', background: 'var(--gray-2)', border: '1px solid var(--gray-5)', borderRadius: 10 }}>
                    Nenhum ticket com pacote <strong>{selected.nome}</strong>.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 460, overflowY: 'auto' }}>
                    {releaseTickets.map(t => {
                      const pct = t.percentualConclusao != null ? Number(t.percentualConclusao) : null;
                      const pctColor = pct == null ? '#6b7280' : pct >= 100 ? '#4ade80' : pct >= 75 ? '#22d3ee' : pct >= 40 ? '#fbbf24' : '#f87171';
                      return (
                        <div key={t.issueKey || t.id} style={{
                          padding: '8px 12px', borderRadius: 8,
                          background: 'var(--gray-2)', border: '1px solid var(--gray-5)',
                          display: 'flex', flexDirection: 'column', gap: 4,
                          cursor: onTicketClick ? 'pointer' : 'default',
                        }}
                          onClick={() => onTicketClick && onTicketClick(t)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--indigo-11)', fontFamily: 'monospace', flexShrink: 0, textDecoration: onTicketClick ? 'underline' : 'none', cursor: onTicketClick ? 'pointer' : 'default' }}>
                              {t.issueKey}
                            </span>
                            {t.status && (
                              <span style={{ fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 6, background: 'var(--gray-4)', color: 'var(--gray-10)', whiteSpace: 'nowrap' }}>
                                {t.status}
                              </span>
                            )}
                            {(t._resolvedSquad || t.squadPrincipal) && (
                              <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 6, background: 'rgba(16,185,129,0.12)', color: '#6ee7b7', border: '1px solid rgba(16,185,129,0.3)', whiteSpace: 'nowrap' }}>
                                {t._resolvedSquad || t.squadPrincipal}
                              </span>
                            )}
                            {pct != null && (
                              <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 6, background: `${pctColor}18`, color: pctColor, border: `1px solid ${pctColor}44`, marginLeft: 'auto', flexShrink: 0 }}>
                                {pct}%
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--gray-11)', lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {t.summary}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Sistemas Alterados ── */}
      <SistemasAlteradosSection />
      </>}

      {/* ── Status dropdown ── */}
      {statusDropAnchor && (
        <ReleaseStatusDropdown
          releaseId={statusDropAnchor.releaseId}
          currentStatus={statusDropAnchor.currentStatus}
          anchorEl={statusDropAnchor.el}
          onClose={() => setStatusDropAnchor(null)}
        />
      )}

      {/* ── Modals ── */}
      {showNewRelease && <NewReleaseModal onClose={() => setShowNewRelease(false)} />}
      {editReleaseFor && (
        <EditReleaseModal
          release={editReleaseFor}
          onClose={() => setEditReleaseFor(null)}
        />
      )}
      {addJanelaFor && (
        <AddJanelaModal
          release={addJanelaFor}
          onClose={() => setAddJanelaFor(null)}
        />
      )}
    </div>
  );
}
