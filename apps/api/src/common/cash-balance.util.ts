import { CashMovementType, FinancialChannel, MovementDirection } from '@prisma/client';
import { Decimal, dMoney } from './decimal.util';

export interface CashShiftForBalance {
  id: string;
  cashRegisterId?: string | null;
  openedAt: Date | string;
  movements: {
    type: CashMovementType;
    amount: Decimal.Value | { toString(): string };
    referenceId?: string | null;
  }[];
}

export interface CashFinancialMovementForBalance {
  channel: FinancialChannel;
  direction: MovementDirection;
  amount: Decimal.Value | { toString(): string };
  cashMovementId?: string | null;
}

/**
 * Authoritative store physical cash balance computation shared across
 * CashShiftsService and FinancialReportsService.
 *
 * Rules:
 * - For the first shift ever on a cash register, OPENING_FLOAT adds to the balance.
 * - For subsequent shifts on the same register:
 *   - Carryover OPENING_FLOAT (referenceId == null) is NOT re-added (prevents double counting).
 *   - Freshly deposited OPENING_FLOAT (referenceId === shift.id) IS added once.
 * - CASH_SALE and CASH_IN increase balance; CASH_REFUND and CASH_OUT decrease balance.
 * - Unlinked CASH FinancialMovements (cashMovementId == null) also apply.
 */
export function computePhysicalCashBalance(
  cashShifts: CashShiftForBalance[],
  finMovements: CashFinancialMovementForBalance[]
): Decimal {
  const sortedShifts = [...cashShifts].sort(
    (a, b) => new Date(a.openedAt).getTime() - new Date(b.openedAt).getTime()
  );

  const seenRegisters = new Set<string>();
  let physicalCashBalance = new Decimal(0);

  for (const shift of sortedShifts) {
    const regKey = shift.cashRegisterId ?? '__default__';
    const isFirstShiftForRegister = !seenRegisters.has(regKey);
    seenRegisters.add(regKey);

    for (const m of shift.movements ?? []) {
      const amt = new Decimal(m.amount.toString());
      if (m.type === CashMovementType.OPENING_FLOAT) {
        if (isFirstShiftForRegister || (m.referenceId && m.referenceId === shift.id)) {
          physicalCashBalance = physicalCashBalance.plus(amt);
        }
      } else if (
        m.type === CashMovementType.CASH_SALE ||
        m.type === CashMovementType.CASH_IN
      ) {
        physicalCashBalance = physicalCashBalance.plus(amt);
      } else if (
        m.type === CashMovementType.CASH_REFUND ||
        m.type === CashMovementType.CASH_OUT
      ) {
        physicalCashBalance = physicalCashBalance.minus(amt);
      }
    }
  }

  for (const fm of finMovements) {
    if (fm.channel === FinancialChannel.CASH && !fm.cashMovementId) {
      if (fm.direction === MovementDirection.IN) {
        physicalCashBalance = physicalCashBalance.plus(fm.amount.toString());
      } else {
        physicalCashBalance = physicalCashBalance.minus(fm.amount.toString());
      }
    }
  }

  return dMoney(physicalCashBalance);
}
