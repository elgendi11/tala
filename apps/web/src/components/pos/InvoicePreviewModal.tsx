import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, MessageCircle } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useApp } from '../../context/AppContext';
import {
  buildWhatsAppInvoiceMessage,
  buildWhatsAppUrl,
  normalizeWhatsAppPhone,
} from '../../utils/whatsappInvoice';
import {
  InvoiceDocument,
  InvoiceDocumentData,
  INVOICE_PAPER_HEIGHT,
  INVOICE_PAPER_WIDTH,
} from './InvoiceDocument';

export interface InvoicePreviewLine {
  sku: string;
  name: string;
  nameAr: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

interface InvoicePreviewModalProps {
  open: boolean;
  onClose: () => void;
  invoiceNo: string;
  clientName: string;
  clientPhone?: string;
  /** Kept for backwards compatibility; the branded layout does not show it. */
  paymentMethod?: string;
  lines: InvoicePreviewLine[];
  subtotal: number;
  vat: number;
  discount: number;
  total: number;
  returnedTotal?: number;
  netGrandTotal?: number;
  /** Invoice date; defaults to now. */
  date?: Date | string;
}

/**
 * Invoice preview shown BEFORE printing. The paper is rendered once on screen (scaled to fit)
 * and once in a hidden print root; "Print" only prints the branded A4 page, never the app UI.
 */
export const InvoicePreviewModal: React.FC<InvoicePreviewModalProps> = ({
  open,
  onClose,
  invoiceNo,
  clientName,
  clientPhone,
  lines,
  subtotal,
  vat,
  discount,
  total,
  returnedTotal = 0,
  netGrandTotal,
  date,
}) => {
  const { lang, formatMoney, t, storeName, storeNameAr, taxNumber } = useApp();
  const displayStore = (lang === 'ar' ? storeNameAr : storeName) || undefined;
  const resolvedReturnedTotal = Math.max(0, Number(returnedTotal) || 0);
  const resolvedNetGrandTotal =
    netGrandTotal !== undefined && netGrandTotal !== null
      ? Math.max(0, Number(netGrandTotal) || 0)
      : Math.max(0, total - resolvedReturnedTotal);

  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.7);
  const stableDate = useMemo(() => date ?? new Date(), [date]);

  useLayoutEffect(() => {
    if (!open) return;
    const el = stageRef.current;
    if (!el) return;
    const update = () => setScale(Math.min(1, el.clientWidth / INVOICE_PAPER_WIDTH));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  const data: InvoiceDocumentData = useMemo(
    () => ({
      invoiceNo,
      date: stableDate,
      clientName,
      clientPhone,
      lines: lines.map((l) => ({
        name: l.name,
        nameAr: l.nameAr,
        qty: l.qty,
        unitPrice: l.unitPrice,
        lineTotal: l.lineTotal,
      })),
      subtotal,
      discount,
      vat,
      total,
      returnedTotal: resolvedReturnedTotal,
      netGrandTotal: resolvedNetGrandTotal,
    }),
    [
      invoiceNo,
      stableDate,
      clientName,
      clientPhone,
      lines,
      subtotal,
      discount,
      vat,
      total,
      resolvedReturnedTotal,
      resolvedNetGrandTotal,
    ],
  );

  // Hidden print root lives directly under <body> so print CSS can isolate it.
  const [printHost, setPrintHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const host = document.createElement('div');
    host.className = 'invoice-print-root';
    document.body.appendChild(host);
    setPrintHost(host);
    return () => {
      document.body.removeChild(host);
      setPrintHost(null);
    };
  }, [open]);

  const paper = (
    <InvoiceDocument
      data={data}
      formatMoney={formatMoney}
      lang={lang as 'ar' | 'en'}
      storeName={displayStore}
      taxNumber={taxNumber || undefined}
    />
  );

  const [waPhone, setWaPhone] = useState(clientPhone ?? '');
  const [waError, setWaError] = useState<string | null>(null);

  useEffect(() => {
    setWaPhone(clientPhone ?? '');
    setWaError(null);
  }, [open, invoiceNo, clientPhone]);

  const handleWhatsApp = () => {
    const phone = normalizeWhatsAppPhone(waPhone);
    if (!phone) {
      setWaError(lang === 'ar' ? 'أدخل رقم واتساب صحيح' : 'Enter a valid WhatsApp number');
      return;
    }
    const message = buildWhatsAppInvoiceMessage({
      lang: lang as 'ar' | 'en',
      invoiceNo,
      date: stableDate,
      clientName,
      lines,
      subtotal,
      discount,
      vat,
      total,
      returnedTotal: resolvedReturnedTotal,
      netGrandTotal: resolvedNetGrandTotal,
      formatMoney,
      storeName: displayStore,
    });
    window.open(buildWhatsAppUrl(phone, message), '_blank', 'noopener,noreferrer');
  };

  return (
    <Modal open={open} onClose={onClose} title={t.pos.previewInvoice} maxWidth={880}>
      <div
        ref={stageRef}
        style={{
          width: '100%',
          height: INVOICE_PAPER_HEIGHT * scale,
          borderRadius: 12,
          overflow: 'hidden',
          boxShadow: '0 12px 40px rgba(0,0,0,0.45)',
          background: '#fff',
        }}
      >
        <div style={{ width: INVOICE_PAPER_WIDTH, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          {paper}
        </div>
      </div>

      {resolvedReturnedTotal > 0 && (
        <div
          className="recessed-glass"
          style={{
            marginTop: 14,
            padding: '12px 16px',
            borderRadius: 12,
            borderColor: 'rgba(239, 68, 68, 0.35)',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {t.revenue.originalTotal}
            </span>
            <strong className="tabular-nums" style={{ fontSize: 14 }}>
              {formatMoney(total)}
            </strong>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 11.5, color: 'var(--status-danger)' }}>
              {t.revenue.invoiceReturns}
            </span>
            <strong
              className="tabular-nums"
              style={{ fontSize: 14, color: 'var(--status-danger)' }}
            >
              -{formatMoney(resolvedReturnedTotal)}
            </strong>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {t.revenue.netAfterReturnFull}
            </span>
            <strong
              className="tabular-nums"
              style={{ fontSize: 15, color: 'var(--gold-primary)' }}
            >
              {formatMoney(resolvedNetGrandTotal)}
            </strong>
          </div>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          flexWrap: 'wrap',
          gap: 12,
          marginTop: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, flex: '1 1 320px', maxWidth: 440 }}>
          <div style={{ flex: 1 }}>
            <Input
              label={lang === 'ar' ? 'رقم واتساب العميل' : 'Customer WhatsApp number'}
              type="tel"
              inputMode="tel"
              dir="ltr"
              placeholder="01012345678"
              value={waPhone}
              error={waError ?? undefined}
              onChange={(e) => {
                setWaPhone(e.target.value);
                setWaError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleWhatsApp();
              }}
            />
          </div>
          <Button
            variant="glass"
            size="sm"
            icon={<MessageCircle size={15} color="#25D366" />}
            onClick={handleWhatsApp}
            style={{ borderColor: 'rgba(37,211,102,0.55)', marginBottom: waError ? 22 : 0 }}
          >
            {lang === 'ar' ? 'إرسال واتساب' : 'WhatsApp'}
          </Button>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Button variant="glass" size="sm" onClick={onClose}>
            {t.common.close}
          </Button>
          <Button variant="primary" size="sm" icon={<Printer size={15} />} onClick={() => window.print()}>
            {t.common.print}
          </Button>
        </div>
      </div>

      {printHost && createPortal(paper, printHost)}
    </Modal>
  );
};
