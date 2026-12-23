import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Search,
  FileText,
  User as UserIcon,
  Truck,
  ShoppingBag,
  Package,
  Printer,
  CornerDownLeft,
  Loader2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ModuleId } from '../../i18n/translations';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../services/apiClient';
import { formatCompactDateTime } from '../../utils/i18nFormatters';
import { Input } from '../ui/Input';
import { Badge, BadgeTone } from '../ui/Badge';
import { InvoicePreviewModal } from '../pos/InvoicePreviewModal';
import './global-search.css';

interface SearchInvoice {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  status: string;
  customer: { id: string; name: string; nameAr: string; phone: string } | null;
  items: Array<{
    sku: string;
    name: string;
    nameAr: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
}

interface SearchCustomer {
  id: string;
  name: string;
  nameAr: string;
  phone: string;
  tier: string;
  visitsCount: number;
  lifetimeSpend: number;
  marketingConsent: boolean;
}

interface SearchSupplier {
  id: string;
  name: string;
  nameAr: string;
  phone: string | null;
  email: string | null;
  origin: string | null;
  balance: number;
}

interface SearchPurchase {
  id: string;
  poNumber: string;
  status: string;
  totalCost: number;
  supplier: { id: string; name: string; nameAr: string; phone: string | null };
}

interface SearchProduct {
  variantId: string;
  productId: string;
  sku: string;
  name: string;
  nameAr: string;
  sellingPrice: number;
  originalPrice?: number;
  activeOffer?: {
    id: string;
    title?: string | null;
    originalPrice: number;
    offerPrice: number;
    discountPercent: number | null;
    endsAt: string;
  } | null;
  availableQty: number;
}

interface GlobalSearchResponse {
  invoices: SearchInvoice[];
  customers: SearchCustomer[];
  suppliers: SearchSupplier[];
  purchases: SearchPurchase[];
  products: SearchProduct[];
}

interface ActionEntry {
  key: string;
  onSelect: () => void;
}

const EMPTY_RESULTS: GlobalSearchResponse = {
  invoices: [],
  customers: [],
  suppliers: [],
  purchases: [],
  products: [],
};

function invoiceStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'COMPLETED':
      return 'success';
    case 'RETURNED':
    case 'VOID':
      return 'danger';
    default:
      return 'warning';
  }
}

function tierTone(tier: string): BadgeTone {
  if (tier === 'VIP') return 'gold';
  if (tier === 'GOLD') return 'warning';
  return 'neutral';
}

