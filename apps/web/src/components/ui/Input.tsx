import React from 'react';
import './ui.css';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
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

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: { value: string; label: string }[];
}

export const Select: React.FC<SelectProps> = ({ label, error, options, className = '', ...rest }) => (
  <div className="field-group">
    {label && <label className="field-label">{label}</label>}
    <select className={`luxury-select ${error ? 'is-error' : ''} ${className}`} {...rest}>
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
    {error && <span className="field-error">{error}</span>}
  </div>
);
