import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FinancialChannel, PurchaseOrderStatus, PurchasePaymentType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { buildPhoneSearchTerms, toAsciiDigits } from '../customers/phone.util';
import {
  CreatePurchaseOrderDto,
  ListPurchasesQueryDto,
  PurchaseOrderItemDto,
  UpdatePurchaseOrderDto,
} from './dto/purchasing.dto';

function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function roundCost(v: number): number {
  return Math.round((v + Number.EPSILON) * 10000) / 10000;
}

function computeOrderTotals(
  items: PurchaseOrderItemDto[],
  discountTotal: number,
  additionalCharges: number
) {
  let subtotal = 0;
  for (const item of items) {
    const lineGross = item.orderedQty * item.unitCost;
    const lineNet = Math.max(0, lineGross - (item.discountAmount ?? 0));
    subtotal = roundMoney(subtotal + lineNet);
  }
  const netSubtotal = Math.max(0, roundMoney(subtotal - discountTotal));
  const totalCost = roundMoney(netSubtotal + additionalCharges);

  const totalUnits = items.reduce((s, i) => s + i.orderedQty, 0);
  const itemsWithLanded = items.map((item) => {
    const lineGross = item.orderedQty * item.unitCost;
    const lineNet = Math.max(0, lineGross - (item.discountAmount ?? 0));
    const baseUnit = roundCost(lineNet / item.orderedQty);
    const shareRatio = subtotal > 0 ? lineNet / subtotal : 1 / items.length;
    const allocatedExtra = roundMoney((additionalCharges - discountTotal) * shareRatio);
    const landedUnitCost =
      totalUnits > 0 ? roundCost(Math.max(0, baseUnit + allocatedExtra / item.orderedQty)) : baseUnit;

    return {
      variantId: item.variantId,
      orderedQty: item.orderedQty,
      unitCost: roundCost(item.unitCost),
      discountAmount: roundMoney(item.discountAmount ?? 0),
      landedUnitCost,
    };
  });

  return { subtotal, totalCost, itemsWithLanded };
}

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService
  ) {}

  async findAll(actor: AuthenticatedUser, query: ListPurchasesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();
    const phoneTerms = search ? buildPhoneSearchTerms(search) : [];
    const asciiSearch = search ? toAsciiDigits(search) : '';

    const where = {
      storeId: actor.storeId,
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { poNumber: { contains: search, mode: 'insensitive' as const } },
              ...(asciiSearch && asciiSearch !== search
                ? [{ poNumber: { contains: asciiSearch, mode: 'insensitive' as const } }]
                : []),
              { supplier: { name: { contains: search, mode: 'insensitive' as const } } },
              { supplier: { nameAr: { contains: search } } },
              ...phoneTerms.map((term) => ({ supplier: { phone: { contains: term } } })),
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          supplier: true,
          items: { include: { variant: { include: { product: true } } } },
        },
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async findOne(actor: AuthenticatedUser, id: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, storeId: actor.storeId },
      include: {
        supplier: true,
        items: { include: { variant: { include: { product: true } } } },
        goodsReceipts: { include: { items: true } },
        purchaseInvoices: true,
      },
    });
    if (!po) throw new NotFoundException('Purchase order not found');
    return po;
  }

  async create(actor: AuthenticatedUser, dto: CreatePurchaseOrderDto, ipAddress?: string) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
    if (!supplier || supplier.isArchived) {
      throw new BadRequestException('Invalid or archived supplier');
    }

    const discountTotal = roundMoney(dto.discountTotal ?? 0);
    const additionalCharges = roundMoney(dto.additionalCharges ?? 0);
    const { subtotal, totalCost, itemsWithLanded } = computeOrderTotals(
      dto.items,
      discountTotal,
      additionalCharges
    );

    const poNumber = `PO-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 899999)}`;
    const paymentType = dto.paymentType ?? PurchasePaymentType.CREDIT;
    const paymentSource =
      paymentType === PurchasePaymentType.CASH ? (dto.paymentSource ?? null) : null;

    const created = await this.prisma.purchaseOrder.create({
      data: {
        storeId: actor.storeId,
        supplierId: dto.supplierId,
        poNumber,
        currency: 'EGP',
        subtotal,
        discountTotal,
        additionalCharges,
        totalCost,
        eta: dto.eta ? new Date(dto.eta) : undefined,
        notes: dto.notes?.trim(),
        paymentType,
        paymentSource,
        status: PurchaseOrderStatus.DRAFT,
        items: { create: itemsWithLanded },
      },
      include: { supplier: true, items: true },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PO_CREATED',
      entityType: 'PurchaseOrder',
      entityId: created.id,
      afterData: {
        poNumber: created.poNumber,
        totalCost,
        status: created.status,
        paymentType: created.paymentType ?? paymentType,
        paymentSource: created.paymentSource ?? paymentSource,
      },
      ipAddress,
    });

    return {
      ...created,
      paymentType: created.paymentType ?? paymentType,
      paymentSource: created.paymentSource ?? paymentSource,
    };
  }

  async updateDraft(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdatePurchaseOrderDto,
    ipAddress?: string
  ) {
    const existing = await this.prisma.purchaseOrder.findFirst({
      where: { id, storeId: actor.storeId },
      include: { items: true },
    });
    if (!existing) throw new NotFoundException('Purchase order not found');

    if (existing.status !== PurchaseOrderStatus.DRAFT) {
      throw new BadRequestException('Only DRAFT purchase orders can be edited directly');
    }

    if (dto.supplierId && dto.supplierId !== existing.supplierId) {
      const supplier = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
      if (!supplier || supplier.isArchived) {
        throw new BadRequestException('Invalid or archived supplier');
      }
    }

    const nextPaymentType =
      dto.paymentType ?? existing.paymentType ?? PurchasePaymentType.CREDIT;
    const nextPaymentSource: FinancialChannel | null =
      nextPaymentType === PurchasePaymentType.CASH
        ? dto.paymentSource !== undefined
          ? dto.paymentSource
          : (existing.paymentSource ?? null)
        : null;

    const itemsInput: PurchaseOrderItemDto[] =
      dto.items ??
      existing.items.map((i) => ({
        variantId: i.variantId,
        orderedQty: i.orderedQty,
        unitCost: Number(i.unitCost),
        discountAmount: Number(i.discountAmount),
      }));

    const discountTotal = roundMoney(dto.discountTotal ?? Number(existing.discountTotal));
    const additionalCharges = roundMoney(
      dto.additionalCharges ?? Number(existing.additionalCharges)
    );
    const { subtotal, totalCost, itemsWithLanded } = computeOrderTotals(
      itemsInput,
      discountTotal,
      additionalCharges
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.items) {
        await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
      }

      return tx.purchaseOrder.update({
        where: { id },
        data: {
          ...(dto.supplierId ? { supplierId: dto.supplierId } : {}),
          ...(dto.eta !== undefined ? { eta: dto.eta ? new Date(dto.eta) : null } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          paymentType: nextPaymentType,
          paymentSource: nextPaymentSource,
          subtotal,
          discountTotal,
          additionalCharges,
          totalCost,
          ...(dto.items ? { items: { create: itemsWithLanded } } : {}),
        },
        include: { supplier: true, items: true },
      });
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PO_UPDATED',
      entityType: 'PurchaseOrder',
      entityId: id,
      afterData: {
        totalCost,
        paymentType: nextPaymentType,
        paymentSource: nextPaymentSource,
      },
      ipAddress,
    });

    return {
      ...updated,
      paymentType: updated.paymentType ?? nextPaymentType,
      paymentSource: updated.paymentSource ?? nextPaymentSource,
    };
  }

  async submitForApproval(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!po) throw new NotFoundException('Purchase order not found');
    if (po.status !== PurchaseOrderStatus.DRAFT) {
      throw new BadRequestException('Only DRAFT purchase orders can be submitted for approval');
    }

    const updated = await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: PurchaseOrderStatus.PENDING_APPROVAL, submittedAt: new Date() },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PO_SUBMITTED',
      entityType: 'PurchaseOrder',
      entityId: id,
      ipAddress,
    });

    return updated;
  }

  async approve(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!po) throw new NotFoundException('Purchase order not found');

    if (
      po.status !== PurchaseOrderStatus.DRAFT &&
      po.status !== PurchaseOrderStatus.PENDING_APPROVAL
    ) {
      throw new BadRequestException('Purchase order cannot be approved in its current status');
    }

    const approved = await this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: PurchaseOrderStatus.APPROVED,
        approvedAt: new Date(),
        approvedById: actor.id,
      },
      include: { supplier: true, items: true },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PO_APPROVED',
      entityType: 'PurchaseOrder',
      entityId: id,
      beforeData: { status: po.status },
      afterData: { status: approved.status, approvedById: actor.id },
      ipAddress,
    });

    return approved;
  }

  async cancel(actor: AuthenticatedUser, id: string, reason?: string, ipAddress?: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!po) throw new NotFoundException('Purchase order not found');

    if (
      po.status === PurchaseOrderStatus.PARTIALLY_RECEIVED ||
      po.status === PurchaseOrderStatus.FULLY_RECEIVED
    ) {
      throw new BadRequestException('Cannot cancel a purchase order that has received goods');
    }

    const cancelled = await this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: PurchaseOrderStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelReason: reason?.trim(),
      },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PO_CANCELLED',
      entityType: 'PurchaseOrder',
      entityId: id,
      afterData: { reason },
      ipAddress,
    });

    return cancelled;
  }
}

