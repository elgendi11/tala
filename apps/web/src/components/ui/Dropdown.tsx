import React, { useState, useRef, useEffect, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { Button } from './Button';
import './elite-select.css';

export interface DropdownOption {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}

interface DropdownProps {
  label: string;
  items: DropdownOption[];
  icon?: React.ReactNode;
}

interface DropdownPosition {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  placement: 'bottom' | 'top';
  dir: 'ltr' | 'rtl';
}

const MENU_GAP = 8;
const VIEWPORT_PADDING = 10;
const MIN_MENU_WIDTH = 224;

export const Dropdown: React.FC<DropdownProps> = ({ label, items, icon }) => {
  const reactId = useId();
  const menuId = `elite-dropdown-${reactId}`;

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [menuPos, setMenuPos] = useState<DropdownPosition | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const computePosition = useCallback((): DropdownPosition | null => {
    const wrap = wrapRef.current;
    if (!wrap) return null;

    const rect = wrap.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (rect.bottom < 0 || rect.top > vh) {
      return null;
    }

    const computedDir: 'ltr' | 'rtl' =
      window.getComputedStyle(wrap).direction === 'rtl' ? 'rtl' : 'ltr';

    const minWidth = Math.max(MIN_MENU_WIDTH, rect.width);
    const estimatedHeight = items.length * 40 + 16;
    const spaceBelow = vh - rect.bottom - MENU_GAP - VIEWPORT_PADDING;
    const spaceAbove = rect.top - MENU_GAP - VIEWPORT_PADDING;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    // Align to inline-end of trigger (right in LTR, left in RTL), clamped to viewport
    let left = computedDir === 'rtl' ? rect.left : rect.right - minWidth;
    if (left + minWidth > vw - VIEWPORT_PADDING) {
      left = Math.max(VIEWPORT_PADDING, vw - VIEWPORT_PADDING - minWidth);
    }
    if (left < VIEWPORT_PADDING) {
      left = VIEWPORT_PADDING;
    }

    if (openUpward) {
      return {
        bottom: vh - rect.top + MENU_GAP,
        left,
        minWidth,
        placement: 'top',
        dir: computedDir,
      };
    }

    return {
      top: rect.bottom + MENU_GAP,
      left,
      minWidth,
      placement: 'bottom',
      dir: computedDir,
    };
  }, [items.length]);

  const closeMenu = useCallback(() => {
    setOpen(false);
    setHighlightedIndex(-1);
  }, []);

  const toggleMenu = useCallback(() => {
    if (open) {
      closeMenu();
    } else {
      const pos = computePosition();
      if (!pos) return;
      setMenuPos(pos);
      setHighlightedIndex(-1);
      setOpen(true);
    }
  }, [open, closeMenu, computePosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (wrapRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      closeMenu();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeMenu();
        wrapRef.current?.querySelector('button')?.focus();
        return;
      }
      if (items.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev < items.length - 1 ? prev + 1 : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : items.length - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setHighlightedIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setHighlightedIndex(items.length - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (highlightedIndex >= 0 && items[highlightedIndex]) {
          e.preventDefault();
          items[highlightedIndex].onClick();
          closeMenu();
        }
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
          closeMenu();
        } else {
          setMenuPos(nextPos);
        }
      });
    };

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('touchstart', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('touchstart', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, items, highlightedIndex, closeMenu, computePosition]);

  return (
    <div className="dropdown-wrap" ref={wrapRef}>
      <Button
        variant="glass"
        size="sm"
        icon={icon}
        onClick={toggleMenu}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
      >
        {label}
        <span className={`elite-dropdown-chevron ${open ? 'is-open' : ''}`} aria-hidden="true">
          <ChevronDown size={14} strokeWidth={2.1} />
        </span>
      </Button>
      {open &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            className="elite-dropdown-menu"
            data-placement={menuPos.placement}
            dir={menuPos.dir}
            style={{
              top: menuPos.top,
              bottom: menuPos.bottom,
              left: menuPos.left,
              minWidth: menuPos.minWidth,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {items.map((item, idx) => (
              <button
                key={idx}
                type="button"
                role="menuitem"
                className={`elite-dropdown-item ${item.danger ? 'is-danger' : ''} ${highlightedIndex === idx ? 'is-highlighted' : ''}`}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onMouseLeave={() => setHighlightedIndex(-1)}
                onClick={() => {
                  item.onClick();
                  closeMenu();
                }}
              >
                {item.icon && (
                  <span className="elite-dropdown-item-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                )}
                <span>{item.label}</span>
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
};
