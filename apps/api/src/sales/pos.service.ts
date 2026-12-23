import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { CashMovementType, FinancialChannel, InvoiceStatus, ShiftStatus } from '@prisma/client';
import { Decimal, dMoney } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InventoryService } from '../inventory/inventory.service';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { PosCheckoutDto, PosSearchQueryDto } from './dto/sales.dto';

@Injectable()
export class PosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly auditService: AuditService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService
  ) {}

  async searchProducts(actor: AuthenticatedUser, query: PosSearchQueryDto) {
    const q = query.q?.trim();
    const now = new Date();

    const variants = await this.prisma.productVariant.findMany({
      where: {
        isActive: true,
        product: {
          isArchived: false,
          isActive: true,
          ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        },
        ...(q
          ? {
              OR: [
                { sku: { contains: q, mode: 'insensitive' as const } },
                { barcodes: { some: { code: { contains: q } } } },
                { product: { name: { contains: q, mode: 'insensitive' as const } } },
                { product: { nameAr: { contains: q } } },
              ],
            }
          : {}),
      },
      take: 60,
      include: {
        product: { include: { category: true, brand: true, images: true } },
        barcodes: true,
        prices: { where: { isActive: true }, orderBy: { effectiveAt: 'desc' }, take: 1 },
        inventoryBalances: { where: { storeId: actor.storeId } },
      },
    });

    const activeOffers = this.prisma.productOffer?.findMany
      ? await this.prisma.productOffer.findMany({
          where: {
            storeId: actor.storeId,
            variantId: { in: variants.map((v) => v.id) },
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

    return variants.map((v) => {
      const bal = v.inventoryBalances[0];
      const regularPrice = Number(
        v.prices[0]?.retailPrice ?? v.sellingPrice ?? v.product.sellingPrice
      );
      const offer = offerByVariant.get(v.id);
      const sellingPrice = offer ? Number(offer.offerPrice) : regularPrice;
      const imageUrl =
        v.product.images?.find((img) => img.isPrimary)?.url ??
        v.product.images?.[0]?.url ??
        null;
      return {
        variantId: v.id,
        productId: v.productId,
        sku: v.sku,
        barcode: v.barcodes[0]?.code ?? '',
        name: v.product.name,
        nameAr: v.product.nameAr,
        variantName: v.variantName,
        variantNameAr: v.variantNameAr,
        category: v.product.category,
        brand: v.product.brand,
        imageUrl,
        sellingPrice,
        originalPrice: regularPrice,
        activeOffer: offer
          ? {
              id: offer.id,
              title: offer.title,
              offerPrice: Number(offer.offerPrice),
              discountPercent: offer.discountPercent ? Number(offer.discountPercent) : null,
              endsAt: offer.endsAt,
            }
          : null,
        minSellingPrice: Number(v.minSellingPrice ?? v.product.minSellingPrice),
        taxRate: v.product.isTaxable ? Number(v.product.taxRate) : 0,
        isTaxable: v.product.isTaxable,
        availableQty: bal?.quantity ?? 0,
      };
    });
  }

  listPaymentMethods() {
    return this.prisma.paymentMethod.findMany({
      where: { isActive: true, code: { not: 'MADA' } },
      orderBy: { code: 'asc' },
    });
  }

  async checkout(actor: AuthenticatedUser, dto: PosCheckoutDto, ipAddress?: string) {
    const existingIdem = await this.prisma.salesInvoice.findUnique({
      where: {
        storeId_idempotencyKey: {
          storeId: actor.storeId,
          idempotencyKey: dto.idempotencyKey,
        },
      },
    });
    if (existingIdem) {
      throw new ConflictException('Duplicate checkout request (idempotencyKey already used)');
    }

    let invoice: any;
    try {
      invoice = await this.prisma.$transaction(async (tx) => {
      // 1. Validate open cash shift
      const shift = dto.cashShiftId
        ? await tx.cashShift.findFirst({
            where: { id: dto.cashShiftId, storeId: actor.storeId, status: ShiftStatus.OPEN },
          })
        : await tx.cashShift.findFirst({
            where: { storeId: actor.storeId, status: ShiftStatus.OPEN },
            orderBy: { openedAt: 'desc' },
          });

      if (!shift) {
        throw new BadRequestException('An open cash register shift is required for POS checkout');
      }

      // 2. Validate discount authorization against DiscountRule (server-verified approver)
      const discountRule = await tx.discountRule?.findFirst?.({ where: { isActive: true } });
      const maxWithoutApproval = new Decimal(
        discountRule?.maxPercentWithoutApproval?.toString() ?? '10'
      );

      let canApproveDiscount =
        actor.roles.includes('SUPER_ADMIN') ||
        actor.roles.includes('OWNER') ||
        actor.roles.includes('STORE_MANAGER') ||
        actor.permissions.some((p) => p.replace('.', ':') === 'pos:approve_discount');

      if (!canApproveDiscount && dto.discountApprovedById) {
        const approver = await tx.user.findUnique({
          where: { id: dto.discountApprovedById },
          include: {
            roles: {
              include: {
                role: { include: { permissions: { include: { permission: true } } } },
              },
            },
          },
        });
        if (approver && approver.isActive && approver.storeId === actor.storeId) {
          const approverRoles = approver.roles.map((r: any) => r.role.code);
          const approverPerms = approver.roles.flatMap((r: any) =>
            r.role.permissions.map((rp: any) => rp.permission.code.replace('.', ':'))
          );
          canApproveDiscount =
            approverRoles.includes('SUPER_ADMIN') ||
            approverRoles.includes('OWNER') ||
            approverRoles.includes('STORE_MANAGER') ||
            approverPerms.includes('pos:approve_discount');
        }
      }

      const invoiceDiscountPct = new Decimal(dto.discountPercent ?? 0);
      if (invoiceDiscountPct.gt(maxWithoutApproval) && !canApproveDiscount) {
        throw new ForbiddenException(
          `Invoice discount (${invoiceDiscountPct.toFixed(2)}%) exceeds limit (${maxWithoutApproval.toFixed(2)}%) without supervisor approval`
        );
      }

      for (const line of dto.items) {
        const linePct = new Decimal(line.discountPercent ?? 0);
        if (linePct.gt(maxWithoutApproval) && !canApproveDiscount) {
          throw new ForbiddenException(
            `Line discount (${linePct.toFixed(2)}%) exceeds limit (${maxWithoutApproval.toFixed(2)}%) without supervisor approval`
          );
        }
      }

      // 3. Validate customer if provided
      if (dto.customerId) {
        const cust = await tx.customer.findUnique({ where: { id: dto.customerId } });
        if (!cust || !cust.isActive) {
          throw new NotFoundException('Customer not found or inactive');
        }
      }

      // 4. Validate payment methods & load server prices
      const invoiceNumber = `INV-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 899999)}`;

      let subtotal = new Decimal(0);
      let totalLineDiscount = new Decimal(0);

      const computedLines: {
        variantId: string;
        quantity: number;
        unitPrice: Decimal;
        lineGross: Decimal;
        lineDiscount: Decimal;
        lineNetAfterLineDiscount: Decimal;
        taxRate: Decimal;
        minSellingPrice: Decimal;
      }[] = [];

      for (const item of dto.items) {
        const variant = await tx.productVariant.findUnique({
          where: { id: item.variantId },
          include: {
            product: true,
            prices: { where: { isActive: true }, orderBy: { effectiveAt: 'desc' }, take: 1 },
          },
        });
        if (!variant || !variant.isActive || variant.product.isArchived) {
          throw new NotFoundException(`Active variant ${item.variantId} not found`);
        }

        const regularPrice = dMoney(
          variant.prices[0]?.retailPrice?.toString() ??
            variant.sellingPrice?.toString() ??
            variant.product.sellingPrice.toString()
        );
        const nowTs = new Date();
        const activeOffer = tx.productOffer?.findFirst
          ? await tx.productOffer.findFirst({
              where: {
                storeId: actor.storeId,
                variantId: variant.id,
                isActive: true,
                startsAt: { lte: nowTs },
                endsAt: { gte: nowTs },
              },
              orderBy: { createdAt: 'desc' },
            })
          : null;
        const unitPrice = activeOffer
          ? dMoney(activeOffer.offerPrice.toString())
          : regularPrice;
        const minSellingPrice = activeOffer
          ? unitPrice
          : dMoney(
              variant.minSellingPrice?.toString() ?? variant.product.minSellingPrice.toString()
            );
        const taxRate = variant.product.isTaxable
          ? new Decimal(variant.product.taxRate.toString())
          : new Decimal(0);

        const lineGross = dMoney(unitPrice.mul(item.quantity));
        const lineDiscPct = new Decimal(item.discountPercent ?? 0).div(100);
        const lineDiscount = dMoney(lineGross.mul(lineDiscPct));
        const lineNet = dMoney(lineGross.minus(lineDiscount));

        subtotal = subtotal.plus(lineGross);
        totalLineDiscount = totalLineDiscount.plus(lineDiscount);

        computedLines.push({
          variantId: variant.id,
          quantity: item.quantity,
          unitPrice,
          lineGross,
          lineDiscount,
          lineNetAfterLineDiscount: lineNet,
          taxRate,
          minSellingPrice,
        });
      }

      const afterLineDiscounts = dMoney(subtotal.minus(totalLineDiscount));
      const extraInvoiceDiscount = dMoney(
        afterLineDiscounts.mul(invoiceDiscountPct.div(100))
      );
      const discountTotal = dMoney(totalLineDiscount.plus(extraInvoiceDiscount));

      // Allocate extra invoice discount proportionally and compute per-line tax & total
      let taxTotal = new Decimal(0);
      let grandTotal = new Decimal(0);
      const finalizedItems: {
        variantId: string;
        quantity: number;
        unitPrice: Decimal;
        discountAmount: Decimal;
        taxRate: Decimal;
        taxAmount: Decimal;
        lineTotal: Decimal;
      }[] = [];

      let allocatedExtraSoFar = new Decimal(0);
      for (let idx = 0; idx < computedLines.length; idx++) {
        const cl = computedLines[idx];
        const isLastLine = idx === computedLines.length - 1;
        const shareExtra =
          afterLineDiscounts.gt(0) && extraInvoiceDiscount.gt(0)
            ? isLastLine
              ? dMoney(extraInvoiceDiscount.minus(allocatedExtraSoFar))
              : dMoney(
                  cl.lineNetAfterLineDiscount.div(afterLineDiscounts).mul(extraInvoiceDiscount)
                )
            : new Decimal(0);
        allocatedExtraSoFar = allocatedExtraSoFar.plus(shareExtra);
        const totalItemDiscount = dMoney(cl.lineDiscount.plus(shareExtra));
        const netTaxable = dMoney(Decimal.max(0, cl.lineGross.minus(totalItemDiscount)));

        // Verify minimum selling price unless supervisor approved
        const effectiveUnitNet = netTaxable.div(cl.quantity);
        if (effectiveUnitNet.lt(cl.minSellingPrice) && !canApproveDiscount) {
          throw new ForbiddenException('Discounted unit price violates minimum selling price');
        }

        const taxAmount = dMoney(netTaxable.mul(cl.taxRate));
        const lineTotal = dMoney(netTaxable.plus(taxAmount));

        taxTotal = taxTotal.plus(taxAmount);
        grandTotal = grandTotal.plus(lineTotal);

        finalizedItems.push({
          variantId: cl.variantId,
          quantity: cl.quantity,
          unitPrice: cl.unitPrice,
          discountAmount: totalItemDiscount,
          taxRate: cl.taxRate,
          taxAmount,
          lineTotal,
        });
      }

      subtotal = dMoney(subtotal);
      taxTotal = dMoney(taxTotal);
      grandTotal = dMoney(grandTotal);

      // 5. Validate Payments sum matches grandTotal
      let paymentSum = new Decimal(0);
      const resolvedPayments: {
        paymentMethodId: string;
        code: string;
        isPhysicalCash: boolean;
        amount: Decimal;
        reference?: string;
      }[] = [];

      for (const p of dto.payments) {
        const code = p.paymentMethodCode.trim().toUpperCase();
        if (code === 'MADA') {
          throw new BadRequestException(`Unsupported or inactive payment method: ${code}`);
        }
        const pm = await tx.paymentMethod.findUnique({ where: { code } });
        if (!pm || !pm.isActive) {
          throw new BadRequestException(`Unsupported or inactive payment method: ${code}`);
        }
        const amt = dMoney(p.amount);
        paymentSum = paymentSum.plus(amt);
        resolvedPayments.push({
          paymentMethodId: pm.id,
          code: pm.code,
          isPhysicalCash: pm.isPhysicalCash,
          amount: amt,
          reference: p.reference?.trim(),
        });
      }

      paymentSum = dMoney(paymentSum);
      if (!paymentSum.equals(grandTotal)) {
        throw new BadRequestException(
          `Payment total (${paymentSum.toFixed(2)}) must equal invoice grandTotal (${grandTotal.toFixed(2)})`
        );
      }

      // 6. Create SalesInvoice shell
      const createdInvoice = await tx.salesInvoice.create({
        data: {
          storeId: actor.storeId,
          cashierId: actor.id,
          cashShiftId: shift.id,
          customerId: dto.customerId ?? null,
          approvedById: dto.discountApprovedById ?? null,
          invoiceNumber,
          idempotencyKey: dto.idempotencyKey,
          currency: 'EGP',
          subtotal: subtotal.toNumber(),
          discountTotal: discountTotal.toNumber(),
          taxTotal: taxTotal.toNumber(),
          grandTotal: grandTotal.toNumber(),
          status: InvoiceStatus.COMPLETED,
        },
      });

      // 7. Deduct Inventory via Phase D Engine and create SalesInvoiceItems with historical MWAC unitCost
      const createdItems = [];
      for (const fi of finalizedItems) {
        const unitCost = await this.inventoryService.applySaleDeductionInTx(tx, {
          storeId: actor.storeId,
          variantId: fi.variantId,
          quantity: fi.quantity,
          userId: actor.id,
          invoiceId: createdInvoice.id,
          invoiceNumber,
        });

        const invItem = await tx.salesInvoiceItem.create({
          data: {
            salesInvoiceId: createdInvoice.id,
            variantId: fi.variantId,
            quantity: fi.quantity,
            unitPrice: fi.unitPrice.toNumber(),
            unitCost: unitCost.toNumber(),
            discountAmount: fi.discountAmount.toNumber(),
            taxRate: fi.taxRate.toNumber(),
            taxAmount: fi.taxAmount.toNumber(),
            lineTotal: fi.lineTotal.toNumber(),
          },
        });
        createdItems.push(invItem);
      }

      // 8. Record Payments & ONLY physical cash movements
      const createdPayments = [];
      for (const rp of resolvedPayments) {
        const payRow = await tx.payment.create({
          data: {
            salesInvoiceId: createdInvoice.id,
            paymentMethodId: rp.paymentMethodId,
            amount: rp.amount.toNumber(),
            reference: rp.reference,
            isRefund: false,
          },
        });
        createdPayments.push(payRow);

        if (rp.isPhysicalCash) {
          await tx.cashMovement.create({
            data: {
              cashShiftId: shift.id,
              performedById: actor.id,
              type: CashMovementType.CASH_SALE,
              amount: rp.amount.toNumber(),
              reason: `Cash sale ${invoiceNumber}`,
              referenceId: createdInvoice.id,
            },
          });
        }
      }

      // 9. Revenue recognition entry (separate from payment collection!)
      const uniquePaymentCodes = Array.from(new Set(resolvedPayments.map((rp) => rp.code)));
      const revenuePaymentCode =
        uniquePaymentCodes.length === 1 ? uniquePaymentCodes[0] : 'SPLIT';
      const allCash = resolvedPayments.every((rp) => rp.isPhysicalCash);
      const allNonCash = resolvedPayments.every((rp) => !rp.isPhysicalCash);
      const revenueChannel = allCash
        ? FinancialChannel.CASH
        : allNonCash
        ? FinancialChannel.BANK
        : null;

      const netRevenue = dMoney(subtotal.minus(discountTotal));
      await tx.revenueEntry.create({
        data: {
          storeId: actor.storeId,
          customerId: dto.customerId ?? null,
          createdById: actor.id,
          approvedById: actor.id,
          cashShiftId: shift.id,
          sourceType: 'SALES_INVOICE',
          sourceId: createdInvoice.id,
          referenceNumber: invoiceNumber,
          paymentMethodCode: revenuePaymentCode,
          channel: revenueChannel,
          netAmount: netRevenue.toNumber(),
          taxAmount: taxTotal.toNumber(),
          grossAmount: grandTotal.toNumber(),
        },
      });

      // 10. Update Customer statistics
      let customerSummary: {
        id: string;
        name: string;
        nameAr: string;
        phone: string;
        tier: string;
        marketingConsent: boolean;
      } | null = null;
      if (dto.customerId) {
        const cust = await tx.customer.findUniqueOrThrow({ where: { id: dto.customerId } });
        const nextSpend = dMoney(new Decimal(cust.lifetimeSpend.toString()).plus(grandTotal));
        const updatedCust = await tx.customer.update({
          where: { id: dto.customerId },
          data: {
            visitsCount: cust.visitsCount + 1,
            lifetimeSpend: nextSpend.toNumber(),
          },
        });
        customerSummary = {
          id: updatedCust.id,
          name: updatedCust.name,
          nameAr: updatedCust.nameAr,
          phone: updatedCust.phone,
          tier: updatedCust.tier,
          marketingConsent: Boolean(updatedCust.marketingConsent),
        };
      }

      return {
        ...createdInvoice,
        customer: customerSummary,
        items: createdItems,
        payments: createdPayments,
      };
    });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException('Duplicate checkout request (idempotencyKey already used)');
      }
      throw err;
    }

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'POS_CHECKOUT_COMPLETED',
      entityType: 'SalesInvoice',
      entityId: invoice.id,
      afterData: {
        invoiceNumber: invoice.invoiceNumber,
        grandTotal: Number(invoice.grandTotal),
        itemsCount: invoice.items.length,
      },
      ipAddress,
    });

    const grandTotalNum = Number(invoice.grandTotal);
    const itemsCount = invoice.items.length;
    this.realtimeEvents?.emit({
      storeId: actor.storeId,
      type: 'SALE_COMPLETED',
      title: 'New Sale Completed',
      titleAr: 'تمت عملية بيع جديدة',
      message: `Invoice ${invoice.invoiceNumber} • ${grandTotalNum.toFixed(2)} EGP (${itemsCount} items)`,
      messageAr: `فاتورة ${invoice.invoiceNumber} • ${grandTotalNum.toFixed(2)} ج.م (${itemsCount} أصناف)`,
      amount: grandTotalNum,
      entityId: invoice.id,
      reference: invoice.invoiceNumber,
      meta: { itemsCount },
    });

    return invoice;
  }
}

