import React, { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, query, orderBy } from 'firebase/firestore';
import { Plus, Edit2, Check, X, Search } from 'lucide-react';

const COL = 'financeiro_gl_accounts';
const th = { padding: '6px 10px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--gray-9)', borderBottom: '2px solid var(--gray-4)', whiteSpace: 'nowrap', background: 'var(--gray-2)', textAlign: 'left' };
const td = { padding: '8px 10px', fontSize: 13, borderBottom: '1px solid var(--gray-3)', whiteSpace: 'nowrap', verticalAlign: 'middle' };
const TIPO_CUSTO_OPTIONS = ['Fixo', 'Variável'];
function fmt(ts) { if (!ts) return '—'; const d = ts?.toDate ? ts.toDate() : ts?.seconds ? new Date(ts.seconds * 1000) : new Date(ts); return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); }
const FIELDS = [
  { key: 'categoriaActualLine', label: 'Categoria Actual Line *', ph: 'Ex: 6100000', flex: '1 1 170px' },
  { key: 'nomeAmigavel', label: 'Nome Amigável', ph: 'Ex: Despesas com Pessoal', flex: '2 1 220px' },
  { key: 'taxonomia', label: 'Taxonomia', ph: 'Ex: Custo Pessoal', flex: '1 1 160px' },
  { key: 'comentario', label: 'Comentário', ph: 'Observações adicionais', flex: '2 1 220px' },
];
const EMPTY = { categoriaActualLine: '', nomeAmigavel: '', taxonomia: '', comentario: '', tipoCusto: '' };

