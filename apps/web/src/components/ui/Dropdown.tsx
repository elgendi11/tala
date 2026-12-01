import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from './Button';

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

export const Dropdown: React.FC<DropdownProps> = ({ label, items, icon }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div className="dropdown-wrap" ref={ref}>
      <Button
        variant="glass"
        size="sm"
        icon={icon}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {label}
        <ChevronDown size={14} />
      </Button>
      {open && (
        <div className="dropdown-menu glass-elevated">
          {items.map((item, idx) => (
            <button
              key={idx}
              className="dropdown-item"
              style={item.danger ? { color: 'var(--status-danger)' } : undefined}
              onClick={() => {
                item.onClick();
                setOpen(false);
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

