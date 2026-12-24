import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CashMovementType,
  FinancialChannel,
  MovementDirection,
  RevenueStatus,
  ShiftStatus,
} from '@prisma/client';
import * as crypto from 'crypto';
import { Decimal, dMoney } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { normalizeDateBounds } from '../reports/dto/reports.dto';
import {
  CreateManualRevenueDto,
  CreateRevenueCategoryDto,
  ListRevenuesQueryDto,
  UpdateRevenueCategoryDto,
} from './dto/finance.dto';

const POS_MANAGED_SOURCE_TYPES = new Set([
  'SALES_INVOICE',
  'SALES_RETURN',
  'MANUAL_REVENUE_REVERSAL',
]);

@Injectable()
export class RevenuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService
  ) {}

  listCategories() {
    return this.prisma.revenueCategory.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(
    dto: CreateRevenueCategoryDto,
    actor?: AuthenticatedUser,
    ipAddress?: string
  ) {
    const name = dto.name.trim();
    const nameAr = dto.nameAr.trim();
    if (!name || !nameAr) {
      throw new BadRequestException('Category English and Arabic names are required');
    }

    const existing = await this.prisma.revenueCategory.findMany({
      select: { id: true, name: true, nameAr: true },
    });
    const dup = existing.find(
      (c) =>
        c.name.trim().toLowerCase() === name.toLowerCase() ||
        c.nameAr.trim().toLowerCase() === nameAr.toLowerCase()
    );
    if (dup) throw new ConflictException('Revenue category already exists');

    try {
      const created = await this.prisma.revenueCategory.create({
        data: { name, nameAr },
      });

      if (actor) {
        await this.auditService.log({
          storeId: actor.storeId,
          userId: actor.id,
          action: 'REVENUE_CATEGORY_CREATED',
          entityType: 'RevenueCategory',
          entityId: created.id,
          afterData: { name: created.name, nameAr: created.nameAr },
          ipAddress,
        });
      }

      return created;
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException('Revenue category already exists');
      }
      throw err;
    }
  }

  async updateCategory(
    id: string,
    dto: UpdateRevenueCategoryDto,
    actor?: AuthenticatedUser,
    ipAddress?: string
  ) {
    const current = await this.prisma.revenueCategory.findUnique({ where: { id } });
    if (!current) {
      throw new NotFoundException('Revenue category not found');
    }

    const nextName = dto.name !== undefined ? dto.name.trim() : current.name;
    const nextNameAr = dto.nameAr !== undefined ? dto.nameAr.trim() : current.nameAr;

    if (!nextName || !nextNameAr) {
      throw new BadRequestException('Category English and Arabic names cannot be empty');
    }

    const existing = await this.prisma.revenueCategory.findMany({
      select: { id: true, name: true, nameAr: true },
    });
    const dup = existing.find(
      (c) =>
        c.id !== id &&
        (c.name.trim().toLowerCase() === nextName.toLowerCase() ||
          c.nameAr.trim().toLowerCase() === nextNameAr.toLowerCase())
    );
    if (dup) {
      throw new ConflictException('Revenue category with this name already exists');
    }

    try {
      const updated = await this.prisma.revenueCategory.update({
        where: { id },
        data: {
          name: nextName,
          nameAr: nextNameAr,
        },
      });

      if (actor) {
        await this.auditService.log({
          storeId: actor.storeId,
          userId: actor.id,
          action: 'REVENUE_CATEGORY_UPDATED',
          entityType: 'RevenueCategory',
          entityId: updated.id,
          beforeData: { name: current.name, nameAr: current.nameAr },
          afterData: { name: updated.name, nameAr: updated.nameAr },
          ipAddress,
        });
      }

      return updated;
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException('Revenue category with this name already exists');
      }
      throw err;
    }
  }

  async listRevenues(actor: AuthenticatedUser, query: ListRevenuesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const { fromDate, toDate } = normalizeDateBounds(query.from, query.to);
    const where = {
      storeId: actor.storeId,
      ...(query.sourceType ? { sourceType: query.sourceType } : {}),
      ...(fromDate || toDate
        ? {
            recognizedAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.revenueEntry.findMany({
        where,
        skip,
        take: limit,
        orderBy: { recognizedAt: 'desc' },
        include: { category: true },
      }),
      this.prisma.revenueEntry.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async createManualRevenue(
    actor: AuthenticatedUser,
    dto: CreateManualRevenueDto,
    ipAddress?: string
  ) {
    const requestedType = (dto.sourceType ?? 'MANUAL_REVENUE').trim().toUpperCase();
    if (POS_MANAGED_SOURCE_TYPES.has(requestedType)) {
      throw new BadRequestException(
        `Source type "${requestedType}" is managed automatically by POS and cannot be posted manually`
      );
    }

    const cat = await this.prisma.revenueCategory.findUnique({
      where: { id: dto.revenueCategoryId },
    });
    if (!cat) throw new BadRequestException('Invalid revenueCategoryId');

    const sourceId = dto.sourceId ?? crypto.randomUUID();
    const netAmount = dMoney(dto.netAmount);
    const taxAmount = dMoney(dto.taxAmount ?? 0);
    const grossAmount = dMoney(netAmount.plus(taxAmount));

    const status = dto.requiresApproval
      ? RevenueStatus.PENDING_APPROVAL
      : RevenueStatus.APPROVED;

    try {
      const entry = await this.prisma.$transaction(async (tx) => {
        const dup = await tx.revenueEntry.findUnique({
          where: {
            storeId_sourceType_sourceId: {
              storeId: actor.storeId,
              sourceType: requestedType,
              sourceId,
            },
          },
        });
        if (dup) {
          throw new ConflictException('Duplicate revenue entry for this source reference');
        }

        let activeShiftId: string | null = dto.cashShiftId ?? null;
        if (status === RevenueStatus.APPROVED && dto.channel === FinancialChannel.CASH) {
          const shift = dto.cashShiftId
            ? await tx.cashShift.findFirst({
                where: { id: dto.cashShiftId, storeId: actor.storeId, status: ShiftStatus.OPEN },
              })
            : await tx.cashShift.findFirst({
                where: { storeId: actor.storeId, status: ShiftStatus.OPEN },
                orderBy: { openedAt: 'desc' },
              });
          if (!shift) {
            throw new BadRequestException('An open cash shift is required for cash revenue collection');
          }
          activeShiftId = shift.id;
        }

        const created = await tx.revenueEntry.create({
          data: {
            storeId: actor.storeId,
            revenueCategoryId: dto.revenueCategoryId,
            customerId: dto.customerId,
            createdById: actor.id,
            approvedById: status === RevenueStatus.APPROVED ? actor.id : null,
            cashShiftId: activeShiftId,
            sourceType: requestedType,
            sourceId,
            referenceNumber:
              dto.referenceNumber?.trim() ||
              `REV-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 899999)}`,
            payerName: dto.payerName?.trim(),
            paymentMethodCode: dto.paymentMethodCode.trim().toUpperCase(),
            channel: dto.channel,
            attachmentUrl: dto.attachmentUrl?.trim(),
            notes: dto.notes?.trim(),
            status,
            netAmount: netAmount.toNumber(),
            taxAmount: taxAmount.toNumber(),
            grossAmount: grossAmount.toNumber(),
            recognizedAt: dto.recognizedAt ? new Date(dto.recognizedAt) : new Date(),
          },
          include: { category: true },
        });

        if (status === RevenueStatus.APPROVED) {
          await this.postCollectionInTx(tx, actor, created, activeShiftId);
        }

        return created;
      });

      await this.auditService.log({
        storeId: actor.storeId,
        userId: actor.id,
        action: 'MANUAL_REVENUE_CREATED',
        entityType: 'RevenueEntry',
        entityId: entry.id,
        afterData: {
          sourceType: entry.sourceType,
          grossAmount: Number(entry.grossAmount),
          channel: entry.channel,
          status: entry.status,
        },
        ipAddress,
      });

      return entry;
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException('Duplicate revenue entry for this source reference');
      }
      throw err;
    }
  }

  private async postCollectionInTx(
    tx: any,
    actor: AuthenticatedUser,
    entry: any,
    cashShiftId: string | null
  ) {
    let cashMoveId: string | null = null;
    if (entry.channel === FinancialChannel.CASH) {
      const shift = cashShiftId
        ? await tx.cashShift.findFirst({
            where: { id: cashShiftId, storeId: actor.storeId, status: ShiftStatus.OPEN },
          })
        : await tx.cashShift.findFirst({
            where: { storeId: actor.storeId, status: ShiftStatus.OPEN },
            orderBy: { openedAt: 'desc' },
          });
      if (!shift) {
        throw new BadRequestException('An open cash shift is required for cash revenue collection');
      }

      const cm = await tx.cashMovement.create({
        data: {
          cashShiftId: shift.id,
          performedById: actor.id,
          type: CashMovementType.CASH_IN,
          amount: Number(entry.grossAmount),
          reason: `Manual revenue ${entry.referenceNumber || entry.id}`,
          referenceId: entry.id,
        },
      });
      cashMoveId = cm.id;
    }

    await tx.financialMovement.create({
      data: {
        storeId: actor.storeId,
        channel: entry.channel ?? FinancialChannel.BANK,
        direction: MovementDirection.IN,
        amount: Number(entry.grossAmount),
        sourceType: 'MANUAL_REVENUE',
        sourceId: entry.id,
        referenceKey: `MANUAL_REV:${entry.id}`,
        cashMovementId: cashMoveId,
        performedById: actor.id,
        notes: entry.notes || `Manual revenue ${entry.referenceNumber || ''}`,
      },
    });
  }

  async approveManualRevenue(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const entry = await tx.revenueEntry.findFirst({
        where: { id, storeId: actor.storeId },
      });
      if (!entry) throw new NotFoundException('Revenue entry not found');

      if (entry.status !== RevenueStatus.PENDING_APPROVAL) {
        throw new BadRequestException('Only PENDING_APPROVAL revenue entries can be approved');
      }

      const approved = await tx.revenueEntry.update({
        where: { id },
        data: { status: RevenueStatus.APPROVED, approvedById: actor.id },
        include: { category: true },
      });

      await this.postCollectionInTx(tx, actor, approved, approved.cashShiftId);
      return approved;
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'MANUAL_REVENUE_APPROVED',
      entityType: 'RevenueEntry',
      entityId: id,
      ipAddress,
    });

    return updated;
  }

  async reverseManualRevenue(
    actor: AuthenticatedUser,
    id: string,
    reason: string,
    ipAddress?: string
  ) {
    const reversal = await this.prisma.$transaction(async (tx) => {
      const original = await tx.revenueEntry.findFirst({
        where: { id, storeId: actor.storeId },
      });
      if (!original) throw new NotFoundException('Revenue entry not found');
      if (POS_MANAGED_SOURCE_TYPES.has(original.sourceType)) {
        throw new BadRequestException('POS revenue must be reversed via Sales Returns');
      }
      if (original.status !== RevenueStatus.APPROVED) {
        throw new BadRequestException('Only APPROVED manual revenue can be reversed');
      }

      await tx.revenueEntry.update({
        where: { id: original.id },
        data: { status: RevenueStatus.REVERSED },
      });

      const rev = await tx.revenueEntry.create({
        data: {
          storeId: actor.storeId,
          revenueCategoryId: original.revenueCategoryId,
          customerId: original.customerId,
          createdById: actor.id,
          approvedById: actor.id,
          sourceType: 'MANUAL_REVENUE_REVERSAL',
          sourceId: original.id,
          referenceNumber: `REV-${original.referenceNumber || original.id.slice(0, 6)}`,
          channel: original.channel,
          notes: reason.trim(),
          status: RevenueStatus.APPROVED,
          netAmount: new Decimal(original.netAmount.toString()).neg().toNumber(),
          taxAmount: new Decimal(original.taxAmount.toString()).neg().toNumber(),
          grossAmount: new Decimal(original.grossAmount.toString()).neg().toNumber(),
        },
      });

      let cashMoveId: string | null = null;
      if (original.channel === FinancialChannel.CASH) {
        let shift = original.cashShiftId
          ? await tx.cashShift.findUnique({ where: { id: original.cashShiftId } })
          : null;
        if (!shift || shift.status !== ShiftStatus.OPEN) {
          shift = await tx.cashShift.findFirst({
            where: { storeId: actor.storeId, status: ShiftStatus.OPEN },
            orderBy: { openedAt: 'desc' },
          });
        }
        if (shift && shift.status === ShiftStatus.OPEN) {
          const cm = await tx.cashMovement.create({
            data: {
              cashShiftId: shift.id,
              performedById: actor.id,
              type: CashMovementType.CASH_OUT,
              amount: Number(original.grossAmount),
              reason: `Reversal of manual revenue ${original.referenceNumber || original.id}`,
              referenceId: rev.id,
            },
          });
          cashMoveId = cm.id;
        }
      }

      await tx.financialMovement.create({
        data: {
          storeId: actor.storeId,
          channel: original.channel ?? FinancialChannel.BANK,
          direction: MovementDirection.OUT,
          amount: Number(original.grossAmount),
          sourceType: 'MANUAL_REVENUE_REVERSAL',
          sourceId: rev.id,
          referenceKey: `MANUAL_REV_REV:${original.id}`,
          cashMovementId: cashMoveId,
          performedById: actor.id,
          notes: reason.trim(),
        },
      });

      return rev;
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'MANUAL_REVENUE_REVERSED',
      entityType: 'RevenueEntry',
      entityId: reversal.id,
      afterData: { originalRevenueId: id, reason },
      ipAddress,
    });

    return reversal;
  }
}
