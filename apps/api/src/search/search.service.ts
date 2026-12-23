import { Injectable } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { buildPhoneSearchTerms, toAsciiDigits } from '../customers/phone.util';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  private hasAnyPermission(actor: AuthenticatedUser, ...codes: string[]): boolean {
    if (actor.roles.includes('SUPER_ADMIN')) return true;
    const perms = new Set(actor.permissions.map((p) => p.replace('.', ':')));
    return codes.some((c) => perms.has(c.replace('.', ':')));
  }

  async searchAll(actor: AuthenticatedUser, rawQuery: string) {
    const q = rawQuery.trim();
    if (!q) {
      return { invoices: [], customers: [], suppliers: [], purchases: [], products: [] };
    }

    const asciiQ = toAsciiDigits(q);
    const phoneTerms = buildPhoneSearchTerms(q);
    const codeQueries = asciiQ && asciiQ !== q ? [q, asciiQ] : [q];

    const canInvoices = this.hasAnyPermission(actor, 'invoices:view');
    const canCustomers = this.hasAnyPermission(actor, 'customers:view');
    const canSuppliers = this.hasAnyPermission(actor, 'suppliers:view');
    const canPurchases = this.hasAnyPermission(actor, 'purchases:view');
    const canProducts = this.hasAnyPermission(actor, 'products:view', 'inventory:view', 'pos:view');

    const [invoices, customers, suppliers, purchases, variants] = await Promise.all([
      canInvoices
        ? this.prisma.salesInvoice.findMany({
            where: {
              storeId: actor.storeId,
              OR: [
                ...codeQueries.map((term) => ({
                  invoiceNumber: { contains: term, mode: 'insensitive' as const },
                })),
                { customer: { name: { contains: q, mode: 'insensitive' as const } } },
                { customer: { nameAr: { contains: q } } },
                ...phoneTerms.map((term) => ({ customer: { phone: { contains: term } } })),
              ],
            },
            take: 6,
            orderBy: { createdAt: 'desc' },
            include: {
              customer: { select: { id: true, name: true, nameAr: true, phone: true } },
              items: {
                include: {
                  variant: {
                    select: {
                      sku: true,
                      product: { select: { name: true, nameAr: true } },
                    },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),

      canCustomers
        ? this.prisma.customer.findMany({
            where: {
              isActive: true,
              OR: [
                { name: { contains: q, mode: 'insensitive' as const } },
                { nameAr: { contains: q } },
                { email: { contains: q, mode: 'insensitive' as const } },
                ...phoneTerms.map((term) => ({ phone: { contains: term } })),
              ],
            },
            take: 6,
            orderBy: { visitsCount: 'desc' },
            select: {
              id: true,
              name: true,
              nameAr: true,
              phone: true,
              tier: true,
              visitsCount: true,
              lifetimeSpend: true,
              marketingConsent: true,
            },
          })
        : Promise.resolve([]),

      canSuppliers
        ? this.prisma.supplier.findMany({
            where: {
              isArchived: false,
              OR: [
                { name: { contains: q, mode: 'insensitive' as const } },
                { nameAr: { contains: q } },
                { email: { contains: q, mode: 'insensitive' as const } },
                { origin: { contains: q, mode: 'insensitive' as const } },
                ...phoneTerms.map((term) => ({ phone: { contains: term } })),
              ],
            },
            take: 6,
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              name: true,
              nameAr: true,
              phone: true,
              email: true,
              origin: true,
              balance: true,
            },
          })
        : Promise.resolve([]),

      canPurchases
        ? this.prisma.purchaseOrder.findMany({
            where: {
              storeId: actor.storeId,
              OR: [
                ...codeQueries.map((term) => ({
                  poNumber: { contains: term, mode: 'insensitive' as const },
                })),
                { supplier: { name: { contains: q, mode: 'insensitive' as const } } },
                { supplier: { nameAr: { contains: q } } },
                ...phoneTerms.map((term) => ({ supplier: { phone: { contains: term } } })),
              ],
            },
            take: 6,
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              poNumber: true,
              status: true,
              totalCost: true,
              supplier: { select: { id: true, name: true, nameAr: true, phone: true } },
            },
          })
        : Promise.resolve([]),

      canProducts
        ? this.prisma.productVariant.findMany({
            where: {
              isActive: true,
              product: { isArchived: false },
              OR: [
                ...codeQueries.map((term) => ({
                  sku: { contains: term, mode: 'insensitive' as const },
                })),
                ...codeQueries.map((term) => ({
                  barcodes: { some: { code: { contains: term } } },
                })),
                { product: { name: { contains: q, mode: 'insensitive' as const } } },
                { product: { nameAr: { contains: q } } },
              ],
            },
            take: 6,
            orderBy: { createdAt: 'desc' },
            include: {
              product: { select: { name: true, nameAr: true, sellingPrice: true } },
              prices: { where: { isActive: true }, orderBy: { effectiveAt: 'desc' }, take: 1 },
              inventoryBalances: { where: { storeId: actor.storeId }, take: 1 },
            },
          })
        : Promise.resolve([]),
    ]);

    const now = new Date();
    const activeOffers =
      variants.length > 0 && this.prisma.productOffer?.findMany
        ? await this.prisma.productOffer.findMany({
            where: {
              storeId: actor.storeId,
              variantId: { in: variants.map((v: any) => v.id) },
              isActive: true,
              startsAt: { lte: now },
              endsAt: { gte: now },
            },
            orderBy: { createdAt: 'desc' },
          })
        : [];
    const offerByVariant = new Map<string, (typeof activeOffers)[number]>();
    for (const o of activeOffers) {
      if (!offerByVariant.has(o.variantId)) offerByVariant.set(o.variantId, o);
    }

    return {
      invoices: invoices.map((inv: any) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        createdAt: inv.createdAt,
        subtotal: Number(inv.subtotal),
        discountTotal: Number(inv.discountTotal),
        taxTotal: Number(inv.taxTotal),
        grandTotal: Number(inv.grandTotal),
        status: inv.status,
        customer: inv.customer,
        items: (inv.items ?? []).map((it: any) => ({
          sku: it.variant?.sku ?? '',
          name: it.variant?.product?.name ?? 'Item',
          nameAr: it.variant?.product?.nameAr ?? 'صنف',
          quantity: it.quantity,
          unitPrice: Number(it.unitPrice ?? it.lineTotal),
          lineTotal: Number(it.lineTotal),
        })),
      })),
      customers: customers.map((c: any) => ({
        ...c,
        lifetimeSpend: Number(c.lifetimeSpend),
      })),
      suppliers: suppliers.map((s: any) => ({
        ...s,
        balance: Number(s.balance),
      })),
      purchases: purchases.map((po: any) => ({
        ...po,
        totalCost: Number(po.totalCost),
      })),
      products: variants.map((v: any) => {
        const regularPrice = Number(
          v.prices?.[0]?.retailPrice ?? v.sellingPrice ?? v.product.sellingPrice
        );
        const offer = offerByVariant.get(v.id);
        return {
          variantId: v.id,
          productId: v.productId,
          sku: v.sku,
          name: v.product.name,
          nameAr: v.product.nameAr,
          originalPrice: regularPrice,
          sellingPrice: offer ? Number(offer.offerPrice) : regularPrice,
          activeOffer: offer
            ? {
                id: offer.id,
                title: offer.title,
                originalPrice: Number(offer.originalPrice),
                offerPrice: Number(offer.offerPrice),
                discountPercent: offer.discountPercent ? Number(offer.discountPercent) : null,
                endsAt: offer.endsAt,
              }
            : null,
          availableQty: v.inventoryBalances?.[0]?.quantity ?? 0,
        };
      }),
    };
  }
}
