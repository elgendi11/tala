import React from 'react';
import { User, FileText, CalendarDays, ShoppingBag } from 'lucide-react';
import talaLogo from '../../assets/tala-logo-light.png';
import './invoice-document.css';

/**
 * Branded A4 invoice (gold on white). Fixed 794x1123px canvas (= A4 @ 96dpi) so the
 * on-screen preview and the printed page are pixel-identical. Bilingual by design.
 */
export const INVOICE_PAPER_WIDTH = 794;
export const INVOICE_PAPER_HEIGHT = 1123;

export interface InvoiceDocLine {
  name: string;
  nameAr: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface InvoiceDocumentData {
  invoiceNo: string;
  date: Date | string;
  clientName: string;
  clientPhone?: string;
  lines: InvoiceDocLine[];
  subtotal: number;
  discount: number;
  vat: number;
  total: number;
  returnedTotal?: number;
  netGrandTotal?: number;
}

interface InvoiceDocumentProps {
  data: InvoiceDocumentData;
  formatMoney: (n: number) => string;
  lang: 'ar' | 'en';
  storeName?: string;
  taxNumber?: string;
}

const formatDate = (d: Date | string): string => {
  const date = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const InvoiceDocument: React.FC<InvoiceDocumentProps> = ({
  data,
  formatMoney,
  lang,
  storeName,
  taxNumber,
}) => {
  const taxableBase = Math.max(0, data.subtotal - data.discount);
  const vatPct = taxableBase > 0 ? Math.round((data.vat / taxableBase) * 1000) / 10 : 0;

  return (
    <div className="inv-paper" dir="ltr">
      <svg className="inv-swoosh inv-swoosh--tl" viewBox="0 0 320 170" aria-hidden="true">
        <defs>
          <linearGradient id="invGoldA" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#B88A1E" />
            <stop offset="0.5" stopColor="#F3D77C" />
            <stop offset="1" stopColor="#C9971F" />
          </linearGradient>
        </defs>
        <path d="M0 0 H270 C190 18 100 66 0 160 Z" fill="url(#invGoldA)" />
        <path d="M0 0 H215 C150 14 70 52 0 112 Z" fill="#fff" opacity="0.55" />
        <path d="M0 0 H170 C112 10 52 38 0 80 Z" fill="url(#invGoldA)" opacity="0.85" />
      </svg>
      <svg className="inv-swoosh inv-swoosh--br" viewBox="0 0 320 170" aria-hidden="true">
        <path d="M0 0 H270 C190 18 100 66 0 160 Z" fill="url(#invGoldA)" />
        <path d="M0 0 H215 C150 14 70 52 0 112 Z" fill="#fff" opacity="0.55" />
        <path d="M0 0 H170 C112 10 52 38 0 80 Z" fill="url(#invGoldA)" opacity="0.85" />
      </svg>

      {/* Header */}
      <div className="inv-header">
        <img className="inv-logo" src={talaLogo} alt="TALA" />
        <div className="inv-title">
          <div className="inv-title-ar">فاتورة</div>
          <div className="inv-title-en">INVOICE</div>
          <div className="inv-title-line" />
          {(storeName || taxNumber) && (
            <div className="inv-title-meta">
              {storeName}
              {taxNumber ? ` • ${lang === 'ar' ? 'الرقم الضريبي' : 'Tax #'} ${taxNumber}` : ''}
            </div>
          )}
        </div>
      </div>

      {/* Customer + meta */}
      <div className="inv-info">
        <div className="inv-client">
          <User size={38} strokeWidth={1.4} className="inv-gold-icon" />
          <div className="inv-client-text" dir="auto">
            <div className="inv-label">العميل</div>
            <div className="inv-client-name">{data.clientName}</div>
            {data.clientPhone && (
              <div className="inv-client-phone" dir="ltr">
                {data.clientPhone}
              </div>
            )}
          </div>
        </div>
        <div className="inv-vline" />
        <div className="inv-meta-card">
          <div className="inv-meta-row">
            <FileText size={26} strokeWidth={1.4} className="inv-gold-icon" />
            <div>
              <div className="inv-label">رقم الفاتورة</div>
              <div className="inv-meta-value">{data.invoiceNo}</div>
            </div>
          </div>
          <div className="inv-meta-sep" />
          <div className="inv-meta-row">
            <CalendarDays size={26} strokeWidth={1.4} className="inv-gold-icon" />
            <div>
              <div className="inv-label">التاريخ</div>
              <div className="inv-meta-value">{formatDate(data.date)}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Items */}
      <table className="inv-table">
        <thead>
          <tr>
            <th className="inv-col-total">
              الإجمالي<span>Total</span>
            </th>
            <th className="inv-col-unit">
              سعر الوحدة<span>Unit Price</span>
            </th>
            <th className="inv-col-qty">
              الكمية<span>Qty</span>
            </th>
            <th className="inv-col-item">
              الصنف<span>Item</span>
            </th>
            <th className="inv-col-idx">#</th>
          </tr>
        </thead>
        <tbody>
          {data.lines.map((l, i) => (
            <tr key={`${l.name}-${i}`}>
              <td className="inv-col-total tabular-nums">{formatMoney(l.lineTotal)}</td>
              <td className="inv-col-unit tabular-nums">{formatMoney(l.unitPrice)}</td>
              <td className="inv-col-qty tabular-nums">{l.qty}</td>
              <td className="inv-col-item" dir="auto">
                <div className="inv-item-main">{lang === 'ar' ? l.nameAr || l.name : l.name || l.nameAr}</div>
                {l.name && l.nameAr && l.name !== l.nameAr && (
                  <div className="inv-item-sub">{lang === 'ar' ? l.name : l.nameAr}</div>
                )}
              </td>
              <td className="inv-col-idx tabular-nums">{i + 1}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals + thanks */}
      <div className="inv-bottom">
        <div className="inv-totals">
          <div className="inv-totals-row">
            <span className="inv-totals-val tabular-nums">{formatMoney(data.subtotal)}</span>
            <span className="inv-totals-lbl">المجموع الفرعي</span>
          </div>
          {data.discount > 0 && (
            <div className="inv-totals-row inv-totals-row--discount">
              <span className="inv-totals-val tabular-nums">- {formatMoney(data.discount)}</span>
              <span className="inv-totals-lbl">الخصم</span>
            </div>
          )}
          {data.vat > 0 && (
            <div className="inv-totals-row">
              <span className="inv-totals-val tabular-nums">{formatMoney(data.vat)}</span>
              <span className="inv-totals-lbl">ضريبة القيمة المضافة ({vatPct}%)</span>
            </div>
          )}
          <div className="inv-grand">
            <span className="inv-grand-val tabular-nums">{formatMoney(data.total)}</span>
            <span className="inv-grand-lbl">
              الإجمالي<small>Total</small>
            </span>
          </div>
          {(data.returnedTotal ?? 0) > 0 && (
            <>
              <div className="inv-totals-row inv-totals-row--return">
                <span className="inv-totals-val tabular-nums">- {formatMoney(data.returnedTotal ?? 0)}</span>
                <span className="inv-totals-lbl">
                  {lang === 'ar' ? 'مرتجعات الفاتورة' : 'Invoice Returns'}
                </span>
              </div>
              <div className="inv-totals-row inv-totals-row--net">
                <span className="inv-totals-val tabular-nums">
                  {formatMoney(
                    data.netGrandTotal ?? Math.max(0, data.total - (data.returnedTotal ?? 0))
                  )}
                </span>
                <span className="inv-totals-lbl">
                  {lang === 'ar' ? 'الصافي بعد المرتجع' : 'Net After Return'}
                </span>
              </div>
            </>
          )}
        </div>
        <div className="inv-vline inv-vline--tall" />
        <div className="inv-thanks">
          <ShoppingBag size={64} strokeWidth={1.3} className="inv-gold-icon" />
          <div className="inv-thanks-ar">شكرًا لتسوقكم من تلا</div>
          <div className="inv-thanks-en">Thank you for shopping with TALA</div>
          <svg className="inv-thanks-wave" viewBox="0 0 160 20" aria-hidden="true">
            <path d="M2 16 C40 2 80 22 158 6" fill="none" stroke="url(#invGoldA)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      </div>
    </div>
  );
};
