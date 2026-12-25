/**
 * Local-timezone calendar date helpers for Dashboard, Reports, and Revenue filters.
 *
 * Ensures "Today", "7 Days", and "This Month" reflect the store's local calendar day
 * (e.g. Africa/Cairo UTC+2/+3) rather than drifting to yesterday between 00:00 and 03:00 local time.
 */

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function localDateInputValue(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function localDaysAgoInputValue(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return localDateInputValue(d);
}

export function localMonthStartInputValue(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-01`;
}

export function localDateToStartIso(ymd: string): string {
  const trimmed = ymd.trim();
  if (!DATE_ONLY_RE.test(trimmed)) return trimmed;
  const [y, m, d] = trimmed.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0).toISOString();
}

export function localDateToEndIso(ymd: string): string {
  const trimmed = ymd.trim();
  if (!DATE_ONLY_RE.test(trimmed)) return trimmed;
  const [y, m, d] = trimmed.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString();
}
