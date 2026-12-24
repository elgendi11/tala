import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CashMovementType,
  ExpenseStatus,
  FinancialChannel,
  MovementDirection,
  RecurringFrequency,
  ShiftStatus,
} from '@prisma/client';
import * as crypto from 'crypto';
import { Decimal, dMoney } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import {
  CreateExpenseCategoryDto,
  CreateExpenseDto,
  CreateRecurringExpenseDto,
  ListExpensesQueryDto,
  PayExpenseDto,
  UpdateExpenseCategoryDto,
  UpdateExpenseDto,
} from './dto/finance.dto';

function addFrequency(date: Date, freq: RecurringFrequency): Date {
  const d = new Date(date);
  if (freq === RecurringFrequency.WEEKLY) d.setDate(d.getDate() + 7);
  else if (freq === RecurringFrequency.MONTHLY) d.setMonth(d.getMonth() + 1);
  else if (freq === RecurringFrequency.QUARTERLY) d.setMonth(d.getMonth() + 3);
  else d.setFullYear(d.getFullYear() + 1);
  return d;
}

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService
  ) {}

  listCategories() {
    return this.prisma.expenseCategory.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      include: { subcategories: true, parent: true },
    });
  }

  async createCategory(
    dto: CreateExpenseCategoryDto,
    actor?: AuthenticatedUser,
    ipAddress?: string
  ) {
    const name = dto.name.trim();
    const nameAr = dto.nameAr.trim();
    if (!name || !nameAr) {
      throw new BadRequestException('Category English and Arabic names are required');
    }

    const existing = await this.prisma.expenseCategory.findMany({
      select: { id: true, name: true, nameAr: true },
    });
    const dup = existing.find(
      (c) =>
        c.name.trim().toLowerCase() === name.toLowerCase() ||
        c.nameAr.trim().toLowerCase() === nameAr.toLowerCase()
    );
    if (dup) throw new ConflictException('Expense category already exists');

    try {
      const created = await this.prisma.expenseCategory.create({
        data: {
          name,
          nameAr,
          parentId: dto.parentId ?? null,
        },
      });

      if (actor) {
        await this.auditService.log({
          storeId: actor.storeId,
          userId: actor.id,
          action: 'EXPENSE_CATEGORY_CREATED',
          entityType: 'ExpenseCategory',
          entityId: created.id,
          afterData: { name: created.name, nameAr: created.nameAr },
          ipAddress,
        });
      }

      return created;
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException('Expense category already exists');
      }
      throw err;
    }
  }

  async updateCategory(
    id: string,
    dto: UpdateExpenseCategoryDto,
    actor?: AuthenticatedUser,
    ipAddress?: string
  ) {
    const current = await this.prisma.expenseCategory.findUnique({ where: { id } });
    if (!current) {
      throw new NotFoundException('Expense category not found');
    }

    const nextName = dto.name !== undefined ? dto.name.trim() : current.name;
    const nextNameAr = dto.nameAr !== undefined ? dto.nameAr.trim() : current.nameAr;

    if (!nextName || !nextNameAr) {
      throw new BadRequestException('Category English and Arabic names cannot be empty');
    }

    const existing = await this.prisma.expenseCategory.findMany({
      select: { id: true, name: true, nameAr: true },
    });
    const dup = existing.find(
      (c) =>
        c.id !== id &&
        (c.name.trim().toLowerCase() === nextName.toLowerCase() ||
          c.nameAr.trim().toLowerCase() === nextNameAr.toLowerCase())
    );
    if (dup) {
      throw new ConflictException('Expense category with this name already exists');
    }

    try {
      const updated = await this.prisma.expenseCategory.update({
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
          action: 'EXPENSE_CATEGORY_UPDATED',
          entityType: 'ExpenseCategory',
          entityId: updated.id,
          beforeData: { name: current.name, nameAr: current.nameAr },
          afterData: { name: updated.name, nameAr: updated.nameAr },
          ipAddress,
        });
      }

      return updated;
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException('Expense category with this name already exists');
      }
      throw err;
    }
  }

  async listExpenses(actor: AuthenticatedUser, query: ListExpensesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const where = {
      storeId: actor.storeId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.from || query.to
        ? {
            expenseDate: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { vendor: { contains: search, mode: 'insensitive' as const } },
              { referenceNumber: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.expense.findMany({
        where,
        skip,
        take: limit,
        orderBy: { expenseDate: 'desc' },
        include: { category: true, payments: true },
      }),
      this.prisma.expense.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async createExpense(actor: AuthenticatedUser, dto: CreateExpenseDto, ipAddress?: string) {
    const cat = await this.prisma.expenseCategory.findUnique({ where: { id: dto.categoryId } });
    if (!cat) throw new BadRequestException('Invalid expense category');

    if (dto.supplierId) {
      const sup = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
      if (!sup || sup.isArchived) {
        throw new BadRequestException('Invalid or archived supplier');
      }
    }

    const ref =
      dto.referenceNumber?.trim() ||
      `EXP-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;

    const dupRef = await this.prisma.expense.findUnique({
      where: { storeId_referenceNumber: { storeId: actor.storeId, referenceNumber: ref } },
    });
    if (dupRef) throw new ConflictException(`Expense reference "${ref}" already exists`);

    const amount = dMoney(dto.amount);

    const created = await this.prisma.expense.create({
      data: {
        storeId: actor.storeId,
        categoryId: dto.categoryId,
        supplierId: dto.supplierId,
        createdById: actor.id,
        referenceNumber: ref,
        vendor: dto.vendor.trim(),
        amount: amount.toNumber(),
        paidAmount: 0,
        currency: 'EGP',
        expenseDate: dto.expenseDate ? new Date(dto.expenseDate) : new Date(),
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        attachmentUrl: dto.attachmentUrl?.trim(),
        notes: dto.notes?.trim(),
        status: ExpenseStatus.DRAFT,
      },
      include: { category: true, payments: true },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'EXPENSE_CREATED',
      entityType: 'Expense',
      entityId: created.id,
      afterData: { referenceNumber: ref, amount: amount.toNumber(), vendor: created.vendor },
      ipAddress,
    });

    return created;
  }

  async updateExpense(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateExpenseDto,
    ipAddress?: string
  ) {
    const existing = await this.prisma.expense.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!existing) throw new NotFoundException('Expense not found');

    if (
      existing.status !== ExpenseStatus.DRAFT &&
      existing.status !== ExpenseStatus.REJECTED
    ) {
      throw new BadRequestException(
        'Approved, paid, or submitted expenses cannot be edited directly; use reversal instead'
      );
    }

    const updated = await this.prisma.expense.update({
      where: { id },
      data: {
        ...(dto.categoryId ? { categoryId: dto.categoryId } : {}),
        ...(dto.vendor ? { vendor: dto.vendor.trim() } : {}),
        ...(dto.amount !== undefined ? { amount: dMoney(dto.amount).toNumber() } : {}),
        ...(dto.expenseDate ? { expenseDate: new Date(dto.expenseDate) } : {}),
        ...(dto.dueDate !== undefined ? { dueDate: dto.dueDate ? new Date(dto.dueDate) : null } : {}),
        ...(dto.attachmentUrl !== undefined ? { attachmentUrl: dto.attachmentUrl?.trim() || null } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
      },
      include: { category: true, payments: true },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'EXPENSE_UPDATED',
      entityType: 'Expense',
      entityId: id,
      afterData: { amount: Number(updated.amount), vendor: updated.vendor },
      ipAddress,
    });

    return updated;
  }

  async submitExpense(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const existing = await this.prisma.expense.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!existing) throw new NotFoundException('Expense not found');

    if (
      existing.status !== ExpenseStatus.DRAFT &&
      existing.status !== ExpenseStatus.REJECTED
    ) {
      throw new BadRequestException('Only DRAFT or REJECTED expenses can be submitted');
    }

    const updated = await this.prisma.expense.update({
      where: { id },
      data: { status: ExpenseStatus.PENDING_APPROVAL, submittedAt: new Date() },
      include: { category: true, payments: true },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'EXPENSE_SUBMITTED',
      entityType: 'Expense',
      entityId: id,
      ipAddress,
    });

    return updated;
  }

  async approveExpense(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const existing = await this.prisma.expense.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!existing) throw new NotFoundException('Expense not found');

    if (
      existing.status !== ExpenseStatus.DRAFT &&
      existing.status !== ExpenseStatus.PENDING_APPROVAL
    ) {
      throw new BadRequestException('Expense cannot be approved in its current status');
    }

    const approved = await this.prisma.expense.update({
      where: { id },
      data: {
        status: ExpenseStatus.APPROVED,
        approvedAt: new Date(),
        approvedById: actor.id,
      },
      include: { category: true, payments: true },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'EXPENSE_APPROVED',
      entityType: 'Expense',
      entityId: id,
      ipAddress,
    });

    return approved;
  }

  async rejectExpense(
    actor: AuthenticatedUser,
    id: string,
    reason: string,
    ipAddress?: string
  ) {
    const existing = await this.prisma.expense.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!existing) throw new NotFoundException('Expense not found');

    if (existing.status !== ExpenseStatus.PENDING_APPROVAL && existing.status !== ExpenseStatus.DRAFT) {
      throw new BadRequestException('Only pending or draft expenses can be rejected');
    }

    const rejected = await this.prisma.expense.update({
      where: { id },
      data: { status: ExpenseStatus.REJECTED, rejectedReason: reason.trim() },
      include: { category: true, payments: true },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'EXPENSE_REJECTED',
      entityType: 'Expense',
      entityId: id,
      afterData: { reason },
      ipAddress,
    });

    return rejected;
  }

  async cancelExpense(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const existing = await this.prisma.expense.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!existing) throw new NotFoundException('Expense not found');

    if (new Decimal(existing.paidAmount.toString()).gt(0)) {
      throw new BadRequestException('Cannot cancel an expense with payments; use reversal instead');
    }
    if (existing.status === ExpenseStatus.CANCELLED) {
      throw new BadRequestException('Expense is already cancelled');
    }

    const cancelled = await this.prisma.expense.update({
      where: { id },
      data: { status: ExpenseStatus.CANCELLED, cancelledAt: new Date() },
      include: { category: true, payments: true },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'EXPENSE_CANCELLED',
      entityType: 'Expense',
      entityId: id,
      ipAddress,
    });

    return cancelled;
  }

  async payExpense(
    actor: AuthenticatedUser,
    id: string,
    dto: PayExpenseDto,
    ipAddress?: string
  ) {
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        if (typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`
            SELECT "id" FROM "expenses" WHERE "id" = ${id}::uuid FOR UPDATE
          `;
        }

        const expense = await tx.expense.findFirst({
          where: { id, storeId: actor.storeId },
        });
        if (!expense) throw new NotFoundException('Expense not found');

        if (
          expense.status !== ExpenseStatus.APPROVED &&
          expense.status !== ExpenseStatus.PARTIALLY_PAID
        ) {
          throw new BadRequestException('Only APPROVED or PARTIALLY_PAID expenses can be paid');
        }

        const dupIdem = await tx.expensePayment.findUnique({
          where: {
            storeId_idempotencyKey: { storeId: actor.storeId, idempotencyKey: dto.idempotencyKey },
          },
        });
        if (dupIdem) {
          throw new ConflictException('Duplicate expense payment request (idempotencyKey already used)');
        }

        const payAmt = dMoney(dto.amount);
        const totalAmt = dMoney(expense.amount.toString());
        const paidSoFar = dMoney(expense.paidAmount.toString());
        const remaining = dMoney(totalAmt.minus(paidSoFar));

        if (payAmt.gt(remaining)) {
          throw new BadRequestException(
            `Payment (${payAmt.toFixed(2)}) exceeds remaining unpaid amount (${remaining.toFixed(2)})`
          );
        }

        let activeShiftId: string | null = null;
        let cashMoveId: string | null = null;

        if (dto.channel === FinancialChannel.CASH) {
          const shift = dto.cashShiftId
            ? await tx.cashShift.findFirst({
                where: { id: dto.cashShiftId, storeId: actor.storeId, status: ShiftStatus.OPEN },
              })
            : await tx.cashShift.findFirst({
                where: { storeId: actor.storeId, status: ShiftStatus.OPEN },
                orderBy: { openedAt: 'desc' },
              });
          if (!shift) {
            throw new BadRequestException('An open cash shift is required for cash expense payments');
          }
          activeShiftId = shift.id;
        }

        const createdPay = await tx.expensePayment.create({
          data: {
            storeId: actor.storeId,
            expenseId: expense.id,
            paidById: actor.id,
            cashShiftId: activeShiftId,
            amount: payAmt.toNumber(),
            paymentMethodCode: dto.paymentMethodCode.trim().toUpperCase(),
            channel: dto.channel,
            reference: dto.reference?.trim(),
            idempotencyKey: dto.idempotencyKey,
          },
        });

        if (dto.channel === FinancialChannel.CASH && activeShiftId) {
          const cm = await tx.cashMovement.create({
            data: {
              cashShiftId: activeShiftId,
              performedById: actor.id,
              type: CashMovementType.CASH_OUT,
              amount: payAmt.toNumber(),
              reason: `Expense ${expense.referenceNumber} (${expense.vendor})`,
              referenceId: createdPay.id,
            },
          });
          cashMoveId = cm.id;
        }

        await tx.financialMovement.create({
          data: {
            storeId: actor.storeId,
            channel: dto.channel,
            direction: MovementDirection.OUT,
            amount: payAmt.toNumber(),
            sourceType: 'EXPENSE_PAYMENT',
            sourceId: createdPay.id,
            referenceKey: `EXPENSE_PAY:${createdPay.id}`,
            cashMovementId: cashMoveId,
            performedById: actor.id,
            notes: `${expense.referenceNumber} - ${expense.vendor}`,
          },
        });

        const nextPaid = dMoney(paidSoFar.plus(payAmt));
        const nextStatus = nextPaid.gte(totalAmt)
          ? ExpenseStatus.PAID
          : ExpenseStatus.PARTIALLY_PAID;

        const updatedExpense = await tx.expense.update({
          where: { id: expense.id },
          data: { paidAmount: nextPaid.toNumber(), status: nextStatus },
          include: { category: true, payments: true },
        });

        return { expense: updatedExpense, payment: createdPay };
      });

      await this.auditService.log({
        storeId: actor.storeId,
        userId: actor.id,
        action: 'EXPENSE_PAYMENT_RECORDED',
        entityType: 'ExpensePayment',
        entityId: result.payment.id,
        afterData: {
          expenseId: id,
          amount: Number(result.payment.amount),
          channel: dto.channel,
        },
        ipAddress,
      });

      return result;
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException('Duplicate expense payment request');
      }
      throw err;
    }
  }

  async reverseExpense(
    actor: AuthenticatedUser,
    id: string,
    reason: string,
    ipAddress?: string
  ) {
    const reversal = await this.prisma.$transaction(async (tx) => {
      const original = await tx.expense.findFirst({
        where: { id, storeId: actor.storeId },
        include: { payments: true },
      });
      if (!original) throw new NotFoundException('Expense not found');

      if (
        original.status !== ExpenseStatus.APPROVED &&
        original.status !== ExpenseStatus.PAID &&
        original.status !== ExpenseStatus.PARTIALLY_PAID
      ) {
        throw new BadRequestException('Only approved or paid expenses require reversal');
      }

      const existingReversal = await tx.expense.findFirst({
        where: { storeId: actor.storeId, reversalOfId: original.id },
      });
      if (existingReversal) {
        throw new ConflictException('Expense has already been reversed');
      }

      const origAmount = dMoney(original.amount.toString());
      const paidAmount = dMoney(original.paidAmount.toString());

      const revExpense = await tx.expense.create({
        data: {
          storeId: actor.storeId,
          categoryId: original.categoryId,
          supplierId: original.supplierId,
          createdById: actor.id,
          approvedById: actor.id,
          reversalOfId: original.id,
          referenceNumber: `REV-${original.referenceNumber}`,
          vendor: original.vendor,
          amount: origAmount.neg().toNumber(),
          paidAmount: paidAmount.neg().toNumber(),
          currency: 'EGP',
          notes: `Reversal of ${original.referenceNumber}: ${reason.trim()}`,
          status: ExpenseStatus.CANCELLED,
          approvedAt: new Date(),
          cancelledAt: new Date(),
        },
      });

      await tx.expense.update({
        where: { id: original.id },
        data: { status: ExpenseStatus.CANCELLED, cancelledAt: new Date() },
      });

      // Reverse any financial movements created by payments on this expense
      for (const p of original.payments) {
        let cashMoveId: string | null = null;
        if (p.channel === FinancialChannel.CASH) {
          let targetShift = p.cashShiftId
            ? await tx.cashShift.findUnique({ where: { id: p.cashShiftId } })
            : null;
          if (!targetShift || targetShift.status !== ShiftStatus.OPEN) {
            targetShift = await tx.cashShift.findFirst({
              where: { storeId: actor.storeId, status: ShiftStatus.OPEN },
              orderBy: { openedAt: 'desc' },
            });
          }
          if (targetShift && targetShift.status === ShiftStatus.OPEN) {
            const cm = await tx.cashMovement.create({
              data: {
                cashShiftId: targetShift.id,
                performedById: actor.id,
                type: CashMovementType.CASH_IN,
                amount: Number(p.amount),
                reason: `Reversal of expense ${original.referenceNumber}`,
                referenceId: revExpense.id,
              },
            });
            cashMoveId = cm.id;
          }
        }

        await tx.financialMovement.create({
          data: {
            storeId: actor.storeId,
            channel: p.channel,
            direction: MovementDirection.IN,
            amount: Number(p.amount),
            sourceType: 'EXPENSE_REVERSAL',
            sourceId: revExpense.id,
            referenceKey: `EXPENSE_REV:${p.id}`,
            cashMovementId: cashMoveId,
            performedById: actor.id,
            notes: `Reversal of ${original.referenceNumber}: ${reason.trim()}`,
          },
        });
      }

      return revExpense;
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'EXPENSE_REVERSED',
      entityType: 'Expense',
      entityId: reversal.id,
      afterData: { originalExpenseId: id, reason },
      ipAddress,
    });

    return reversal;
  }

  // Recurring Expenses
  listRecurring(actor: AuthenticatedUser) {
    return this.prisma.recurringExpense.findMany({
      where: { storeId: actor.storeId },
      orderBy: { nextRunDate: 'asc' },
      include: { category: true },
    });
  }

  createRecurring(actor: AuthenticatedUser, dto: CreateRecurringExpenseDto) {
    return this.prisma.recurringExpense.create({
      data: {
        storeId: actor.storeId,
        categoryId: dto.categoryId,
        vendor: dto.vendor.trim(),
        amount: dMoney(dto.amount).toNumber(),
        frequency: dto.frequency,
        nextRunDate: new Date(dto.nextRunDate),
        notes: dto.notes?.trim(),
      },
      include: { category: true },
    });
  }

  async generateDueRecurring(actor: AuthenticatedUser) {
    const now = new Date();
    const due = await this.prisma.recurringExpense.findMany({
      where: {
        storeId: actor.storeId,
        isActive: true,
        nextRunDate: { lte: now },
      },
    });

    const generated: any[] = [];
    for (const rec of due) {
      const created = await this.prisma.$transaction(async (tx) => {
        const ref = `REC-${rec.id.slice(0, 6).toUpperCase()}-${now.toISOString().slice(0, 10)}-${crypto.randomBytes(2).toString('hex')}`;
        const exp = await tx.expense.create({
          data: {
            storeId: actor.storeId,
            categoryId: rec.categoryId,
            createdById: actor.id,
            referenceNumber: ref,
            vendor: rec.vendor,
            amount: rec.amount,
            paidAmount: 0,
            expenseDate: now,
            notes: rec.notes || `Recurring (${rec.frequency})`,
            status: ExpenseStatus.PENDING_APPROVAL,
            submittedAt: now,
          },
        });

        await tx.recurringExpense.update({
          where: { id: rec.id },
          data: { nextRunDate: addFrequency(rec.nextRunDate, rec.frequency) },
        });
        return exp;
      });
      generated.push(created);
    }

    return { generatedCount: generated.length, items: generated };
  }
}

