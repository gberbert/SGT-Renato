import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Flex } from '@radix-ui/themes';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';

/**
 * Multi-select combobox.
 * Accepts either flat `options` or grouped `groups: [{ label, items }]`.
 * When `groups` is provided the panel renders collapsible sections per group.
 */
const OperacaoMultiCombobox = ({
  label,
  placeholder,
  options = [],
  groups,          // [{ label: string, items: option[] }]
  selected,
  onChange,
  formatOption = (item) => item.nome || item.label || item.id,
  formatMeta,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [panelPos, setPanelPos] = useState({ top: 0, left: 0 });
  // collapsedGroups: Set of group labels that are collapsed
  const [collapsedGroups, setCollapsedGroups] = useState(new Set());
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const searchRef = useRef(null);

  // Flatten: when groups provided, derive flat options list from them
  const flatOptions = useMemo(() => {
    if (groups && groups.length > 0) return groups.flatMap((g) => g.items || []);
    return options;
  }, [groups, options]);

  useEffect(() => {
    const onDocClick = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (open) {
      setSearchQuery('');
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [open]);

  const handleOpen = () => {
    if (disabled) return;
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setPanelPos({ top: rect.bottom + window.scrollY + 4, left: rect.left + window.scrollX });
    }
    setOpen((v) => !v);
  };

  const selectedCount = selected?.size || 0;
  const isActive = selectedCount > 0;

  const displayLabel = (() => {
    if (selectedCount === 0) return label ? `${label}` : placeholder;
    if (selectedCount === 1) {
      const single = flatOptions.find((o) => selected.has(o.id));
      const val = single ? formatOption(single) : [...selected][0];
      return label ? `${label}: ${val}` : val;
    }
    return label ? `${label}: ${selectedCount} sel.` : `${selectedCount} selecionado(s)`;
  })();

  const query = searchQuery.trim().toLowerCase();

  const filteredOptions = useMemo(() => {
    if (!query) return flatOptions;
    return flatOptions.filter((item) => {
      const labelText = formatOption(item).toLowerCase();
      const metaText = formatMeta ? formatMeta(item).toLowerCase() : '';
      return labelText.includes(query) || metaText.includes(query);
    });
  }, [flatOptions, query, formatOption, formatMeta]);

  // For grouped mode: filtered groups (hide empty groups when searching)
  const filteredGroups = useMemo(() => {
    if (!groups || !groups.length) return null;
    return groups
      .map((g) => ({
        ...g,
        items: query
          ? (g.items || []).filter((item) => {
              const lbl = formatOption(item).toLowerCase();
              const meta = formatMeta ? formatMeta(item).toLowerCase() : '';
              return lbl.includes(query) || meta.includes(query);
            })
          : (g.items || []),
      }))
      .filter((g) => g.items.length > 0);
  }, [groups, query, formatOption, formatMeta]);

  const toggle = (id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };

  const toggleGroup = (groupLabel) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupLabel)) next.delete(groupLabel); else next.add(groupLabel);
      return next;
    });
  };

  const allFilteredIds = filteredOptions.map((o) => o.id);
  const allFilteredSelected = allFilteredIds.length > 0 && allFilteredIds.every((id) => selected.has(id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      const next = new Set(selected);
      allFilteredIds.forEach((id) => next.delete(id));
      onChange(next);
    } else {
      const next = new Set(selected);
      allFilteredIds.forEach((id) => next.add(id));
      onChange(next);
    }
  };

  const toggleGroupAll = (groupItems) => {
    const ids = groupItems.map((o) => o.id);
    const allSel = ids.every((id) => selected.has(id));
    const next = new Set(selected);
    if (allSel) ids.forEach((id) => next.delete(id));
    else ids.forEach((id) => next.add(id));
    onChange(next);
  };

  const clearAll = () => onChange(new Set());

  const renderOption = (item) => (
    <label
      key={item.id}
      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 12px', cursor: 'pointer', fontSize: 13 }}
      onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--gray-3)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
    >
      <input
        type="checkbox"
        checked={selected.has(item.id)}
        onChange={() => toggle(item.id)}
        style={{ accentColor: 'var(--indigo-9)', width: 13, height: 13, flexShrink: 0 }}
      />
      <Flex direction="column" gap="0" style={{ minWidth: 0 }}>
        <span style={{ fontSize: 13, color: 'var(--gray-12)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{formatOption(item)}</span>
        {formatMeta && (
          <span style={{ fontSize: 11, color: 'var(--gray-9)' }}>{formatMeta(item)}</span>
        )}
      </Flex>
    </label>
  );

  return (
    <div ref={rootRef} className="operacao-combobox" style={{ position: 'relative', flexShrink: 0 }}>
      <button
        ref={triggerRef}
        type="button"
        className={`operacao-combobox-trigger${isActive ? ' is-active' : ''}`}
        onClick={handleOpen}
        aria-expanded={open}
        disabled={disabled}
      >
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {displayLabel}
        </span>
        <ChevronDown size={11} style={{ flexShrink: 0, opacity: 0.6 }} />
      </button>

      {open && (
        <div
          className="operacao-combobox-panel"
          style={{ top: panelPos.top, left: panelPos.left }}
        >
          {/* Search row */}
          <div style={{ padding: '7px 10px 6px', borderBottom: '1px solid var(--gray-4)', display: 'flex', alignItems: 'center', gap: 6, position: 'sticky', top: 0, background: 'var(--color-panel-solid, var(--bg-surface))', zIndex: 1 }}>
            <Search size={12} style={{ color: 'var(--gray-9)', flexShrink: 0 }} />
            <input
              ref={searchRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="Buscar..."
              style={{ flex: 1, fontSize: 12, background: 'none', border: 'none', outline: 'none', color: 'var(--gray-12)' }}
            />
          </div>

          {/* Select all / clear row */}
          {flatOptions.length > 0 && (
            <div style={{ padding: '5px 10px', borderBottom: '1px solid var(--gray-4)', display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                onClick={toggleSelectAll}
                style={{ fontSize: 11, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--indigo-10)', padding: 0, fontWeight: 600 }}
              >
                {allFilteredSelected ? 'Desmarcar todos' : 'Selecionar todos'}
                {query ? ` (${filteredOptions.length})` : ''}
              </button>
              {isActive && (
                <>
                  <span style={{ color: 'var(--gray-6)' }}>|</span>
                  <button
                    type="button"
                    onClick={clearAll}
                    style={{ fontSize: 11, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-9)', padding: 0 }}
                  >
                    Limpar
                  </button>
                </>
              )}
            </div>
          )}

          {/* Options — grouped or flat */}
          <div style={{ maxHeight: 260, overflowY: 'auto', padding: '3px 0' }}>
            {flatOptions.length === 0 ? (
              <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--gray-9)' }}>Nenhuma opção disponível.</div>
            ) : filteredOptions.length === 0 ? (
              <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--gray-9)' }}>Nenhum resultado para "{searchQuery.trim()}".</div>
            ) : filteredGroups ? (
              /* ── Grouped mode ── */
              filteredGroups.map((grp) => {
                const isCollapsed = collapsedGroups.has(grp.label);
                const groupSelectedCount = grp.items.filter((o) => selected.has(o.id)).length;
                const allGroupSel = grp.items.length > 0 && grp.items.every((o) => selected.has(o.id));
                return (
                  <div key={grp.label}>
                    {/* Group header */}
                    <div style={{ display: 'flex', alignItems: 'center', padding: '5px 8px 5px 8px', borderTop: '1px solid var(--gray-4)', background: 'rgba(0,0,0,0.12)', gap: 4 }}>
                      <button
                        type="button"
                        onClick={() => toggleGroup(grp.label)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: 'var(--gray-10)', flexShrink: 0, display: 'flex', alignItems: 'center' }}
                        title={isCollapsed ? 'Expandir' : 'Recolher'}
                      >
                        {isCollapsed
                          ? <ChevronRight size={12} />
                          : <ChevronDown size={12} />}
                      </button>
                      <input
                        type="checkbox"
                        checked={allGroupSel}
                        ref={(el) => { if (el) el.indeterminate = groupSelectedCount > 0 && !allGroupSel; }}
                        onChange={() => toggleGroupAll(grp.items)}
                        style={{ accentColor: 'var(--indigo-9)', width: 12, height: 12, flexShrink: 0 }}
                      />
                      <button
                        type="button"
                        onClick={() => toggleGroup(grp.label)}
                        style={{ flex: 1, background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left' }}
                      >
                        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--gray-11)', letterSpacing: '0.03em', textTransform: 'uppercase' }}>
                          {grp.label}
                        </span>
                        {groupSelectedCount > 0 && (
                          <span style={{ marginLeft: 5, fontSize: 10, fontWeight: 600, color: 'var(--indigo-10)' }}>
                            ({groupSelectedCount}/{grp.items.length})
                          </span>
                        )}
                        {groupSelectedCount === 0 && (
                          <span style={{ marginLeft: 5, fontSize: 10, color: 'var(--gray-8)' }}>
                            {grp.items.length}
                          </span>
                        )}
                      </button>
                    </div>
                    {/* Group items */}
                    {!isCollapsed && grp.items.map((item) => (
                      <label
                        key={item.id}
                        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 12px 4px 28px', cursor: 'pointer', fontSize: 12 }}
                        onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--gray-3)'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                      >
                        <input
                          type="checkbox"
                          checked={selected.has(item.id)}
                          onChange={() => toggle(item.id)}
                          style={{ accentColor: 'var(--indigo-9)', width: 12, height: 12, flexShrink: 0 }}
                        />
                        <span style={{ fontSize: 12, color: 'var(--gray-12)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {formatOption(item)}
                        </span>
                      </label>
                    ))}
                  </div>
                );
              })
            ) : (
              /* ── Flat mode ── */
              filteredOptions.map((item) => renderOption(item))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default OperacaoMultiCombobox;
