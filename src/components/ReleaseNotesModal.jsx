import React, { useState, useMemo } from 'react';
import { X, Rocket, Star, Wrench, Bug, ChevronDown, ChevronRight } from 'lucide-react';
import rawChangelog from '../../versionamento.md?raw';

// ── Parse versionamento.md ────────────────────────────────────────
function parseChangelog(raw) {
  const lines = raw.split('\n');
  const versions = [];
  let current = null;

  for (const line of lines) {
    const verMatch = line.match(/^##\s+(v[\d.]+)/);
    if (verMatch) {
      if (current) versions.push(current);
      current = { version: verMatch[1], items: [] };
      continue;
    }
    if (current && line.trim().startsWith('-')) {
      const text = line.replace(/^[-*]\s*/, '').trim();
      if (text) current.items.push(text);
    }
  }
  if (current) versions.push(current);
  return versions;
}

// ── Classify a single changelog item ─────────────────────────────
function classifyItem(text) {
  const t = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (
    t.includes('corri') || t.includes('corre') || t.includes('fix') ||
    t.includes('ajust') || t.includes('resolve') || t.includes('bug') ||
    t.includes('erro') || t.includes('issue')
  ) return 'fix';
  if (
    t.includes('nova ') || t.includes('novo ') || t.includes('novas ') ||
    t.includes('novos ') || t.includes('cria ') || t.includes('cria:') ||
    t.includes('adiciona ') || t.includes('inclui ') || t.includes('introduz') ||
    t.includes('implementa') || t.includes('suporte a') || t.includes('campo ')
  ) return 'new';
  return 'improvement';
}

const CLASS_META = {
  new:         { label: 'Nova Funcionalidade', icon: Star,   color: '#4ade80', bg: 'rgba(74,222,128,0.1)',  border: 'rgba(74,222,128,0.3)'  },
  improvement: { label: 'Melhoria',            icon: Wrench, color: '#38bdf8', bg: 'rgba(56,189,248,0.1)', border: 'rgba(56,189,248,0.3)' },
  fix:         { label: 'Correção',            icon: Bug,    color: '#f87171', bg: 'rgba(248,113,113,0.1)', border: 'rgba(248,113,113,0.3)' },
};

// ── Version card ─────────────────────────────────────────────────
function VersionCard({ version, items, isLatest, defaultOpen }) {
  const [open, setOpen] = useState(defaultOpen);

  const classified = useMemo(() => {
    const groups = { new: [], improvement: [], fix: [] };
    items.forEach(item => { groups[classifyItem(item)].push(item); });
    return groups;
  }, [items]);

  const totalCount = items.length;

  return (
    <div style={{
      borderRadius: 10,
      border: `1px solid ${isLatest ? 'rgba(99,102,241,0.5)' : 'var(--gray-5)'}`,
      background: isLatest ? 'rgba(99,102,241,0.04)' : 'var(--gray-2)',
      overflow: 'hidden',
    }}>
      {/* Header */}
      <button type="button" onClick={() => setOpen(v => !v)} style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 10,
        padding: '10px 14px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left',
      }}>
        <span style={{ fontSize: 14, fontWeight: 800, color: isLatest ? 'var(--indigo-11)' : 'var(--gray-12)', fontFamily: 'monospace' }}>
          {version}
        </span>
        {isLatest && (
          <span style={{ fontSize: 9, fontWeight: 900, padding: '1px 7px', borderRadius: 8, background: 'var(--indigo-9)', color: '#fff', letterSpacing: '0.06em' }}>
            ATUAL
          </span>
        )}
        {/* Type counters */}
        <div style={{ display: 'flex', gap: 5, marginLeft: 4 }}>
          {(['new', 'improvement', 'fix']).map(type => {
            const cnt = classified[type].length;
            if (!cnt) return null;
            const m = CLASS_META[type];
            const Icon = m.icon;
            return (
              <span key={type} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 8, background: m.bg, color: m.color, border: `1px solid ${m.border}` }}>
                <Icon size={9} /> {cnt}
              </span>
            );
          })}
        </div>
        <span style={{ marginLeft: 'auto', color: 'var(--gray-9)' }}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
      </button>

      {/* Body */}
      {open && (
        <div style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--gray-4)' }}>
          {(['new', 'improvement', 'fix']).map(type => {
            const list = classified[type];
            if (!list.length) return null;
            const m = CLASS_META[type];
            const Icon = m.icon;
            return (
              <div key={type}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 0 4px' }}>
                  <Icon size={12} style={{ color: m.color }} />
                  <span style={{ fontSize: 10, fontWeight: 800, color: m.color, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{m.label}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {list.map((item, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '3px 0' }}>
                      <span style={{ width: 5, height: 5, borderRadius: '50%', background: m.color, flexShrink: 0, marginTop: 5 }} />
                      <span style={{ fontSize: 12, color: 'var(--gray-11)', lineHeight: 1.5 }}>{item}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const DEFAULT_SHOW = 10; // show only the N most recent versions by default

// ── Main modal ────────────────────────────────────────────────────
export default function ReleaseNotesModal({ onClose }) {
  const versions = useMemo(() => parseChangelog(rawChangelog), []);
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [typeFilter, setTypeFilter] = useState(null); // null | 'new' | 'improvement' | 'fix'

  const filtered = useMemo(() => {
    let list = versions;
    // Apply search
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list
        .map(v => ({
          ...v,
          items: v.items.filter(item => item.toLowerCase().includes(q) || v.version.toLowerCase().includes(q)),
        }))
        .filter(v => v.items.length > 0 || v.version.toLowerCase().includes(q));
    }
    // Apply type filter
    if (typeFilter) {
      list = list
        .map(v => ({ ...v, items: v.items.filter(item => classifyItem(item) === typeFilter) }))
        .filter(v => v.items.length > 0);
    }
    return list;
  }, [versions, search, typeFilter]);

  // Limit displayed versions when no search/filter active
  const isSearchActive = !!search.trim() || !!typeFilter;
  const displayed = (isSearchActive || showAll) ? filtered : filtered.slice(0, DEFAULT_SHOW);
  const hasMore = !isSearchActive && !showAll && filtered.length > DEFAULT_SHOW;

  return (
    <div
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
    >
      <div style={{
        background: 'var(--color-panel-solid)', border: '1px solid var(--gray-5)',
        borderRadius: 16, width: '100%', maxWidth: 680, maxHeight: '90vh',
        display: 'flex', flexDirection: 'column',
        boxShadow: '0 24px 64px rgba(0,0,0,0.5)',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '18px 20px', borderBottom: '1px solid var(--gray-4)' }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(99,102,241,0.15)', border: '1px solid rgba(99,102,241,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Rocket size={18} color="var(--indigo-11)" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--gray-12)' }}>Release Notes</h2>
            <p style={{ margin: 0, fontSize: 11, color: 'var(--gray-9)' }}>Histórico de versões · SGT</p>
          </div>
          {/* Legend */}
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
            {Object.entries(CLASS_META).map(([type, m]) => {
              const Icon = m.icon;
              return (
                <span key={type} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 8, background: m.bg, color: m.color, border: `1px solid ${m.border}` }}>
                  <Icon size={10} /> {m.label}
                </span>
              );
            })}
          </div>
          <button onClick={onClose} style={{ background: 'none', border: '1px solid var(--gray-5)', borderRadius: 7, padding: '5px 9px', cursor: 'pointer', color: 'var(--gray-9)', display: 'flex', alignItems: 'center', marginLeft: 8 }}>
            <X size={14} />
          </button>
        </div>

        {/* Search + type filter */}
        <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--gray-4)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input
            value={search}
            onChange={e => { setSearch(e.target.value); setShowAll(false); }}
            placeholder="🔍 Buscar por versão ou funcionalidade..."
            style={{ width: '100%', boxSizing: 'border-box', padding: '7px 12px', borderRadius: 8, border: '1px solid var(--gray-5)', background: 'var(--gray-2)', color: 'var(--gray-12)', fontSize: 13, outline: 'none' }}
          />
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-9)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Filtrar:</span>
            {[null, 'new', 'improvement', 'fix'].map(type => {
              const active = typeFilter === type;
              const m = type ? CLASS_META[type] : null;
              const Icon = m?.icon;
              return (
                <button key={type ?? 'all'} type="button" onClick={() => { setTypeFilter(type); setShowAll(false); }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 8, cursor: 'pointer', border: active ? (m ? `1px solid ${m.border}` : '1px solid var(--indigo-7)') : '1px solid var(--gray-5)', background: active ? (m ? m.bg : 'rgba(99,102,241,0.08)') : 'transparent', color: active ? (m ? m.color : 'var(--indigo-11)') : 'var(--gray-10)', transition: 'all 0.12s' }}>
                  {Icon && <Icon size={9} />}
                  {type ? CLASS_META[type].label : 'Todos'}
                </button>
              );
            })}
            {(search.trim() || typeFilter) && (
              <button type="button" onClick={() => { setSearch(''); setTypeFilter(null); setShowAll(false); }}
                style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 6, border: '1px solid var(--red-6)', background: 'transparent', color: 'var(--red-10)', cursor: 'pointer' }}>
                ✕ Limpar
              </button>
            )}
          </div>
        </div>

        {/* Versions list */}
        <div style={{ overflowY: 'auto', flex: 1, padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {displayed.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--gray-9)', fontSize: 13 }}>
              Nenhuma versão encontrada.
            </div>
          ) : (
            <>
              {displayed.map((v, i) => (
                <VersionCard
                  key={v.version}
                  version={v.version}
                  items={v.items}
                  isLatest={i === 0 && !isSearchActive}
                  defaultOpen={i === 0}
                />
              ))}
              {hasMore && (
                <button type="button" onClick={() => setShowAll(true)}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: '1px dashed var(--gray-5)', background: 'transparent', color: 'var(--gray-9)', fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, transition: 'all 0.15s' }}
                  onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--indigo-7)'}
                  onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--gray-5)'}
                >
                  <ChevronDown size={14} />
                  Ver {filtered.length - DEFAULT_SHOW} versões anteriores (v{filtered[DEFAULT_SHOW]?.version} e mais antigas)
                </button>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '10px 20px', borderTop: '1px solid var(--gray-4)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 11, color: 'var(--gray-8)' }}>
            {isSearchActive ? `${filtered.length} de ${versions.length} versões` : `${displayed.length} de ${versions.length} versões`} · {versions.reduce((s, v) => s + v.items.length, 0)} mudanças
          </span>
          <button onClick={onClose} style={{ padding: '6px 18px', borderRadius: 8, border: '1px solid var(--gray-5)', background: 'var(--gray-3)', color: 'var(--gray-11)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
