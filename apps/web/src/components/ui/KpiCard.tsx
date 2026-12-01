import React from 'react';
import { ArrowUpRight, ArrowDownRight } from 'lucide-react';
import './ui.css';

interface KpiCardProps {
  label: string;
  value: string;
  delta?: string;
  subtitle?: string;
  positive?: boolean;
  negativeTone?: boolean;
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
  icon,
  accent = false,
  footer,
}) => {
  const isNegativeCard = !accent && (negativeTone ?? !positive);
  const iconClass = `kpi-icon-box${
    accent ? ' kpi-icon-box--accent' : isNegativeCard ? ' kpi-icon-box--danger' : ''
  }`;
  const cardClass = `glass-panel glass-interactive exec-kpi-card${
    accent ? ' exec-kpi-card--accent' : isNegativeCard ? ' exec-kpi-card--negative' : ''
  }`;

  return (
    <div className={cardClass}>
      <div className="exec-kpi-aura" aria-hidden="true" />
      <div className="kpi-top">
        <div className="kpi-label-wrap">
          <span className="kpi-label-dot" aria-hidden="true" />
          <span className="kpi-label">{label}</span>
        </div>
        {icon && <span className={iconClass}>{icon}</span>}
      </div>

      <div className="kpi-value tabular-nums">{value}</div>

      {footer ? (
        footer
      ) : delta || subtitle ? (
        <div className="exec-kpi-footer">
          {delta && (
            <span
              className={`tabular-nums exec-delta-pill ${
                positive ? 'exec-delta-pill--good' : 'exec-delta-pill--bad'
              }`}
            >
              {positive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
              <span>{delta}</span>
            </span>
          )}
          {subtitle && (
            <span
              className="tabular-nums exec-kpi-prev"
              style={delta ? { marginInlineStart: 'auto' } : undefined}
            >
              {subtitle}
            </span>
          )}
        </div>
      ) : (
        <div className="kpi-base-rail" aria-hidden="true" />
      )}
    </div>
  );
};
