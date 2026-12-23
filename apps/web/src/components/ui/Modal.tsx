import React, { useEffect, useId } from 'react';
import { X } from 'lucide-react';
import './elite-modal.css';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  iconTone?: 'gold' | 'danger' | 'success';
  footer?: React.ReactNode;
  maxWidth?: number;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  icon,
  iconTone = 'gold',
  footer,
  maxWidth = 560,
  children,
}) => {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const iconToneClass =
    iconTone === 'danger'
      ? 'elite-modal-icon-box--danger'
      : iconTone === 'success'
      ? 'elite-modal-icon-box--success'
      : '';

  return (
    <div
      className="elite-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="elite-modal-panel"
        style={{ maxWidth }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="elite-modal-header">
          <div className="elite-modal-header-main">
            {icon && (
              <div className={`elite-modal-icon-box ${iconToneClass}`} aria-hidden="true">
                {icon}
              </div>
            )}
            <div className="elite-modal-title-group">
              <h3 id={titleId} className="elite-modal-title">
                {title}
              </h3>
              {subtitle && <p className="elite-modal-subtitle">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            className="elite-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="elite-modal-body">{children}</div>

        {footer && <div className="elite-modal-footer-slot">{footer}</div>}
      </div>
    </div>
  );
};
