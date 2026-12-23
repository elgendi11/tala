import React from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { useApp } from '../../context/AppContext';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  danger?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  danger = true,
}) => {
  const { t, lang } = useApp();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={
        danger
          ? lang === 'ar'
            ? 'يرجى المراجعة بعناية قبل تنفيذ هذا الإجراء'
            : 'Please review carefully before proceeding'
          : lang === 'ar'
          ? 'تأكيد تنفيذ الإجراء المطلوب'
          : 'Confirm the requested action'
      }
      icon={danger ? <AlertTriangle size={18} /> : <ShieldAlert size={18} />}
      iconTone={danger ? 'danger' : 'gold'}
      maxWidth={440}
      footer={
        <>
          <Button variant="glass" size="sm" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            size="sm"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {t.common.confirm}
          </Button>
        </>
      }
    >
      <div className="elite-confirm-body">
        <div className={`elite-confirm-content ${danger ? 'elite-confirm-content--danger' : ''}`}>
          <div
            className={`elite-confirm-emblem ${danger ? '' : 'elite-confirm-emblem--gold'}`}
            aria-hidden="true"
          >
            {danger ? <AlertTriangle size={18} /> : <ShieldAlert size={18} />}
          </div>
          <p className="elite-confirm-message">{message}</p>
        </div>
      </div>
    </Modal>
  );
};
