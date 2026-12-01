import React from 'react';
import './ui.css';

export type BadgeTone = 'gold' | 'success' | 'warning' | 'danger' | 'neutral';

interface BadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  children: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({ tone = 'neutral', dot = true, children }) => (
  <span className={`badge badge-${tone}`}>
    {dot && <span className="badge-dot" />}
    {children}
  </span>
);

