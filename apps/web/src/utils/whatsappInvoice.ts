/**
 * WhatsApp helpers for sending an invoice summary via click-to-chat (wa.me).
 * No third-party API or credentials involved: the message opens in the user's own WhatsApp.
 */

export interface WhatsAppInvoiceInput {
  lang: 'ar' | 'en';
  invoiceNo: string;
  date: Date | string;
  clientName: string;
  lines: { name: string; nameAr: string; qty: number; lineTotal: number }[];
  subtotal: number;
  discount: number;
  vat: number;
  total: number;
  returnedTotal?: number;
  netGrandTotal?: number;
  formatMoney: (n: number) => string;
  storeName?: string;
}

/**
 * Normalizes a phone number to international digits (no "+").
 * Local numbers (leading 0, or up to 10 digits) get the default country code (Egypt = 20).
 * Returns null when the result is not a plausible phone number.
 */
export const normalizeWhatsAppPhone = (raw: string, defaultCountryCode = '20'): string | null => {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hasPlusOrDoubleZero = trimmed.startsWith('+') || trimmed.replace(/\D/g, '').startsWith('00');
  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (!hasPlusOrDoubleZero) {
    if (digits.startsWith('0')) digits = defaultCountryCode + digits.slice(1);
    else if (digits.length <= 10) digits = defaultCountryCode + digits;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
};

const fmtDate = (d: Date | string): string => {
  const date = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const buildWhatsAppInvoiceMessage = (i: WhatsAppInvoiceInput): string => {
  const ar = i.lang === 'ar';
  const L = ar
    ? {
        invoice: 'فاتورة رقم',
        date: 'التاريخ',
        client: 'العميل',
        subtotal: 'المجموع الفرعي',
        discount: 'الخصم',
        vat: 'الضريبة',
        total: 'الإجمالي',
        returned: 'مرتجعات الفاتورة',
        netAfterReturn: 'الصافي بعد المرتجع',
        thanks: 'شكرًا لتسوقكم من تلا 🙏',
      }
    : {
        invoice: 'Invoice',
        date: 'Date',
        client: 'Client',
        subtotal: 'Subtotal',
        discount: 'Discount',
        vat: 'Tax',
        total: 'Total',
        returned: 'Invoice Returns',
        netAfterReturn: 'Net After Return',
        thanks: 'Thank you for shopping with TALA 🙏',
      };

  const rows = i.lines.map(
    (l, idx) =>
      `${idx + 1}) ${ar ? l.nameAr || l.name : l.name || l.nameAr} × ${l.qty} = ${i.formatMoney(l.lineTotal)}`,
  );

  return [
    `*${i.storeName || 'TALA'}*`,
    `${L.invoice}: *${i.invoiceNo}*`,
    `${L.date}: ${fmtDate(i.date)}`,
    `${L.client}: ${i.clientName}`,
    '──────────',
    ...rows,
    '──────────',
    `${L.subtotal}: ${i.formatMoney(i.subtotal)}`,
    ...(i.discount > 0 ? [`${L.discount}: -${i.formatMoney(i.discount)}`] : []),
    ...(i.vat > 0 ? [`${L.vat}: ${i.formatMoney(i.vat)}`] : []),
    `*${L.total}: ${i.formatMoney(i.total)}*`,
    ...((i.returnedTotal ?? 0) > 0
      ? [
          `${L.returned}: -${i.formatMoney(i.returnedTotal ?? 0)}`,
          `*${L.netAfterReturn}: ${i.formatMoney(
            i.netGrandTotal ?? Math.max(0, i.total - (i.returnedTotal ?? 0))
          )}*`,
        ]
      : []),
    '',
    L.thanks,
  ].join('\n');
};

export const buildWhatsAppUrl = (phoneDigits: string, message: string): string =>
  `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;

export interface WhatsAppOfferInput {
  lang: 'ar' | 'en';
  customerName?: string;
  storeName?: string;
  offerTitle?: string;
  productName?: string;
  originalPrice?: number;
  offerPrice?: number;
  discountPercent?: number | null;
  endsAt?: string;
  customBody?: string;
  formatMoney?: (n: number) => string;
}

export const buildWhatsAppOfferMessage = (o: WhatsAppOfferInput): string => {
  const ar = o.lang === 'ar';
  const greeting = o.customerName
    ? ar
      ? `مرحباً ${o.customerName} ✨`
      : `Hello ${o.customerName} ✨`
    : ar
      ? 'عميلنا العزيز ✨'
      : 'Dear Valued Client ✨';

  if (o.customBody && o.customBody.trim()) {
    return [`*${o.storeName || 'TALA'}*`, greeting, '', o.customBody.trim()].join('\n');
  }

  const lines: string[] = [`*${o.storeName || 'TALA'}*`, greeting, ''];
  if (o.offerTitle) lines.push(`🎁 *${o.offerTitle}*`);
  if (o.productName) lines.push(ar ? `الصنف: *${o.productName}*` : `Item: *${o.productName}*`);
  if (o.discountPercent) {
    lines.push(ar ? `خصم خاص: *${Math.round(o.discountPercent)}%*` : `Special Discount: *${Math.round(o.discountPercent)}% OFF*`);
  }
  if (o.originalPrice !== undefined && o.offerPrice !== undefined && o.formatMoney) {
    lines.push(
      ar
        ? `السعر: ~${o.formatMoney(o.originalPrice)}~ ⬅️ *${o.formatMoney(o.offerPrice)}*`
        : `Price: ~${o.formatMoney(o.originalPrice)}~ -> *${o.formatMoney(o.offerPrice)}*`,
    );
  }
  if (o.endsAt) {
    const dt = fmtDate(o.endsAt);
    if (dt) lines.push(ar ? `العرض سارٍ حتى: ${dt}` : `Valid until: ${dt}`);
  }
  lines.push('', ar ? 'يسعدنا تشريفكم في بوتيك تلا 💛' : 'We look forward to welcoming you at TALA 💛');
  return lines.join('\n');
};
