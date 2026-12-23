import React from 'react';
import { ArrowUpRight, ArrowDownRight } from 'lucide-react';
import './ui.css';
import '../../modules/dashboard/elite-dashboard.css';

interface KpiCardProps {
  label: string;
  value: string;
  delta?: string;
  subtitle?: string;
  positive?: boolean;
  negativeTone?: boolean;
  tone?: 'default' | 'accent' | 'danger';
  icon?: React.ReactNode;
  accent?: boolean;
  footer?: React.ReactNode;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  delta,
  subtitle,
  positive = true,
  negativeTone,
  tone,
  icon,
  accent = false,
  footer,
}) => {
  const resolvedTier: 'default' | 'accent' | 'danger' =
    tone ?? (accent ? 'accent' : negativeTone ?? !positive ? 'danger' : 'default');

  const iconClass = `elite-kpi-icon${
    resolvedTier === 'accent'
      ? ' elite-kpi-icon--accent'
      : resolvedTier === 'danger'
      ? ' elite-kpi-icon--danger'
      : ''
  }`;

  const cardClass = `elite-kpi-card${
    resolvedTier === 'accent'
      ? ' elite-kpi-card--accent'
      : resolvedTier === 'danger'
      ? ' elite-kpi-card--danger'
      : ''
  }`;

  return (
    <div className={cardClass}>
      <div className="elite-kpi-aura" aria-hidden="true" />
      <div className="elite-kpi-top">
        <span className="elite-kpi-label" title={label}>
          {label}
        </span>
        {icon && <span className={iconClass}>{icon}</span>}
      </div>

      <div className="elite-kpi-value-wrap">
        <div className="elite-kpi-value tabular-nums" title={value}>
          {value}
        </div>
      </div>

      {footer ? (
        footer
      ) : delta || subtitle ? (
        <div className="elite-kpi-footer">
          {delta && (
            <span
              className={`tabular-nums elite-delta-pill ${
                positive ? 'elite-delta-pill--good' : 'elite-delta-pill--bad'
              }`}
            >
              {positive ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
              <span>{delta}</span>
            </span>
          )}
          {subtitle && (
            <span
              className={`tabular-nums elite-kpi-meta${!delta ? ' elite-kpi-meta--solo' : ''}`}
              title={subtitle}
            >
              {subtitle}
            </span>
          )}
        </div>
      ) : (
        <div className="elite-kpi-rail" aria-hidden="true" />
      )}
    </div>
  );
};
