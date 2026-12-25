import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CashMovementType, FinancialChannel, ShiftStatus } from '@prisma/client';
import { Decimal, dMoney } from '../common/decimal.util';
import { computePhysicalCashBalance } from '../common/cash-balance.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import {
  CloseCashShiftDto,
  CreateCashMovementDto,
  ListShiftsQueryDto,
  OpenCashShiftDto,
  ShiftCashMovementDirection,
} from './dto/cash-shifts.dto';

export function computeShiftCashSummary(
  openingCashInput: Decimal.Value,
  movements: { type: CashMovementType; amount: Decimal.Value }[]
) {
  const openingCash = dMoney(openingCashInput);
  let cashSales = new Decimal(0);
  let cashRefunds = new Decimal(0);
  let cashIn = new Decimal(0);
  let cashOut = new Decimal(0);

  for (const m of movements) {
    const amt = dMoney(m.amount);
    if (m.type === CashMovementType.CASH_SALE) cashSales = cashSales.plus(amt);
    else if (m.type === CashMovementType.CASH_REFUND) cashRefunds = cashRefunds.plus(amt);
    else if (m.type === CashMovementType.CASH_IN) cashIn = cashIn.plus(amt);
    else if (m.type === CashMovementType.CASH_OUT) cashOut = cashOut.plus(amt);
  }

  // Expected Cash = Opening Cash + Cash Sales + Cash In - Cash Refunds - Cash Out
  const expectedCash = dMoney(
    openingCash.plus(cashSales).plus(cashIn).minus(cashRefunds).minus(cashOut)
  );

  return {
    openingCash: openingCash.toNumber(),
    cashSales: dMoney(cashSales).toNumber(),
    cashRefunds: dMoney(cashRefunds).toNumber(),
    cashIn: dMoney(cashIn).toNumber(),
    cashOut: dMoney(cashOut).toNumber(),
    expectedCash: expectedCash.toNumber(),
  };
}

