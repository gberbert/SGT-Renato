import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';

/**
 * GrupoSolucionadorPicker
 * Multi-select dropdown for grupos, grouped by contratoNome with expand/collapse.
 *
 * Props:
 *   options:   Array<{ id: string, nome: string, contratoNome?: string }>
 *   selected:  Set<string>  (of option.id)
 *   onChange:  (Set<string>) => void
 *   label?:    string
 */
export default function GrupoSolucionadorPicker({ options = [], selected, onChange, label = 'Grupo Solucionador' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expandedContratos, setExpandedContratos] = useState(() => new Set());
  const ref = useRef(null);
  const triggerRef = useRef(null);
  const [dropPos, setDropPos] = useState({ top: 0, left: 0 });

  // Close on outside click
  useEffect(() => {
    const handler = e => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Clear query on close
  useEffect(() => { if (!open) setQuery(''); }, [open]);

  const handleOpen = () => {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setDropPos({
        top: rect.bottom + window.scrollY + 4,
        left: rect.left + window.scrollX,
      });
    }
    setOpen(v => !v);
  };

  // Group options by contratoNome
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map(); // contratoNome → [option, ...]

    for (const opt of options) {
      const contrato = opt.contratoNome || '(Sem contrato)';
      // Filter by query (search in grupo name or contrato name)
      if (q && !opt.nome.toLowerCase().includes(q) && !contrato.toLowerCase().includes(q)) continue;
      if (!map.has(contrato)) map.set(contrato, []);
      map.get(contrato).push(opt);
    }

    // Sort: contratos alphabetically (sem contrato last), grupos within alphabetically
    const entries = [...map.entries()].sort(([a], [b]) => {
      if (a === '(Sem contrato)') return 1;
      if (b === '(Sem contrato)') return -1;
      return a.localeCompare(b, 'pt-BR');
    });

    return entries.map(([contrato, grupos]) => ({
      contrato,
      grupos: grupos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    }));
  }, [options, query]);

  // Expand all contract sections when searching
  useEffect(() => {
    if (query.trim()) {
      setExpandedContratos(new Set(groups.map(g => g.contrato)));
    }
  }, [query, groups]);

  const toggleContrato = (contrato) => {
    setExpandedContratos(prev => {
      const next = new Set(prev);
      if (next.has(contrato)) next.delete(contrato);
      else next.add(contrato);
      return next;
    });
  };

  const toggleOption = (id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };

  const toggleContratAll = (grupos) => {
    const ids = grupos.map(g => g.id);
    const allSelected = ids.every(id => selected.has(id));
    const next = new Set(selected);
    if (allSelected) {
      ids.forEach(id => next.delete(id));
    } else {
      ids.forEach(id => next.add(id));
    }
    onChange(next);
  };

  const clearAll = () => onChange(new Set());

  const selectedCount = selected.size;

  const triggerLabel = selectedCount === 0
    ? 'Todos'
    : selectedCount === 1
      ? [...selected][0]
      : `${selectedCount} grupos`;

  const isActive = selectedCount > 0;

  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      {label && (
        <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.07em', marginBottom: 3, textTransform: 'uppercase' }}>
          {label}
        </div>
      )}
      <button
        ref={triggerRef}
        type="button"
        onClick={handleOpen}
        style={{
          display: 'flex', alignItems: 'center', gap: 5,
          fontSize: 12, fontWeight: isActive ? 700 : 400,
          padding: '5px 10px', borderRadius: 8, cursor: 'pointer',
          border: isActive ? '1px solid rgba(99,102,241,0.6)' : '1px solid rgba(255,255,255,0.15)',
          background: isActive ? 'rgba(99,102,241,0.15)' : 'rgba(255,255,255,0.07)',
          color: isActive ? '#a5b4fc' : 'rgba(255,255,255,0.75)',
          minWidth: 130, maxWidth: 200, whiteSpace: 'nowrap', overflow: 'hidden',
          transition: 'all 0.15s',
        }}
      >
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'left' }}>
          {triggerLabel}
        </span>
        {selectedCount > 0 && (
          <span style={{
            fontSize: 10, fontWeight: 800, padding: '1px 5px', borderRadius: 99,
            background: 'var(--indigo-9)', color: '#fff', flexShrink: 0, lineHeight: 1.4,
          }}>
            {selectedCount}
          </span>
        )}
        <ChevronDown size={11} style={{ flexShrink: 0, opacity: 0.6 }} />
      </button>

      {open && (
        <div style={{
          position: 'fixed',
          top: dropPos.top,
          left: dropPos.left,
          zIndex: 9999,
          background: 'var(--color-panel-solid)',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 10,
          boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
          width: 320,
          maxHeight: 480,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}>
          {/* Search */}
          <div style={{ padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Search size={12} style={{ color: 'rgba(255,255,255,0.4)', flexShrink: 0 }} />
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Buscar grupo ou contrato..."
              style={{
                flex: 1, fontSize: 12, background: 'none', border: 'none', outline: 'none',
                color: 'var(--gray-12)',
              }}
            />
          </div>

          {/* Toolbar: select all / clear */}
          <div style={{ padding: '5px 10px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => {
                const allIds = groups.flatMap(g => g.grupos.map(o => o.id));
                const allSelected = allIds.length > 0 && allIds.every(id => selected.has(id));
                const next = new Set(selected);
                if (allSelected) {
                  allIds.forEach(id => next.delete(id));
                } else {
                  allIds.forEach(id => next.add(id));
                }
                onChange(next);
              }}
              style={{ fontSize: 11, background: 'none', border: 'none', cursor: 'pointer', color: '#a5b4fc', padding: 0, fontWeight: 600 }}
            >
              {groups.flatMap(g => g.grupos).every(o => selected.has(o.id)) && groups.length > 0
                ? 'Desmarcar todos'
                : 'Selecionar todos'}
              {query.trim() ? ` (${groups.flatMap(g => g.grupos).length})` : ''}
            </button>
            {selectedCount > 0 && (
              <>
                <span style={{ color: 'rgba(255,255,255,0.15)' }}>|</span>
                <button
                  type="button"
                  onClick={clearAll}
                  style={{ fontSize: 11, background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.4)', padding: 0 }}
                >
                  Limpar ({selectedCount})
                </button>
              </>
            )}
          </div>

          {/* Groups */}
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {groups.length === 0 ? (
              <div style={{ padding: '12px 14px', fontSize: 12, color: 'rgba(255,255,255,0.4)', textAlign: 'center' }}>
                Nenhum grupo encontrado
              </div>
            ) : groups.map(({ contrato, grupos }) => {
              const isExpanded = expandedContratos.has(contrato);
              const contratoSelected = grupos.filter(g => selected.has(g.id)).length;
              const allContratoSelected = contratoSelected === grupos.length;
              const someContratoSelected = contratoSelected > 0 && !allContratoSelected;

              return (
                <div key={contrato}>
                  {/* Contrato header */}
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    padding: '7px 10px',
                    background: 'rgba(255,255,255,0.04)',
                    borderBottom: '1px solid rgba(255,255,255,0.05)',
                    cursor: 'pointer',
                    userSelect: 'none',
                    position: 'sticky',
                    top: 0,
                    zIndex: 1,
                  }}>
                    {/* Expand/collapse arrow */}
                    <button
                      type="button"
                      onClick={() => toggleContrato(contrato)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', color: 'rgba(255,255,255,0.5)', flexShrink: 0 }}
                    >
                      {isExpanded
                        ? <ChevronDown size={13} />
                        : <ChevronRight size={13} />}
                    </button>

                    {/* Contrato select-all checkbox */}
                    <input
                      type="checkbox"
                      checked={allContratoSelected}
                      ref={el => { if (el) el.indeterminate = someContratoSelected; }}
                      onChange={() => toggleContratAll(grupos)}
                      style={{ accentColor: '#6366f1', width: 13, height: 13, flexShrink: 0, cursor: 'pointer' }}
                      onClick={e => e.stopPropagation()}
                    />

                    {/* Contrato name + count */}
                    <span
                      onClick={() => toggleContrato(contrato)}
                      style={{ flex: 1, fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.75)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={contrato}
                    >
                      📋 {contrato}
                    </span>
                    <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)', flexShrink: 0 }}>
                      {contratoSelected > 0 ? `${contratoSelected}/` : ''}{grupos.length}
                    </span>
                  </div>

                  {/* Grupo items */}
                  {isExpanded && grupos.map(opt => {
                    const isSel = selected.has(opt.id);
                    return (
                      <label
                        key={opt.id}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 8,
                          padding: '5px 10px 5px 28px',
                          cursor: 'pointer', fontSize: 12,
                          background: isSel ? 'rgba(99,102,241,0.08)' : 'transparent',
                          borderBottom: '1px solid rgba(255,255,255,0.03)',
                          transition: 'background 0.1s',
                        }}
                        onMouseEnter={e => { if (!isSel) e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; }}
                        onMouseLeave={e => { if (!isSel) e.currentTarget.style.background = 'transparent'; }}
                      >
                        <input
                          type="checkbox"
                          checked={isSel}
                          onChange={() => toggleOption(opt.id)}
                          style={{ accentColor: '#6366f1', width: 13, height: 13, flexShrink: 0 }}
                        />
                        <span style={{ color: isSel ? '#a5b4fc' : 'rgba(255,255,255,0.75)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                          {opt.nome}
                        </span>
                      </label>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
