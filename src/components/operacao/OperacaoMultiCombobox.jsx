import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Flex, Text, Checkbox } from '@radix-ui/themes';
import { ChevronDown, Search } from 'lucide-react';

const OperacaoMultiCombobox = ({
  label,
  placeholder,
  options = [],
  selected,
  onChange,
  formatOption = (item) => item.nome || item.label || item.id,
  formatMeta,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [panelPos, setPanelPos] = useState({ top: 0, left: 0 });
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const searchRef = useRef(null);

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

  // Label format matching Planejamento: "placeholder" when none, "value" when 1, "N selecionado(s)" when many
  const displayLabel = (() => {
    if (selectedCount === 0) return label ? `${label}` : placeholder;
    if (selectedCount === 1) {
      const single = options.find((o) => selected.has(o.id));
      const val = single ? formatOption(single) : [...selected][0];
      return label ? `${label}: ${val}` : val;
    }
    return label ? `${label}: ${selectedCount} sel.` : `${selectedCount} selecionado(s)`;
  })();

  const filteredOptions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return options;
    return options.filter((item) => {
      const labelText = formatOption(item).toLowerCase();
      const metaText = formatMeta ? formatMeta(item).toLowerCase() : '';
      return labelText.includes(query) || metaText.includes(query);
    });
  }, [options, searchQuery, formatOption, formatMeta]);

  const toggle = (id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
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

  const clearAll = () => onChange(new Set());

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
          {options.length > 0 && (
            <div style={{ padding: '5px 10px', borderBottom: '1px solid var(--gray-4)', display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                onClick={toggleSelectAll}
                style={{ fontSize: 11, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--indigo-10)', padding: 0, fontWeight: 600 }}
              >
                {allFilteredSelected ? 'Desmarcar todos' : 'Selecionar todos'}
                {searchQuery.trim() ? ` (${filteredOptions.length})` : ''}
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

          {/* Options */}
          <div style={{ maxHeight: 220, overflowY: 'auto', padding: '3px 0' }}>
            {options.length === 0 ? (
              <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--gray-9)' }}>Nenhuma opção disponível.</div>
            ) : filteredOptions.length === 0 ? (
              <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--gray-9)' }}>Nenhum resultado para "{searchQuery.trim()}".</div>
            ) : filteredOptions.map((item) => (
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
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default OperacaoMultiCombobox;
