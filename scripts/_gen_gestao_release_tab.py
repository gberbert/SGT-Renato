#!/usr/bin/env python3
content = r"""import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Package, Pencil, Save, X, Layers } from 'lucide-react';
import { subscribeToReleases, deleteRelease } from '../services/releaseService';
import { NewReleaseModal, AddJanelaModal } from './GestaoReleaseModals';
import ReleaseCalendar from './GestaoReleaseCalendar';
import { db } from '../firebase';
import { collection, query, orderBy, onSnapshot, addDoc, updateDoc, deleteDoc, doc, getDocs, serverTimestamp } from 'firebase/firestore';

const SISTEMAS_COL = 'sistemas_alterados';
const CATEGORIAS = ['Modernizado', 'Legado'];

function catStyle(cat) {
  return cat === 'Modernizado'
    ? { color: '#22d3ee', bg: 'rgba(34,211,238,0.1)', border: 'rgba(34,211,238,0.35)' }
    : { color: '#fb923c', bg: 'rgba(251,146,60,0.1)', border: 'rgba(251,146,60,0.35)' };
}

function SistemasAlteradosSection() {
  const [sistemas, setSistemas] = useState([]);
  const [squads, setSquads] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ nome: '', categoria: 'Modernizado', squadId: '', squadNome: '' });
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    const q = query(collection(db, SISTEMAS_COL), orderBy('createdAt', 'asc'));
    return onSnapshot(q, snap => setSistemas(snap.docs.map(d => ({ id: d.id, ...d.data() }))), () => {});
  }, []);

  useEffect(() => {
    getDocs(query(collection(db, 'squads'), orderBy('createdAt', 'desc')))
      .then(snap => setSquads(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
  }, []);

  const startNew = () => { setForm({ nome: '', categoria: 'Modernizado', squadId: '', squadNome: '' }); setEditingId('new'); };
  const startEdit = s => { setForm({ nome: s.nome || '', categoria: s.categoria || 'Modernizado', squadId: s.squadId || '', squadNome: s.squadNome || '' }); setEditingId(s.id); };
  const cancel = () => { setEditingId(null); setForm({ nome: '', categoria: 'Modernizado', squadId: '', squadNome: '' }); };
  const handleSquadChange = e => { const sq = squads.find(s => s.id === e.target.value); setForm(p => ({ ...p, squadId: e.target.value, squadNome: sq?.name || '' })); };

  const handleSave = async () => {
    if (!form.nome.trim()) return;
    setSaving(true);
    try {
      const payload = { nome: form.nome.trim(), categoria: form.categoria, squadId: form.squadId, squadNome: form.squadNome };
      if (editingId === 'new') { await addDoc(collection(db, SISTEMAS_COL), { ...payload, createdAt: serverTimestamp() }); }
      else { await updateDoc(doc(db, SISTEMAS_COL, editingId), { ...payload, updatedAt: serverTimestamp() }); }
      cancel();
    } catch { } finally { setSaving(false); }
  };

  const handleDelete = async id => {
    if (!window.confirm('Excluir este sistema?')) return;
    setDeletingId(id);
    try { await deleteDoc(doc(db, SISTEMAS_COL, id)); } catch { } finally { setDeletingId(null); }
  };

  const inp = { padding: '5px 9px', borderRadius: 6, border: '1px solid var(--gray-6)', background: 'var(--gray-1)', color: 'var(--gray-12)', fontSize: 12, outline: 'none' };

  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid var(--gray-5)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Layers size={14} color="var(--indigo-11)" />
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-10)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>Sistemas Alterados</span>
          {sistemas.length > 0 && <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 8, background: 'rgba(99,102,241,0.15)', color: 'var(--indigo-11)', border: '1px solid rgba(99,102,241,0.3)' }}>{sistemas.length}</span>}
        </div>
        {editingId === null && (
          <button type="button" onClick={startNew} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 12px', borderRadius: 7, border: 'none', background: 'var(--indigo-9)', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
            <Plus size={12} /> Novo Sistema
          </button>
        )}
      </div>
      {editingId === 'new' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '10px 12px', borderRadius: 9, background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.3)', marginBottom: 8 }}>
          <input autoFocus value={form.nome} onChange={e => setForm(p => ({ ...p, nome: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') handleSave(); if (e.key === 'Escape') cancel(); }} placeholder="Nome do sistema *" style={{ ...inp, flex: 2, minWidth: 160, border: '1px solid rgba(99,102,241,0.5)', background: 'rgba(99,102,241,0.05)' }} />
          <select value={form.categoria} onChange={e => setForm(p => ({ ...p, categoria: e.target.value }))} style={{ ...inp, minWidth: 130, cursor: 'pointer' }}>
            {CATEGORIAS.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={form.squadId} onChange={handleSquadChange} style={{ ...inp, minWidth: 160, cursor: 'pointer' }}>
            <option value="">— Squad —</option>
            {squads.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button type="button" onClick={handleSave} disabled={saving || !form.nome.trim()} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 14px', borderRadius: 6, border: 'none', background: 'var(--indigo-9)', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', opacity: (!form.nome.trim() || saving) ? 0.6 : 1 }}>
            <Save size={12} /> {saving ? '...' : 'Salvar'}
          </button>
          <button type="button" onClick={cancel} style={{ display: 'flex', alignItems: 'center', padding: '5px 10px', borderRadius: 6, border: '1px solid var(--gray-6)', background: 'var(--gray-3)', color: 'var(--gray-11)', fontSize: 12, cursor: 'pointer' }}>
            <X size={12} />
          </button>
        </div>
      )}
      {sistemas.length === 0 && editingId === null ? (
        <div style={{ padding: '20px 14px', textAlign: 'center', fontSize: 12, color: 'var(--gray-9)', background: 'var(--gray-2)', border: '1px solid var(--gray-5)', borderRadius: 9 }}>
          Nenhum sistema cadastrado. Clique em <strong>Novo Sistema</strong> para comecar.
        </div>
      ) : sistemas.length > 0 ? (
        <div style={{ borderRadius: 9, border: '1px solid var(--gray-5)', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--gray-3)' }}>
                {['NOME', 'CATEGORIA', 'SQUAD', ''].map((h, i) => (
                  <th key={i} style={{ padding: '7px 12px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--gray-9)', textAlign: i === 3 ? 'center' : 'left', borderBottom: '1px solid var(--gray-5)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sistemas.map((s, idx) => {
                const cc = catStyle(s.categoria);
                const isEditing = editingId === s.id;
                return (
                  <tr key={s.id} style={{ borderBottom: idx < sistemas.length - 1 ? '1px solid var(--gray-4)' : 'none', background: isEditing ? 'rgba(99,102,241,0.04)' : idx % 2 !== 0 ? 'var(--gray-1)' : undefined }}>
                    <td style={{ padding: '7px 12px', fontSize: 13, color: 'var(--gray-12)', fontWeight: 600 }}>
                      {isEditing ? <input autoFocus value={form.nome} onChange={e => setForm(p => ({ ...p, nome: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') handleSave(); if (e.key === 'Escape') cancel(); }} style={{ ...inp, width: '100%', border: '1px solid rgba(99,102,241,0.5)' }} /> : (s.nome || '\u2014')}
                    </td>
                    <td style={{ padding: '7px 12px' }}>
                      {isEditing ? (
                        <select value={form.categoria} onChange={e => setForm(p => ({ ...p, categoria: e.target.value }))} style={{ ...inp, cursor: 'pointer' }}>
                          {CATEGORIAS.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                      ) : <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 9px', borderRadius: 7, background: cc.bg, border: `1px solid ${cc.border}`, color: cc.color, whiteSpace: 'nowrap' }}>{s.categoria || '\u2014'}</span>}
                    </td>
                    <td style={{ padding: '7px 12px' }}>
                      {isEditing ? (
                        <select value={form.squadId} onChange={handleSquadChange} style={{ ...inp, cursor: 'pointer' }}>
                          <option value="">— Squad —</option>
                          {squads.map(sq => <option key={sq.id} value={sq.id}>{sq.name}</option>)}
                        </select>
                      ) : s.squadNome ? <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 7, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', color: '#6ee7b7', whiteSpace: 'nowrap' }}>{s.squadNome}</span> : <span style={{ fontSize: 11, color: 'var(--gray-7)' }}>\u2014</span>}
                    </td>
                    <td style={{ padding: '7px 10px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                      {isEditing ? (
                        <div style={{ display: 'flex', gap: 5, justifyContent: 'center' }}>
                          <button type="button" onClick={handleSave} disabled={saving || !form.nome.trim()} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 6, border: 'none', background: 'var(--indigo-9)', color: '#fff', fontSize: 11, fontWeight: 700, cursor: 'pointer', opacity: (!form.nome.trim() || saving) ? 0.6 : 1 }}>
                            <Save size={11} /> {saving ? '...' : 'Ok'}
                          </button>
                          <button type="button" onClick={cancel} style={{ display: 'flex', alignItems: 'center', padding: '4px 7px', borderRadius: 6, border: '1px solid var(--gray-6)', background: 'var(--gray-3)', color: 'var(--gray-11)', fontSize: 11, cursor: 'pointer' }}>
                            <X size={11} />
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                          <button type="button" title="Editar" onClick={() => startEdit(s)} style={{ padding: '4px 7px', borderRadius: 6, border: '1px solid var(--indigo-6)', background: 'var(--indigo-3)', color: 'var(--indigo-11)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                            <Pencil size={12} />
                          </button>
                          <button type="button" title="Excluir" disabled={deletingId === s.id} onClick={() => handleDelete(s.id)} style={{ padding: '4px 7px', borderRadius: 6, border: '1px solid var(--red-6)', background: 'var(--red-3)', color: 'var(--red-10)', cursor: 'pointer', display: 'flex', alignItems: 'center', opacity: deletingId === s.id ? 0.5 : 1 }}>
                            <Trash2 size={12} />