@Injectable()
export class CashShiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService
  ) {}

  listRegisters(actor: AuthenticatedUser) {
    return this.prisma.cashRegister.findMany({
      where: { storeId: actor.storeId, isActive: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  private async loadStoreCashboxBalance(storeId: string): Promise<Decimal> {
    const [cashShifts, finMovements] = await Promise.all([
      this.prisma.cashShift?.findMany
        ? this.prisma.cashShift.findMany({
            where: { storeId },
            include: { movements: true },
            orderBy: { openedAt: 'asc' },
          })
        : Promise.resolve([]),
      this.prisma.financialMovement?.findMany
        ? this.prisma.financialMovement.findMany({
            where: {
              storeId,
              channel: FinancialChannel.CASH,
              cashMovementId: null,
            },
          })
        : Promise.resolve([]),
    ]);

    return computePhysicalCashBalance(cashShifts as any, finMovements as any);
  }

  async getCurrentShift(actor: AuthenticatedUser) {
    const [shift, storeCashboxBalance] = await Promise.all([
      this.prisma.cashShift.findFirst({
        where: { storeId: actor.storeId, status: ShiftStatus.OPEN },
        orderBy: { openedAt: 'desc' },
        include: {
          cashRegister: true,
          movements: { orderBy: { createdAt: 'asc' } },
        },
      }),
      this.loadStoreCashboxBalance(actor.storeId),
    ]);
    if (!shift) return null;

    const summary = computeShiftCashSummary(
      shift.openingCash.toString(),
      shift.movements.map((m) => ({ type: m.type, amount: m.amount.toString() }))
    );

    return {
      ...shift,
      summary,
      storeCashboxBalance: storeCashboxBalance.toNumber(),
    };
  }

  async getSuggestedOpeningCash(actor: AuthenticatedUser) {
    const physicalCashBalance = await this.loadStoreCashboxBalance(actor.storeId);
    const roundedBalance = physicalCashBalance.toNumber();
    return {
      physicalCashBalance: roundedBalance,
      suggestedOpeningCash: Math.max(0, roundedBalance),
    };
  }

  async listShifts(actor: AuthenticatedUser, query: ListShiftsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.cashShift.findMany({
        where: { storeId: actor.storeId },
        skip,
        take: limit,
        orderBy: { openedAt: 'desc' },
        include: { cashRegister: true, movements: true },
      }),
      this.prisma.cashShift.count({ where: { storeId: actor.storeId } }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async openShift(actor: AuthenticatedUser, dto: OpenCashShiftDto, ipAddress?: string) {
    const register = dto.cashRegisterId
      ? await this.prisma.cashRegister.findFirst({
          where: { id: dto.cashRegisterId, storeId: actor.storeId, isActive: true },
        })
      : await this.prisma.cashRegister.findFirst({
          where: { storeId: actor.storeId, isActive: true },
        });

    if (!register) throw new NotFoundException('Active cash register not found for store');

    const existingOpen = await this.prisma.cashShift.findFirst({
      where: {
        storeId: actor.storeId,
        cashRegisterId: register.id,
        status: ShiftStatus.OPEN,
      },
    });
    if (existingOpen) {
      throw new ConflictException('A shift is already open on this cash register');
    }

    const openingCash = dMoney(dto.openingCash);
    const addedCash = dMoney(dto.addedCash ?? 0);
    if (addedCash.gt(openingCash)) {
      throw new BadRequestException('Added opening cash cannot exceed total opening cash');
    }

    const shift = await this.prisma.$transaction(async (tx) => {
      const priorShift = await tx.cashShift.findFirst({
        where: {
          storeId: actor.storeId,
          cashRegisterId: register.id,
        },
      });
      const hasPriorShift = Boolean(priorShift);

      const created = await tx.cashShift.create({
        data: {
          storeId: actor.storeId,
          cashRegisterId: register.id,
          openedById: actor.id,
          status: ShiftStatus.OPEN,
          openingCash: openingCash.toNumber(),
          expectedCash: openingCash.toNumber(),
        },
        include: { cashRegister: true, movements: true },
      });

      if (!hasPriorShift) {
        await tx.cashMovement.create({
          data: {
            cashShiftId: created.id,
            performedById: actor.id,
            type: CashMovementType.OPENING_FLOAT,
            amount: openingCash.toNumber(),
            reason: 'Shift opening float',
          },
        });
      } else {
        const carryover = dMoney(openingCash.minus(addedCash));
        if (carryover.gt(0) || openingCash.isZero()) {
          await tx.cashMovement.create({
            data: {
              cashShiftId: created.id,
              performedById: actor.id,
              type: CashMovementType.OPENING_FLOAT,
              amount: carryover.toNumber(),
              reason: 'Shift opening float (carryover)',
            },
          });
        }
        if (addedCash.gt(0)) {
          await tx.cashMovement.create({
            data: {
              cashShiftId: created.id,
              performedById: actor.id,
              type: CashMovementType.OPENING_FLOAT,
              amount: addedCash.toNumber(),
              reason: 'عهدة افتتاحية مضافة للدرج / Shift opening float added',
              referenceId: created.id,
            },
          });
        }
      }

      return created;
    });

    const storeCashboxBalance = await this.loadStoreCashboxBalance(actor.storeId);

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'CASH_SHIFT_OPENED',
      entityType: 'CashShift',
      entityId: shift.id,
      afterData: {
        cashRegisterId: register.id,
        openingCash: openingCash.toNumber(),
        addedCash: addedCash.toNumber(),
        storeCashboxBalance: storeCashboxBalance.toNumber(),
      },
      ipAddress,
    });

    return {
      ...shift,
      summary: computeShiftCashSummary(openingCash, []),
      addedCash: addedCash.toNumber(),
      storeCashboxBalance: storeCashboxBalance.toNumber(),
    };
  }

  async recordMovement(
    actor: AuthenticatedUser,
    shiftId: string,
    dto: CreateCashMovementDto,
    ipAddress?: string
  ) {
    const shift = await this.prisma.cashShift.findFirst({
      where: { id: shiftId, storeId: actor.storeId },
    });
    if (!shift) throw new NotFoundException('Cash shift not found');
    if (shift.status !== ShiftStatus.OPEN) {
      throw new BadRequestException('Cannot record cash movement on a closed shift');
    }

    let verifiedApprovedById = actor.id;
    if (dto.approvedById && dto.approvedById !== actor.id) {
      const approver = await this.prisma.user.findUnique({
        where: { id: dto.approvedById },
        include: {
          roles: {
            include: {
              role: { include: { permissions: { include: { permission: true } } } },
            },
          },
        },
      });
      if (!approver || !approver.isActive || approver.storeId !== actor.storeId) {
        throw new ForbiddenException('Specified approver is not an active user in this store');
      }
      const roles = approver.roles.map((r: any) => r.role.code);
      const perms = approver.roles.flatMap((r: any) =>
        r.role.permissions.map((rp: any) => rp.permission.code.replace('.', ':'))
      );
      const authorized =
        roles.includes('SUPER_ADMIN') ||
        roles.includes('OWNER') ||
        roles.includes('STORE_MANAGER') ||
        perms.includes('cash_shifts:approve_variance') ||
        perms.includes('cash_shifts:edit');
      if (!authorized) {
        throw new ForbiddenException('Specified approver lacks cash shift approval authority');
      }
      verifiedApprovedById = approver.id;
    }

    const amt = dMoney(dto.amount);
    const moveType =
      dto.type === ShiftCashMovementDirection.CASH_IN
        ? CashMovementType.CASH_IN
        : CashMovementType.CASH_OUT;

    const movement = await this.prisma.cashMovement.create({
      data: {
        cashShiftId: shift.id,
        performedById: actor.id,
        approvedById: verifiedApprovedById,
        type: moveType,
        amount: amt.toNumber(),
        reason: dto.reason.trim(),
      },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: `CASH_${dto.type}`,
      entityType: 'CashMovement',
      entityId: movement.id,
      afterData: { shiftId, amount: amt.toNumber(), reason: dto.reason },
      ipAddress,
    });

    return movement;
  }

  async closeShift(
    actor: AuthenticatedUser,
    shiftId: string,
    dto: CloseCashShiftDto,
    ipAddress?: string
  ) {
    const shift = await this.prisma.cashShift.findFirst({
      where: { id: shiftId, storeId: actor.storeId },
      include: { movements: true },
    });
    if (!shift) throw new NotFoundException('Cash shift not found');
    if (shift.status !== ShiftStatus.OPEN) {
      throw new BadRequestException('Cash shift is already closed');
    }

    const summary = computeShiftCashSummary(
      shift.openingCash.toString(),
      shift.movements.map((m) => ({ type: m.type, amount: m.amount.toString() }))
    );

    const expected = new Decimal(summary.expectedCash);
    const counted =
      dto.actualCounted !== undefined && dto.actualCounted !== null
        ? dMoney(dto.actualCounted)
        : expected;

    if (counted.lt(0) && expected.gte(0)) {
      throw new BadRequestException('Actual counted cash cannot be negative');
    }

    const difference = dMoney(counted.minus(expected));
    const withdraw = dMoney(dto.withdrawAmount ?? 0);

    if (withdraw.lt(0)) {
      throw new BadRequestException('Withdrawal amount cannot be negative');
    }

    if (!difference.isZero() && !dto.reason?.trim()) {
      throw new BadRequestException('Reason is required when there is a cash variance');
    }

    let canApproveVariance =
      actor.roles.includes('SUPER_ADMIN') ||
      actor.roles.includes('OWNER') ||
      actor.roles.includes('STORE_MANAGER') ||
      actor.permissions.some((p) => p.replace('.', ':') === 'cash_shifts:approve_variance');

    if (shift.openedById !== actor.id && !canApproveVariance) {
      throw new ForbiddenException(
        'Only the shift opener or an authorized supervisor can close this shift'
      );
    }

    let verifiedSupervisorId: string | null = null;
    if (!canApproveVariance && dto.supervisorApprovedById) {
      const sup = await this.prisma.user.findUnique({
        where: { id: dto.supervisorApprovedById },
        include: {
          roles: {
            include: { role: { include: { permissions: { include: { permission: true } } } } },
          },
        },
      });
      if (sup && sup.isActive && sup.storeId === actor.storeId) {
        const supRoles = sup.roles.map((r: any) => r.role.code);
        const supPerms = sup.roles.flatMap((r: any) =>
          r.role.permissions.map((rp: any) => rp.permission.code.replace('.', ':'))
        );
        if (
          supRoles.includes('SUPER_ADMIN') ||
          supRoles.includes('OWNER') ||
          supRoles.includes('STORE_MANAGER') ||
          supPerms.includes('cash_shifts:approve_variance')
        ) {
          canApproveVariance = true;
          verifiedSupervisorId = sup.id;
        }
      }
    }

    if (difference.abs().gt(100) && !canApproveVariance) {
      throw new ForbiddenException(
        'Cash variance exceeding 100 EGP requires supervisor approval'
      );
    }

    const storeCashboxBeforeClose = await this.loadStoreCashboxBalance(actor.storeId);
    const cashboxAfterVariance = dMoney(storeCashboxBeforeClose.plus(difference));
    const maxWithdrawable = Decimal.max(0, Decimal.max(counted, cashboxAfterVariance));
    if (withdraw.gt(maxWithdrawable)) {
      throw new BadRequestException(
        `Withdrawal amount (${withdraw.toFixed(2)}) exceeds available cash (${maxWithdrawable.toFixed(2)})`
      );
    }

    const closed = await this.prisma.$transaction(async (tx) => {
      if (!difference.isZero()) {
        await tx.cashMovement.create({
          data: {
            cashShiftId: shift.id,
            performedById: actor.id,
            approvedById: verifiedSupervisorId ?? (canApproveVariance ? actor.id : null),
            type: difference.gt(0) ? CashMovementType.CASH_IN : CashMovementType.CASH_OUT,
            amount: difference.abs().toNumber(),
            reason: `Shift close variance: ${dto.reason!.trim()}`,
            referenceId: shift.id,
          },
        });
      }

      if (withdraw.gt(0)) {
        await tx.cashMovement.create({
          data: {
            cashShiftId: shift.id,
            performedById: actor.id,
            approvedById: verifiedSupervisorId ?? actor.id,
            type: CashMovementType.CASH_OUT,
            amount: withdraw.toNumber(),
            reason:
              dto.withdrawReason?.trim() ||
              'سحب نقدية إقفال الوردية / Shift close cash withdrawal',
            referenceId: shift.id,
          },
        });
      }

      return tx.cashShift.update({
        where: { id: shift.id },
        data: {
          status: ShiftStatus.CLOSED,
          closedById: actor.id,
          supervisorApprovedById:
            verifiedSupervisorId ?? (canApproveVariance ? actor.id : null),
          expectedCash: expected.toNumber(),
          actualCounted: counted.toNumber(),
          cashDifference: difference.toNumber(),
          closeReason: dto.reason?.trim(),
          closedAt: new Date(),
        },
        include: { cashRegister: true, movements: true },
      });
    });

    const remainingCashboxBalance = dMoney(cashboxAfterVariance.minus(withdraw)).toNumber();

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'CASH_SHIFT_CLOSED',
      entityType: 'CashShift',
      entityId: closed.id,
      afterData: {
        expectedCash: expected.toNumber(),
        actualCounted: counted.toNumber(),
        cashDifference: difference.toNumber(),
        withdrawnAmount: withdraw.toNumber(),
        remainingCashboxBalance,
        closeReason: dto.reason,
      },
      ipAddress,
    });

    return {
      ...closed,
      summary,
      withdrawnAmount: withdraw.toNumber(),
      remainingCashboxBalance,
    };
  }
}

