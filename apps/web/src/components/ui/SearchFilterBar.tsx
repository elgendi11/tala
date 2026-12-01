import React from 'react';
import { Search } from 'lucide-react';
import { Input } from './Input';
import { Button } from './Button';

interface FilterPill {
  id: string;
  label: string;
}

interface SearchFilterBarProps {
  search: string;
  onSearchChange: (v: string) => void;
  placeholder?: string;
  pills?: FilterPill[];
  activePill?: string;
  onPillChange?: (id: string) => void;
  rightActions?: React.ReactNode;
}

export const SearchFilterBar: React.FC<SearchFilterBarProps> = ({
  search,
  onSearchChange,
  placeholder,
  pills,
  activePill,
  onPillChange,
  rightActions,
}) => (
  <div
    className="glass-panel"
    style={{
      padding: '12px 16px',
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    }}
  >
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, flex: 1, minWidth: 240 }}>
      <div style={{ width: 320, maxWidth: '100%' }}>
        <Input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          onClear={search ? () => onSearchChange('') : undefined}
          placeholder={placeholder}
          icon={<Search size={15} />}
        />
      </div>
      {pills && onPillChange && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {pills.map((p) => {
            const active = activePill === p.id;
            return (
              <Button
                key={p.id}
                size="sm"
                variant={active ? 'primary' : 'ghost'}
                onClick={() => onPillChange(p.id)}
              >
                {p.label}
              </Button>
            );
          })}
        </div>
      )}
    </div>
    {rightActions && <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{rightActions}</div>}
  </div>
);

