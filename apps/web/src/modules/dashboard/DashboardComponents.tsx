import React from 'react';
import {
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  ShieldAlert,
  AlertTriangle,
  BellRing,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../../components/ui/Badge';
import { KpiCard } from '../../components/ui/KpiCard';
import { ActionCenterAlert, KpiComparisonMetric } from './dashboardTypes';
import { ModuleId } from '../../i18n/translations';
import './elite-dashboard.css';

interface ExecKpiCardProps {
  label: string;
  value: string;
  subtitle?: string;
  comparison?: KpiComparisonMetric | null;
  invertDeltaColor?: boolean;
  accent?: boolean;
  tone?: 'default' | 'accent' | 'danger';
  icon?: React.ReactNode;
}

export const ExecKpiCard: React.FC<ExecKpiCardProps> = ({
  label,
  value,
  subtitle,
  comparison,
  invertDeltaColor = false,
  accent = false,
  tone,
  icon,
}) => {
  const { lang, formatMoney } = useApp();
  const delta = comparison?.delta ?? null;
  const pct = comparison?.deltaPct ?? null;
  const isFlat = delta === 0;
  const isUp = delta !== null ? delta > 0 : true;
  const isGood = isFlat ? true : invertDeltaColor ? !isUp : isUp;
  const hasComparison = Boolean(
    comparison && comparison.previous !== null && comparison.previous !== undefined
  );

  const resolvedTone: 'default' | 'accent' | 'danger' =
    tone ??
    (accent
      ? 'accent'
      : invertDeltaColor || (hasComparison && !isFlat && !isGood)
      ? 'danger'
      : 'default');

  const deltaLabel = isFlat
    ? '—'
    : pct !== null
    ? `${pct > 0 ? '+' : ''}${pct}%`
    : formatMoney(delta ?? 0);

  const prevLabel =
    hasComparison && comparison && comparison.previous !== null
      ? `${lang === 'ar' ? 'السابق:' : 'Prev:'} ${formatMoney(comparison.previous)}`
      : null;

  const footer =
    hasComparison || subtitle ? (
      <div className="elite-kpi-footer">
        {hasComparison && prevLabel ? (
          <>
            <span
              className={`tabular-nums elite-delta-pill ${
                isFlat
                  ? 'elite-delta-pill--flat'
                  : isGood
                  ? 'elite-delta-pill--good'
                  : 'elite-delta-pill--bad'
              }`}
            >
              {isFlat ? (
                <Minus size={11} />
              ) : isUp ? (
                <ArrowUpRight size={12} />
              ) : (
                <ArrowDownRight size={12} />
              )}
              <span>{deltaLabel}</span>
            </span>
            <span
              className="tabular-nums elite-kpi-meta"
              title={subtitle ? `${prevLabel} • ${subtitle}` : prevLabel}
            >
              {prevLabel}
            </span>
          </>
        ) : (
          subtitle && (
            <span className="tabular-nums elite-kpi-meta elite-kpi-meta--solo" title={subtitle}>
              {subtitle}
            </span>
          )
        )}
      </div>
    ) : undefined;

  return (
    <KpiCard
      label={label}
      value={value}
      icon={icon}
      accent={accent}
      tone={resolvedTone}
      positive={hasComparison ? isGood : !invertDeltaColor}
      negativeTone={resolvedTone === 'danger'}
      footer={footer}
    />
  );
};

interface ActionCenterPanelProps {
  alerts: ActionCenterAlert[];
  onNavigate: (module: ModuleId, filterTerm?: string) => void;
}

export const ActionCenterPanel: React.FC<ActionCenterPanelProps> = ({ alerts, onNavigate }) => {
  const { lang, formatMoney } = useApp();

  return (
    <div className="glass-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="luxury-section-head">
        <div className="luxury-section-title-group">
          <span className="luxury-section-icon">
            <ShieldAlert size={16} />
          </span>
          <div>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
              {lang === 'ar' ? 'مركز الإجراءات والتنبيهات التشغيلية' : 'Control Center — Action Queue'}
            </h3>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {lang === 'ar'
                ? 'تنبيهات فورية مستندة إلى سجلات قاعدة البيانات الفعلية'
                : 'Live operational actions derived strictly from database records'}
            </span>
          </div>
        </div>
        <Badge tone={alerts.some((a) => a.severity === 'danger') ? 'danger' : alerts.length > 0 ? 'warning' : 'success'}>
          {alerts.length} {lang === 'ar' ? 'نشط' : 'active'}
        </Badge>
      </div>

      {alerts.length === 0 ? (
        <div
          className="recessed-glass"
          style={{
            padding: '18px 16px',
            borderRadius: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 13,
            color: 'var(--status-success)',
          }}
        >
          <CheckCircle2 size={18} />
          <span>
            {lang === 'ar'
              ? 'جميع العمليات والاعتمادات والمخزون والخزائن مستقرة حالياً.'
              : 'All branch operations, approvals, shifts, and stock thresholds are currently nominal.'}
          </span>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 12,
          }}
        >
          {alerts.map((alert) => {
            const borderColor =
              alert.severity === 'danger'
                ? 'rgba(224, 108, 117, 0.38)'
                : alert.severity === 'warning'
                ? 'rgba(229, 169, 76, 0.35)'
                : 'var(--border-metallic)';
            const severityAccent =
              alert.severity === 'danger'
                ? 'var(--status-danger)'
                : alert.severity === 'warning'
                ? 'var(--status-warning)'
                : 'var(--gold-primary)';
            return (
              <div
                key={alert.id}
                onClick={alert.canNavigate ? () => onNavigate(alert.targetModule) : undefined}
                role={alert.canNavigate ? 'button' : undefined}
                tabIndex={alert.canNavigate ? 0 : undefined}
                onKeyDown={
                  alert.canNavigate
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') onNavigate(alert.targetModule);
                      }
                    : undefined
                }
                className={
                  alert.canNavigate
                    ? 'recessed-glass glass-interactive mini-stat-card'
                    : 'recessed-glass mini-stat-card'
                }
                style={{
                  '--stat-accent': severityAccent,
                  padding: 16,
                  borderRadius: 14,
                  border: `1px solid ${borderColor}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 10,
                  cursor: alert.canNavigate ? 'pointer' : 'default',
                } as React.CSSProperties}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        background:
                          alert.severity === 'danger'
                            ? 'rgba(224, 108, 117, 0.14)'
                            : alert.severity === 'warning'
                            ? 'rgba(229, 169, 76, 0.14)'
                            : 'var(--gold-soft)',
                        border: `1px solid ${borderColor}`,
                        color: severityAccent,
                      }}
                    >
                      {alert.severity === 'danger' ? <AlertTriangle size={14} /> : <BellRing size={14} />}
                    </span>
                    <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                      {lang === 'ar' ? alert.titleAr : alert.title}
                    </span>
                  </div>
                  <Badge tone={alert.severity === 'danger' ? 'danger' : alert.severity === 'warning' ? 'warning' : 'gold'}>
                    {alert.count}
                  </Badge>
                </div>

                <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  {lang === 'ar' ? alert.descriptionAr : alert.description}
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    paddingTop: 8,
                    borderTop: '1px solid var(--border-subtle)',
                  }}
                >
                  {alert.amount !== undefined ? (
                    <span className="tabular-nums" style={{ fontWeight: 700, color: 'var(--gold-primary)' }}>
                      {formatMoney(alert.amount)}
                    </span>
                  ) : (
                    <span />
                  )}
                  {alert.canNavigate && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--gold-primary)', fontWeight: 600 }}>
                      {lang === 'ar' ? 'فتح الوحدة' : 'Open'}{' '}
                      {lang === 'ar' ? <ChevronLeft size={13} /> : <ChevronRight size={13} />}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