export default function FinanceiroGLAccounts() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    return onSnapshot(query(collection(db, COL), orderBy('categoriaActualLine', 'asc')),
      s => { setRecords(s.docs.map(d => ({ id: d.id, ...d.data() }))); setLoading(false); },
      () => setLoading(false));
  }, []);

  const filtered = records.filter(r => !search.trim() || r.categoriaActualLine?.toLowerCase().includes(search.toLowerCase()) || r.nomeAmigavel?.toLowerCase().includes(search.toLowerCase()));
  const cancel = () => { setShowForm(false); setEditingId(null); setError(''); };

  const openEdit = r => {
    setEditingId(r.id);
    setForm({ categoriaActualLine: r.categoriaActualLine || '', nomeAmigavel: r.nomeAmigavel || '', taxonomia: r.taxonomia || '', comentario: r.comentario || '', tipoCusto: r.tipoCusto || '' });
    setError('');
    setShowForm(true);
  };

  const handleSave = async e => {
    e.preventDefault();
    if (!form.categoriaActualLine.trim()) { setError('Obrigatório.'); return; }
    setSaving(true); setError('');
    try {
      const by = auth?.currentUser?.displayName || auth?.currentUser?.email || 'Usuário';
      const p = { categoriaActualLine: form.categoriaActualLine.trim(), nomeAmigavel: form.nomeAmigavel.trim(), taxonomia: form.taxonomia.trim(), comentario: form.comentario.trim(), tipoCusto: form.tipoCusto || '', updatedAt: serverTimestamp(), updatedBy: by };
      if (editingId) await updateDoc(doc(db, COL, editingId), p);
      else await addDoc(collection(db, COL), { ...p, createdAt: serverTimestamp(), createdBy: by });
      cancel();
    } catch { setError('Erro ao salvar.'); } finally { setSaving(false); }
  };

  const del = async id => {
    if (!window.confirm('Excluir?')) return;
    setDeleting(id);
    try { await deleteDoc(doc(db, COL, id)); } catch { alert('Erro.'); } finally { setDeleting(null); }
  };

  return (
    <div style={{ background: 'var(--gray-1)', borderRadius: 10, border: '1px solid var(--gray-4)', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid var(--gray-4)', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-12)' }}>📊 Categorias Actual Line — G/L Acct</div>
          <div style={{ fontSize: 11, color: 'var(--gray-9)', marginTop: 2 }}>{records.length} categoria{records.length !== 1 ? 's' : ''} cadastrada{records.length !== 1 ? 's' : ''}</div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <Search size={13} style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--gray-8)' }} />
            <input type="text" placeholder="Pesquisar…" value={search} onChange={e => setSearch(e.target.value)} style={{ paddingLeft: 26, paddingRight: 10, paddingTop: 5, paddingBottom: 5, fontSize: 12, borderRadius: 6, border: '1px solid var(--gray-6)', background: 'var(--gray-2)', color: 'var(--gray-12)', outline: 'none', width: 180 }} />
          </div>
          <button onClick={() => { setEditingId(null); setForm(EMPTY); setError(''); setShowForm(true); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 14px', borderRadius: 7, fontSize: 12, fontWeight: 700, border: 'none', background: 'var(--indigo-9)', color: 'white', cursor: 'pointer' }}>
            <Plus size={14} /> Nova Categoria
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSave} style={{ padding: '14px 16px', background: 'var(--indigo-2)', borderBottom: '1px solid var(--indigo-4)', display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          {FIELDS.map(f => (
            <div key={f.key} style={{ flex: f.flex, minWidth: 150 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--gray-10)', display: 'block', marginBottom: 4 }}>{f.label}</label>
              <input type="text" autoFocus={f.key === 'categoriaActualLine'} placeholder={f.ph} value={form[f.key]} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
                style={{ width: '100%', padding: '7px 10px', fontSize: 13, borderRadius: 6, border: `1px solid ${error && f.key === 'categoriaActualLine' ? 'var(--red-7)' : 'var(--indigo-6)'}`, background: 'var(--gray-1)', color: 'var(--gray-12)', outline: 'none', boxSizing: 'border-box' }} />
            </div>
          ))}
          {/* Tipo de Custo */}
          <div style={{ flex: '0 0 130px', minWidth: 120 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--gray-10)', display: 'block', marginBottom: 4 }}>Tipo de Custo</label>
            <select value={form.tipoCusto} onChange={e => setForm(p => ({ ...p, tipoCusto: e.target.value }))}
              style={{ width: '100%', padding: '7px 8px', fontSize: 13, borderRadius: 6, border: '1px solid var(--indigo-6)', background: 'var(--gray-1)', color: form.tipoCusto ? 'var(--gray-12)' : 'var(--gray-8)', outline: 'none', boxSizing: 'border-box', cursor: 'pointer' }}>
              <option value="">— selecione</option>
              {TIPO_CUSTO_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="submit" disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 16px', borderRadius: 7, fontSize: 12, fontWeight: 700, border: 'none', background: 'var(--green-9)', color: 'white', cursor: 'pointer', opacity: saving ? 0.7 : 1 }}>
              <Check size={13} /> {saving ? 'Salvando…' : editingId ? 'Atualizar' : 'Salvar'}
            </button>
            <button type="button" onClick={cancel} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 12px', borderRadius: 7, fontSize: 12, fontWeight: 700, border: '1px solid var(--gray-6)', background: 'var(--gray-3)', color: 'var(--gray-11)', cursor: 'pointer' }}>
              <X size={13} /> Cancelar
            </button>
          </div>
          {error && <div style={{ width: '100%', fontSize: 11, color: 'var(--red-11)' }}>{error}</div>}
        </form>
      )}

      <div style={{ overflowX: 'auto' }}>
        {loading ? <div style={{ padding: 32, textAlign: 'center', color: 'var(--gray-8)' }}>Carregando…</div>
        : filtered.length === 0 ? <div style={{ padding: 32, textAlign: 'center', color: 'var(--gray-8)' }}>{records.length === 0 ? 'Nenhuma categoria cadastrada.' : 'Sem resultados.'}</div>
        : (
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 500 }}>
            <thead><tr>
              <th style={th}>CATEGORIA ACTUAL LINE</th>
              <th style={th}>NOME AMIGÁVEL</th>
              <th style={th}>TAXONOMIA</th>
              <th style={{ ...th, width: 90, textAlign: 'center' }}>TIPO CUSTO</th>
              <th style={th}>COMENTÁRIO</th>
              <th style={{ ...th, width: 140 }}>CRIADO EM</th>
              <th style={{ ...th, width: 80, textAlign: 'right' }}>AÇÕES</th>
            </tr></thead>
            <tbody>
              {filtered.map((r, i) => (
                <tr key={r.id} style={{ background: i % 2 === 0 ? undefined : 'var(--gray-1)' }}>
                  <td style={td}><span style={{ fontSize: 12, fontWeight: 700, fontFamily: 'monospace', color: 'var(--indigo-11)', background: 'var(--indigo-3)', border: '1px solid var(--indigo-6)', padding: '2px 8px', borderRadius: 5 }}>{r.categoriaActualLine || '—'}</span></td>
                  <td style={{ ...td, fontWeight: 500 }}>{r.nomeAmigavel || <span style={{ color: 'var(--gray-7)', fontStyle: 'italic' }}>—</span>}</td>
                  <td style={td}>{r.taxonomia ? <span style={{ fontSize: 11, fontWeight: 600, background: 'var(--violet-3)', color: 'var(--violet-11)', border: '1px solid var(--violet-6)', padding: '1px 7px', borderRadius: 5 }}>{r.taxonomia}</span> : <span style={{ color: 'var(--gray-7)', fontStyle: 'italic' }}>—</span>}</td>
                  <td style={{ ...td, textAlign: 'center' }}>
                    {r.tipoCusto ? (
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '1px 8px', borderRadius: 999, background: r.tipoCusto === 'Fixo' ? 'var(--blue-3)' : 'var(--amber-3)', color: r.tipoCusto === 'Fixo' ? 'var(--blue-11)' : 'var(--amber-11)', border: `1px solid ${r.tipoCusto === 'Fixo' ? 'var(--blue-6)' : 'var(--amber-6)'}`, whiteSpace: 'nowrap' }}>
                        {r.tipoCusto}
                      </span>
                    ) : <span style={{ color: 'var(--gray-7)', fontStyle: 'italic' }}>—</span>}
                  </td>
                  <td style={{ ...td, fontSize: 12, color: 'var(--gray-9)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.comentario || ''}>{r.comentario || <span style={{ color: 'var(--gray-7)', fontStyle: 'italic' }}>—</span>}</td>
                  <td style={{ ...td, fontSize: 11, color: 'var(--gray-8)' }}>{fmt(r.createdAt)}</td>
                  <td style={{ ...td, textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 4 }}>
                      <button onClick={() => openEdit(r)} style={{ padding: '4px 8px', borderRadius: 5, border: '1px solid var(--gray-6)', background: 'var(--gray-2)', color: 'var(--indigo-11)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}><Edit2 size={13} /></button>
                      <button onClick={() => del(r.id)} disabled={deleting === r.id} style={{ padding: '4px 8px', borderRadius: 5, border: '1px solid var(--red-6)', background: 'var(--red-2)', color: 'var(--red-10)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', opacity: deleting === r.id ? 0.6 : 1 }}><X size={13} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
