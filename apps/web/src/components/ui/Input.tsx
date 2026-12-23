import React, { useState, useRef, useEffect, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';
import './ui.css';
import './elite-select.css';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  icon?: React.ReactNode;
  rightAction?: React.ReactNode;
  onClear?: () => void;
  clearLabel?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, icon, rightAction, onClear, clearLabel = 'Clear', className = '', ...rest }, ref) => {
    const trailing = rightAction ?? (onClear ? (
      <button
        type="button"
        className="input-clear-btn"
        onClick={onClear}
        aria-label={clearLabel}
        title={clearLabel}
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      </button>
    ) : null);

    return (
      <div className="field-group">
        {label && <label className="field-label">{label}</label>}
        <div className="input-wrap">
          {icon && <span className="input-icon">{icon}</span>}
          <input
            ref={ref}
            className={`luxury-input ${icon ? 'has-icon' : ''} ${trailing ? 'has-trailing' : ''} ${error ? 'is-error' : ''} ${className}`}
            {...rest}
          />
          {trailing && <span className="input-trailing">{trailing}</span>}
        </div>
        {error && <span className="field-error">{error}</span>}
      </div>
    );
  }
);

Input.displayName = 'Input';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: SelectOption[];
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
  dir: 'ltr' | 'rtl';
}

const MENU_GAP = 6;
const VIEWPORT_PADDING = 10;
const MAX_MENU_HEIGHT = 280;