export const GlobalSearchBox: React.FC = () => {
  const { t, lang, formatMoney, setActiveModule, setGlobalSearch } = useApp();
  const { hasPermission } = useAuth();

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<GlobalSearchResponse>(EMPTY_RESULTS);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [previewInvoice, setPreviewInvoice] = useState<SearchInvoice | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestSeqRef = useRef(0);

  const canViewRevenue = hasPermission('revenue:view') || hasPermission('revenues:view');
  const canViewInventory = hasPermission('inventory:view');
  const canViewProducts = hasPermission('products:view');
  const canViewPos = hasPermission('pos:view');

  const closePopover = useCallback(() => {
    setOpen(false);
    setActiveIndex(-1);
  }, []);

  const navigateWithSearch = useCallback(
    (moduleId: ModuleId, searchTerm: string) => {
      setGlobalSearch(searchTerm);
      setActiveModule(moduleId);
      closePopover();
    },
    [setGlobalSearch, setActiveModule, closePopover]
  );

  // Global ⌘K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Outside click closes popover
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        closePopover();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [closePopover]);

  // Debounced live API search
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      requestSeqRef.current += 1;
      setResults(EMPTY_RESULTS);
      setLoading(false);
      setError(null);
      setActiveIndex(-1);
      return;
    }

    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(async () => {
      try {
        const res = await apiRequest<GlobalSearchResponse>(
          `/v1/search?q=${encodeURIComponent(trimmed)}`
        );
        if (seq !== requestSeqRef.current) return;
        setResults(res);
        setActiveIndex(0);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        setError(err instanceof Error ? err.message : lang === 'ar' ? 'تعذر البحث حالياً' : 'Search failed');
        setResults(EMPTY_RESULTS);
      } finally {
        if (seq === requestSeqRef.current) setLoading(false);
      }
    }, 220);

    return () => window.clearTimeout(timer);
  }, [query, lang]);

  const flatActions = useMemo<ActionEntry[]>(() => {
    const list: ActionEntry[] = [];

    results.invoices.forEach((inv) => {
      list.push({
        key: `inv-${inv.id}`,
        onSelect: () => {
          if (canViewRevenue) {
            navigateWithSearch('revenue', inv.invoiceNumber);
          } else {
            setPreviewInvoice(inv);
            closePopover();
          }
        },
      });
    });

    results.customers.forEach((c) => {
      list.push({
        key: `cust-${c.id}`,
        onSelect: () => navigateWithSearch('customers', c.phone || c.name),
      });
    });

    results.suppliers.forEach((s) => {
      list.push({
        key: `sup-${s.id}`,
        onSelect: () => navigateWithSearch('suppliers', s.phone || s.name),
      });
    });

    results.purchases.forEach((po) => {
      list.push({
        key: `po-${po.id}`,
        onSelect: () => navigateWithSearch('purchases', po.poNumber),
      });
    });

    results.products.forEach((p) => {
      list.push({
        key: `prod-${p.variantId}`,
        onSelect: () => {
          if (canViewInventory) navigateWithSearch('inventory', p.sku);
          else if (canViewProducts) navigateWithSearch('products', p.sku);
          else if (canViewPos) navigateWithSearch('pos', p.sku);
        },
      });
    });

    return list;
  }, [results, canViewRevenue, canViewInventory, canViewProducts, canViewPos, navigateWithSearch, closePopover]);

  const indexMap = useMemo(() => {
    const map = new Map<string, number>();
    flatActions.forEach((entry, idx) => map.set(entry.key, idx));
    return map;
  }, [flatActions]);

  const totalHits = flatActions.length;

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePopover();
      inputRef.current?.blur();
      return;
    }

    if (!open) setOpen(true);

    if (e.key === 'ArrowDown' && totalHits > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % totalHits);
      return;
    }

    if (e.key === 'ArrowUp' && totalHits > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? totalHits - 1 : prev - 1));
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const target =
        activeIndex >= 0 && flatActions[activeIndex]
          ? flatActions[activeIndex]
          : flatActions[0];
      if (target) {
        target.onSelect();
      } else if (query.trim()) {
        setGlobalSearch(query.trim());
        closePopover();
      }
    }
  };

  const trailingControl = query ? (
    <button
      type="button"
      className="input-clear-btn"
      onClick={() => {
        setQuery('');
        setResults(EMPTY_RESULTS);
        inputRef.current?.focus();
      }}
      aria-label={lang === 'ar' ? 'مسح البحث' : 'Clear search'}
      title={lang === 'ar' ? 'مسح البحث' : 'Clear search'}
    >
      <X size={12} />
    </button>
  ) : (
    <kbd className="kbd-shortcut" aria-hidden="true">⌘K</kbd>
  );

  const trimmedQuery = query.trim();

  return (
    <div ref={rootRef} className="gs-root">
      <Input
        ref={inputRef}
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={handleInputKeyDown}
        placeholder={t.searchPlaceholder}
        icon={<Search size={15} />}
        rightAction={trailingControl}
        aria-label={t.searchPlaceholder}
        aria-expanded={open}
        autoComplete="off"
      />

      {open && (
        <div
          className="gs-popover"
          role="listbox"
          aria-label={lang === 'ar' ? 'نتائج البحث الشامل' : 'Global search results'}
        >
          <div className="gs-meta-bar">
            <span>
              {!trimmedQuery
                ? lang === 'ar'
                  ? 'ابحث مباشرة في الفواتير، الجوالات، العملاء، الموردين، والأصناف'
                  : 'Instant search across invoices, phones, clients, suppliers & SKUs'
                : loading
                ? lang === 'ar'
                  ? 'جارٍ البحث...'
                  : 'Searching...'
                : lang === 'ar'
                ? `${totalHits} نتيجة مطابقة`
                : `${totalHits} matching results`}
            </span>
            <span className="gs-kbd-hints">
              <span>↑↓</span>
              <CornerDownLeft size={12} />
              <span>Esc</span>
            </span>
          </div>

          {!trimmedQuery ? (
            <div className="gs-tips">
              <span className="gs-tip-chip">
                {lang === 'ar' ? 'رقم الفاتورة: INV-2026' : 'Invoice #: INV-2026'}
              </span>
              <span className="gs-tip-chip">
                {lang === 'ar' ? 'الجوال: 010 / ٠١٠ / +20' : 'Mobile: 010 / ٠١٠ / +20'}
              </span>
              <span className="gs-tip-chip">
                {lang === 'ar' ? 'اسم العميل أو المورد' : 'Client or Supplier Name'}
              </span>
              <span className="gs-tip-chip">
                {lang === 'ar' ? 'أمر شراء: PO- / رمز صنف' : 'PO # / SKU / Barcode'}
              </span>
            </div>
          ) : loading && totalHits === 0 ? (
            <div className="gs-empty" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Loader2 size={16} className="gs-spin" />
              <span>{lang === 'ar' ? 'جارٍ البحث في السجلات...' : 'Searching records...'}</span>
            </div>
          ) : error ? (
            <div className="gs-empty" style={{ color: 'var(--status-danger)' }}>{error}</div>
          ) : totalHits === 0 ? (
            <div className="gs-empty">
              {lang === 'ar'
                ? `لا توجد نتائج مطابقة لـ "${trimmedQuery}"`
                : `No matching records for "${trimmedQuery}"`}
            </div>
          ) : (
            <div className="gs-list">
              {results.invoices.length > 0 && (
                <div>
                  <div className="gs-section-title">
                    <span>{lang === 'ar' ? 'فواتير المبيعات' : 'Sales Invoices'}</span>
                    <span>{results.invoices.length}</span>
                  </div>
                  {results.invoices.map((inv) => {
                    const idx = indexMap.get(`inv-${inv.id}`) ?? -1;
                    const custLabel = inv.customer
                      ? lang === 'ar'
                        ? inv.customer.nameAr || inv.customer.name
                        : inv.customer.name
                      : t.pos.walkIn;
                    return (
                      <div
                        key={inv.id}
                        role="option"
                        aria-selected={activeIndex === idx}
                        className={`gs-item ${activeIndex === idx ? 'is-active' : ''}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => flatActions[idx]?.onSelect()}
                      >
                        <div className="gs-item-main">
                          <span className="gs-icon-chip">
                            <FileText size={15} />
                          </span>
                          <div className="gs-text">
                            <div className="gs-primary">
                              <span className="gs-code">{inv.invoiceNumber}</span>
                              <span>{custLabel}</span>
                            </div>
                            <div className="gs-secondary">
                              {inv.customer?.phone && <span className="gs-ltr">{inv.customer.phone}</span>}
                              <span className="gs-ltr">{formatCompactDateTime(inv.createdAt, lang)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="gs-item-end">
                          <span className="gs-amount">{formatMoney(inv.grandTotal)}</span>
                          <Badge tone={invoiceStatusTone(inv.status)}>{inv.status}</Badge>
                          <button
                            type="button"
                            className="gs-preview-btn"
                            title={lang === 'ar' ? 'معاينة / طباعة الفاتورة' : 'Preview / Print Invoice'}
                            aria-label={lang === 'ar' ? 'معاينة / طباعة الفاتورة' : 'Preview / Print Invoice'}
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewInvoice(inv);
                              closePopover();
                            }}
                          >
                            <Printer size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {results.customers.length > 0 && (
                <div>
                  <div className="gs-section-title">
                    <span>{lang === 'ar' ? 'العملاء' : 'Clients'}</span>
                    <span>{results.customers.length}</span>
                  </div>
                  {results.customers.map((c) => {
                    const idx = indexMap.get(`cust-${c.id}`) ?? -1;
                    return (
                      <div
                        key={c.id}
                        role="option"
                        aria-selected={activeIndex === idx}
                        className={`gs-item ${activeIndex === idx ? 'is-active' : ''}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => flatActions[idx]?.onSelect()}
                      >
                        <div className="gs-item-main">
                          <span className="gs-icon-chip">
                            <UserIcon size={15} />
                          </span>
                          <div className="gs-text">
                            <div className="gs-primary">
                              <span>{lang === 'ar' ? c.nameAr || c.name : c.name}</span>
                              <Badge tone={tierTone(c.tier)}>{c.tier}</Badge>
                            </div>
                            <div className="gs-secondary">
                              <span className="gs-ltr">{c.phone}</span>
                              <span>
                                {lang === 'ar' ? `${c.visitsCount} زيارة` : `${c.visitsCount} visits`}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="gs-item-end">
                          <span className="gs-amount">{formatMoney(c.lifetimeSpend)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {results.suppliers.length > 0 && (
                <div>
                  <div className="gs-section-title">
                    <span>{lang === 'ar' ? 'الموردون' : 'Suppliers'}</span>
                    <span>{results.suppliers.length}</span>
                  </div>
                  {results.suppliers.map((s) => {
                    const idx = indexMap.get(`sup-${s.id}`) ?? -1;
                    return (
                      <div
                        key={s.id}
                        role="option"
                        aria-selected={activeIndex === idx}
                        className={`gs-item ${activeIndex === idx ? 'is-active' : ''}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => flatActions[idx]?.onSelect()}
                      >
                        <div className="gs-item-main">
                          <span className="gs-icon-chip">
                            <Truck size={15} />
                          </span>
                          <div className="gs-text">
                            <div className="gs-primary">
                              <span>{lang === 'ar' ? s.nameAr || s.name : s.name}</span>
                            </div>
                            <div className="gs-secondary">
                              {s.phone && <span className="gs-ltr">{s.phone}</span>}
                              {s.origin && <span>{s.origin}</span>}
                            </div>
                          </div>
                        </div>
                        <div className="gs-item-end">
                          <span className="gs-amount">{formatMoney(s.balance)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {results.purchases.length > 0 && (
                <div>
                  <div className="gs-section-title">
                    <span>{lang === 'ar' ? 'أوامر الشراء' : 'Purchase Orders'}</span>
                    <span>{results.purchases.length}</span>
                  </div>
                  {results.purchases.map((po) => {
                    const idx = indexMap.get(`po-${po.id}`) ?? -1;
                    return (
                      <div
                        key={po.id}
                        role="option"
                        aria-selected={activeIndex === idx}
                        className={`gs-item ${activeIndex === idx ? 'is-active' : ''}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => flatActions[idx]?.onSelect()}
                      >
                        <div className="gs-item-main">
                          <span className="gs-icon-chip">
                            <ShoppingBag size={15} />
                          </span>
                          <div className="gs-text">
                            <div className="gs-primary">
                              <span className="gs-code">{po.poNumber}</span>
                              <span>
                                {lang === 'ar'
                                  ? po.supplier.nameAr || po.supplier.name
                                  : po.supplier.name}
                              </span>
                            </div>
                            {po.supplier.phone && (
                              <div className="gs-secondary">
                                <span className="gs-ltr">{po.supplier.phone}</span>
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="gs-item-end">
                          <span className="gs-amount">{formatMoney(po.totalCost)}</span>
                          <Badge tone={po.status === 'RECEIVED' ? 'success' : 'gold'}>
                            {po.status}
                          </Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {results.products.length > 0 && (
                <div>
                  <div className="gs-section-title">
                    <span>{lang === 'ar' ? 'المنتجات والباركود' : 'Products & SKUs'}</span>
                    <span>{results.products.length}</span>
                  </div>
                  {results.products.map((p) => {
                    const idx = indexMap.get(`prod-${p.variantId}`) ?? -1;
                    return (
                      <div
                        key={p.variantId}
                        role="option"
                        aria-selected={activeIndex === idx}
                        className={`gs-item ${activeIndex === idx ? 'is-active' : ''}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => flatActions[idx]?.onSelect()}
                      >
                        <div className="gs-item-main">
                          <span className="gs-icon-chip">
                            <Package size={15} />
                          </span>
                          <div className="gs-text">
                            <div className="gs-primary">
                              <span className="gs-code">{p.sku}</span>
                              <span>{lang === 'ar' ? p.nameAr || p.name : p.name}</span>
                            </div>
                            <div className="gs-secondary">
                              <span>
                                {lang === 'ar'
                                  ? `المتاح: ${p.availableQty}`
                                  : `Stock: ${p.availableQty}`}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="gs-item-end">
                          {p.activeOffer ? (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <Badge tone="gold" dot={false}>
                                  -{Math.round(p.activeOffer.discountPercent ?? 0)}%
                                </Badge>
                                <span className="gs-amount" style={{ color: 'var(--gold-primary)' }}>
                                  {formatMoney(Number(p.activeOffer.offerPrice))}
                                </span>
                              </div>
                              <span
                                className="tabular-nums"
                                style={{ fontSize: 11, color: 'var(--text-muted)', textDecoration: 'line-through' }}
                              >
                                {formatMoney(Number(p.activeOffer.originalPrice ?? p.originalPrice ?? p.sellingPrice))}
                              </span>
                            </div>
                          ) : (
                            <span className="gs-amount">{formatMoney(Number(p.sellingPrice))}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {previewInvoice && (
        <InvoicePreviewModal
          open={true}
          onClose={() => setPreviewInvoice(null)}
          invoiceNo={previewInvoice.invoiceNumber}
          date={previewInvoice.createdAt}
          clientName={
            previewInvoice.customer
              ? lang === 'ar'
                ? previewInvoice.customer.nameAr || previewInvoice.customer.name
                : previewInvoice.customer.name
              : t.pos.walkIn
          }
          clientPhone={previewInvoice.customer?.phone ?? undefined}
          lines={previewInvoice.items.map((it) => ({
            sku: it.sku,
            name: it.name,
            nameAr: it.nameAr,
            qty: it.quantity,
            unitPrice: it.unitPrice,
            lineTotal: it.lineTotal,
          }))}
          subtotal={Number(previewInvoice.subtotal)}
          discount={Number(previewInvoice.discountTotal)}
          vat={Number(previewInvoice.taxTotal)}
          total={Number(previewInvoice.grandTotal)}
        />
      )}
    </div>
  );
};
