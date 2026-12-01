import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';

interface BarPoint {
  label: string;
  labelAr: string;
  revenue: number;
  expenses: number;
}

export const RevenueExpenseChart: React.FC<{ data: BarPoint[] }> = ({ data }) => {
  const { lang, formatMoney } = useApp();
  const [hovered, setHovered] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => Math.max(d.revenue, d.expenses))) * 1.12;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          height: 220,
          display: 'grid',
          gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))`,
          gap: 14,
          alignItems: 'end',
          paddingTop: 18,
          borderBottom: '1px solid var(--border-subtle)',
          paddingBottom: 10,
        }}
      >
        {data.map((d, i) => {
          const revH = Math.round((d.revenue / max) * 180);
          const expH = Math.round((d.expenses / max) * 180);
          const isHovered = hovered === i;
          return (
            <div
              key={d.label}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                position: 'relative',
                cursor: 'pointer',
              }}
            >
              {isHovered && (
                <div
                  className="glass-elevated tabular-nums"
                  style={{
                    position: 'absolute',
                    bottom: Math.max(revH, expH) + 32,
                    padding: '6px 10px',
                    fontSize: 11,
                    whiteSpace: 'nowrap',
                    zIndex: 10,
                    pointerEvents: 'none',
                  }}
                >
                  <div style={{ color: 'var(--gold-primary)', fontWeight: 600 }}>
                    {formatMoney(d.revenue)}
                  </div>
                  <div style={{ color: 'var(--text-muted)' }}>{formatMoney(d.expenses)}</div>
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 185 }}>
                <div
                  style={{
                    width: 14,
                    height: revH,
                    borderRadius: '6px 6px 2px 2px',
                    background:
                      'linear-gradient(180deg, var(--gold-primary) 0%, var(--gold-secondary) 100%)',
                    opacity: isHovered || hovered === null ? 1 : 0.55,
                    transition: 'all 180ms ease',
                  }}
                />
                <div
                  style={{
                    width: 14,
                    height: expH,
                    borderRadius: '6px 6px 2px 2px',
                    background: 'var(--surface-elevated)',
                    border: '1px solid var(--border-metallic)',
                    opacity: isHovered || hovered === null ? 0.9 : 0.45,
                    transition: 'all 180ms ease',
                  }}
                />
              </div>
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {lang === 'ar' ? d.labelAr : d.label}
              </span>
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', gap: 18, fontSize: 12, color: 'var(--text-muted)' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--gold-primary)' }}
          />
          {lang === 'ar' ? 'الإيرادات' : 'Revenue'}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 3,
              background: 'var(--surface-elevated)',
              border: '1px solid var(--border-metallic)',
            }}
          />
          {lang === 'ar' ? 'المصروفات' : 'Expenses'}
        </span>
      </div>
    </div>
  );
};

interface DonutSlice {
  label: string;
  labelAr: string;
  value: number;
  color: string;
}

export const DonutMixChart: React.FC<{ data: DonutSlice[] }> = ({ data }) => {
  const { lang } = useApp();
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
      <svg width="148" height="148" viewBox="0 0 148 148" style={{ flexShrink: 0 }}>
        <circle
          cx="74"
          cy="74"
          r={radius}
          fill="transparent"
          stroke="var(--border-subtle)"
          strokeWidth="16"
        />
        {data.map((slice) => {
          const strokeLength = (slice.value / 100) * circumference;
          const offset = -(cumulative / 100) * circumference;
          cumulative += slice.value;
          return (
            <circle
              key={slice.label}
              cx="74"
              cy="74"
              r={radius}
              fill="transparent"
              stroke={slice.color}
              strokeWidth="16"
              strokeDasharray={`${strokeLength} ${circumference}`}
              strokeDashoffset={offset}
              transform="rotate(-90 74 74)"
              strokeLinecap="butt"
            />
          );
        })}
        <text
          x="74"
          y="70"
          textAnchor="middle"
          fill="var(--text-primary)"
          fontSize="18"
          fontWeight="700"
          className="tabular-nums"
        >
          100%
        </text>
        <text x="74" y="88" textAnchor="middle" fill="var(--text-muted)" fontSize="10.5">
          {lang === 'ar' ? 'مزيج المبيعات' : 'Mix'}
        </text>
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minWidth: 150 }}>
        {data.map((s) => (
          <div
            key={s.label}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 9, height: 9, borderRadius: '50%', background: s.color }} />
              <span style={{ color: 'var(--text-secondary)' }}>
                {lang === 'ar' ? s.labelAr : s.label}
              </span>
            </span>
            <span className="tabular-nums" style={{ fontWeight: 600 }}>
              {s.value}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