export const Select: React.FC<SelectProps> = ({
  label,
  error,
  options,
  value,
  defaultValue,
  onChange,
  disabled,
  required,
  className = '',
  style,
  name,
  id,
  onFocus,
  onBlur,
  tabIndex,
  autoFocus,
  title,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
}) => {
  const reactId = useId();
  const selectId = id ?? `elite-select-${reactId}`;
  const labelId = label ? `${selectId}-label` : undefined;
  const listboxId = `${selectId}-listbox`;

  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(() => {
    if (defaultValue !== undefined) return String(defaultValue);
    return options[0]?.value ?? '';
  });

  const currentValue = isControlled ? String(value) : internalValue;
  const selectedIndex = options.findIndex((o) => o.value === currentValue);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(selectedIndex >= 0 ? selectedIndex : 0);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typeaheadRef = useRef<{ query: string; timer: number | null }>({ query: '', timer: null });

  const computePosition = useCallback((): MenuPosition | null => {
    const trigger = triggerRef.current;
    if (!trigger) return null;

    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Close if trigger scrolled completely out of viewport
    if (rect.bottom < 0 || rect.top > vh) {
      return null;
    }

    const spaceBelow = vh - rect.bottom - MENU_GAP - VIEWPORT_PADDING;
    const spaceAbove = rect.top - MENU_GAP - VIEWPORT_PADDING;
    const estimatedHeight = Math.min(options.length * 38 + 16, MAX_MENU_HEIGHT);

    const openUpward = spaceBelow < Math.min(estimatedHeight, 200) && spaceAbove > spaceBelow;
    const placement: 'bottom' | 'top' = openUpward ? 'top' : 'bottom';
    const availableSpace = Math.max(120, openUpward ? spaceAbove : spaceBelow);
    const maxHeight = Math.min(MAX_MENU_HEIGHT, availableSpace);

    const width = Math.min(Math.max(rect.width, 160), vw - VIEWPORT_PADDING * 2);
    let left = rect.left;
    if (left + width > vw - VIEWPORT_PADDING) {
      left = Math.max(VIEWPORT_PADDING, vw - VIEWPORT_PADDING - width);
    }
    if (left < VIEWPORT_PADDING) {
      left = VIEWPORT_PADDING;
    }

    const computedDir = window.getComputedStyle(trigger).direction === 'rtl' ? 'rtl' : 'ltr';

    if (openUpward) {
      return {
        bottom: vh - rect.top + MENU_GAP,
        left,
        width,
        maxHeight,
        placement,
        dir: computedDir,
      };
    }

    return {
      top: rect.bottom + MENU_GAP,
      left,
      width,
      maxHeight,
      placement,
      dir: computedDir,
    };
  }, [options.length]);

  const openMenu = useCallback(
    (initialIdx?: number) => {
      if (disabled) return;
      const pos = computePosition();
      if (!pos) return;
      setMenuPos(pos);
      const targetIdx =
        initialIdx !== undefined
          ? initialIdx
          : selectedIndex >= 0
            ? selectedIndex
            : 0;
      setHighlightedIndex(Math.max(0, Math.min(targetIdx, Math.max(0, options.length - 1))));
      setOpen(true);
    },
    [computePosition, disabled, options.length, selectedIndex]
  );

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  const commitValue = useCallback(
    (opt: SelectOption) => {
      if (!isControlled) {
        setInternalValue(opt.value);
      }
      if (opt.value !== currentValue && onChange) {
        const syntheticEvent = {
          target: { value: opt.value, name: name ?? '' },
          currentTarget: { value: opt.value, name: name ?? '' },
        } as unknown as React.ChangeEvent<HTMLSelectElement>;
        onChange(syntheticEvent);
      }
      closeMenu(true);
    },
    [closeMenu, currentValue, isControlled, name, onChange]
  );

  // Scroll highlighted option into view when menu opens or highlight changes
  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(`[data-option-index="${highlightedIndex}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [open, highlightedIndex]);

  // Outside click, Escape (capture phase so parent Modal doesn't close), scroll & resize handling
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const handleEscapeCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeMenu(true);
      }
    };

    let rafId: number | null = null;
    const handleReposition = (e: Event) => {
      if (e.type === 'scroll' && menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const nextPos = computePosition();
        if (!nextPos) {
          closeMenu(false);
        } else {
          setMenuPos(nextPos);
        }
      });
    };

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('touchstart', handlePointerDown, true);
    window.addEventListener('keydown', handleEscapeCapture, true);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('touchstart', handlePointerDown, true);
      window.removeEventListener('keydown', handleEscapeCapture, true);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, closeMenu, computePosition]);

  // Cleanup typeahead timer on unmount
  useEffect(() => {
    return () => {
      if (typeaheadRef.current.timer !== null) {
        window.clearTimeout(typeaheadRef.current.timer);
      }
    };
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        if (!open) {
          openMenu(selectedIndex >= 0 ? selectedIndex : 0);
        } else if (options.length > 0) {
          setHighlightedIndex((prev) => Math.min(options.length - 1, prev + 1));
        }
        return;
      }
      case 'ArrowUp': {
        e.preventDefault();
        if (!open) {
          openMenu(selectedIndex >= 0 ? selectedIndex : Math.max(0, options.length - 1));
        } else if (options.length > 0) {
          setHighlightedIndex((prev) => Math.max(0, prev - 1));
        }
        return;
      }
      case 'Home': {
        if (open && options.length > 0) {
          e.preventDefault();
          setHighlightedIndex(0);
        }
        return;
      }
      case 'End': {
        if (open && options.length > 0) {
          e.preventDefault();
          setHighlightedIndex(options.length - 1);
        }
        return;
      }
      case 'Enter':
      case ' ': {
        e.preventDefault();
        if (!open) {
          openMenu();
        } else {
          const opt = options[highlightedIndex];
          if (opt) commitValue(opt);
        }
        return;
      }
      case 'Tab': {
        if (open) closeMenu(false);
        return;
      }
      default: {
        // Printable character typeahead
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && options.length > 0) {
          const ta = typeaheadRef.current;
          if (ta.timer !== null) window.clearTimeout(ta.timer);
          ta.query += e.key.toLowerCase();
          ta.timer = window.setTimeout(() => {
            ta.query = '';
            ta.timer = null;
          }, 550);

          const matchIdx = options.findIndex((o) =>
            o.label.toLowerCase().startsWith(ta.query)
          );
          if (matchIdx >= 0) {
            if (open) {
              setHighlightedIndex(matchIdx);
            } else {
              commitValue(options[matchIdx]);
            }
          }
        }
      }
    }
  };

  const displayLabel = selectedOption?.label ?? options[0]?.label ?? '';

  return (
    <div className="field-group">
      {label && (
        <label
          id={labelId}
          htmlFor={selectId}
          className="field-label"
          onClick={() => triggerRef.current?.focus()}
        >
          {label}
        </label>
      )}
      {name && <input type="hidden" name={name} value={currentValue} />}
      <button
        ref={triggerRef}
        id={selectId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open && options[highlightedIndex] ? `${listboxId}-opt-${highlightedIndex}` : undefined}
        aria-labelledby={labelId}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-required={required || undefined}
        aria-invalid={Boolean(error) || undefined}
        disabled={disabled}
        tabIndex={tabIndex}
        autoFocus={autoFocus}
        title={title ?? displayLabel}
        style={style}
        className={`elite-select-trigger ${open ? 'is-open' : ''} ${error ? 'is-error' : ''} ${className}`}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={handleKeyDown}
        onFocus={onFocus as unknown as React.FocusEventHandler<HTMLButtonElement>}
        onBlur={onBlur as unknown as React.FocusEventHandler<HTMLButtonElement>}
      >
        <span className={`elite-select-value ${!displayLabel ? 'is-placeholder' : ''}`}>
          {displayLabel || '—'}
        </span>
        <span className="elite-select-chevron" aria-hidden="true">
          <ChevronDown size={15} strokeWidth={2.1} />
        </span>
      </button>
      {error && <span className="field-error">{error}</span>}

      {open &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            className="elite-select-menu"
            data-placement={menuPos.placement}
            dir={menuPos.dir}
            style={{
              top: menuPos.top,
              bottom: menuPos.bottom,
              left: menuPos.left,
              width: menuPos.width,
            }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.preventDefault()}
          >
            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-labelledby={labelId}
              className="elite-select-list"
              style={{ maxHeight: menuPos.maxHeight - 12 }}
            >
              {options.length === 0 ? (
                <div className="elite-select-empty">—</div>
              ) : (
                options.map((opt, idx) => {
                  const isSelected = opt.value === currentValue;
                  const isHighlighted = idx === highlightedIndex;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      id={`${listboxId}-opt-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-option-index={idx}
                      className={`elite-select-option ${isSelected ? 'is-selected' : ''} ${isHighlighted ? 'is-highlighted' : ''}`}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={(e) => {
                        e.stopPropagation();
                        commitValue(opt);
                      }}
                    >
                      <span className="elite-select-option-label">{opt.label}</span>
                      {isSelected && (
                        <span className="elite-select-check" aria-hidden="true">
                          <Check size={14} strokeWidth={2.5} />
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
