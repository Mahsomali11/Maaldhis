import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Package, X } from 'lucide-react';
import type { Category, Item } from '@/types';

interface ItemNameTypeaheadInputProps {
  value: string;
  onChange: (value: string) => void;
  items: Item[];
  categories?: Category[];
  excludeItemId?: string | null;
  disabled?: boolean;
  placeholder?: string;
  required?: boolean;
  className?: string;
  dropdownZIndexClass?: string;
}

const MAX_SUGGESTIONS = 12;

/**
 * Live typeahead input for Item Name in Add Product / Quick Add Product modals.
 * Surfaces existing matching products in the active store with Code/SKU, Category,
 * stock Qty, and an "Already in Stock" indicator without altering submit behavior.
 */
export function ItemNameTypeaheadInput({
  value,
  onChange,
  items,
  categories = [],
  excludeItemId = null,
  disabled = false,
  placeholder,
  required = false,
  className = 'w-full px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all',
  dropdownZIndexClass = 'z-50',
}: ItemNameTypeaheadInputProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dismissed, setDismissed] = useState(false);

  const categoriesById = useMemo(() => {
    const map = new Map<string, Category>();
    for (const c of categories) {
      if (c?.id) map.set(c.id, c);
    }
    return map;
  }, [categories]);

  const matches = useMemo(() => {
    if (disabled) return [];
    const q = value.trim().toLowerCase();
    if (!q) return [];

    const prefixMatches: Item[] = [];
    const containsMatches: Item[] = [];

    for (const item of items) {
      if (!item || (excludeItemId && item.id === excludeItemId)) continue;
      const nameLower = (item.name || '').trim().toLowerCase();
      if (!nameLower) continue;

      if (nameLower.startsWith(q)) {
        prefixMatches.push(item);
      } else if (nameLower.includes(q)) {
        containsMatches.push(item);
      }
    }

    const byName = (a: Item, b: Item) => (a.name || '').localeCompare(b.name || '');
    prefixMatches.sort(byName);
    containsMatches.sort(byName);

    return [...prefixMatches, ...containsMatches].slice(0, MAX_SUGGESTIONS);
  }, [disabled, items, value, excludeItemId]);

  const isOpen = !disabled && !dismissed && matches.length > 0;

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setDismissed(true);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      setDismissed(true);
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const nextFocused = e.relatedTarget as Node | null;
    if (!containerRef.current?.contains(nextFocused)) {
      setDismissed(true);
    }
  };

  return (
    <div ref={containerRef} className="relative" onBlur={handleBlur}>
      <input
        type="text"
        value={value}
        onChange={(e) => {
          setDismissed(false);
          onChange(e.target.value);
        }}
        onFocus={() => {
          if (value.trim().length > 0) {
            setDismissed(false);
          }
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={className}
        autoComplete="off"
        required={required}
        aria-expanded={isOpen}
        aria-autocomplete="list"
      />

      {isOpen && (
        <div
          role="listbox"
          data-testid="item-name-suggestions"
          className={`absolute left-0 right-0 top-full mt-1.5 ${dropdownZIndexClass} rounded-xl border border-border bg-card shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150`}
        >
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border bg-amber-500/10 text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-1.5 text-[11px] font-bold">
              <AlertCircle size={13} className="shrink-0" />
              <span>Matching items found in store inventory ({matches.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Close suggestions"
              className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
            >
              <X size={13} />
            </button>
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-border/60">
            {matches.map((item) => {
              const qty = Number(item.quantity ?? 0);
              const subName = item.sub_category?.name
                || (item.sub_category_id ? categoriesById.get(item.sub_category_id)?.name : '')
                || '';
              const categoryText = item.category
                ? (subName ? `${item.category} / ${subName}` : item.category)
                : (subName || 'Uncategorized');

              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  onClick={() => setDismissed(true)}
                  className="w-full text-left px-3 py-2.5 hover:bg-muted/60 transition-colors flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Package size={13} className="text-muted-foreground shrink-0" />
                      <span className="text-xs font-bold text-foreground truncate">{item.name}</span>
                      {item.item_code && (
                        <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-mono font-semibold text-muted-foreground">
                          {item.item_code}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground flex-wrap">
                      <span className="truncate">{categoryText}</span>
                      <span>•</span>
                      <span className="font-semibold text-foreground/80">
                        Qty: {qty}
                        {item.base_unit && item.base_unit !== 'Piece' ? ` ${item.base_unit}` : ''}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      qty > 0
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                        : 'bg-muted text-muted-foreground border-border'
                    }`}
                  >
                    {qty > 0 ? 'Already in Stock' : 'In Catalog (0 Qty)'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

