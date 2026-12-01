import React from 'react';
import { Button } from './Button';

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  actionLabel,
  onAction,
}) => (
  <div
    style={{
      padding: '44px 24px',
      textAlign: 'center',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: 10,
    }}
  >
    <span
      style={{
        width: 36,
        height: 2,
        borderRadius: 999,
        background: 'var(--gold-gradient)',
        marginBottom: 4,
      }}
    />
    <h4 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{title}</h4>
    <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', maxWidth: 360 }}>{description}</p>
    {actionLabel && onAction && (
      <Button variant="glass" size="sm" onClick={onAction} style={{ marginTop: 8 }}>
        {actionLabel}
      </Button>
    )}
  </div>
);

export const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({ rows = 5, cols = 5 }) => (
  <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
    {Array.from({ length: rows }).map((_, r) => (
      <div key={r} style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 16 }}>
        {Array.from({ length: cols }).map((__, c) => (
          <div key={c} className="skeleton-line" style={{ height: 18 }} />
        ))}
      </div>
    ))}
  </div>
);

