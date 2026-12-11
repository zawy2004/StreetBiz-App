/** What the queue order reads of a row. */
export type DueOrdered = {
  overdue?: boolean;
  /** ≤ 1 working day left. */
  dueSoon?: boolean;
  risk: number;
  /** yyyy-MM-dd or ISO; rows without one sort after the dated ones of the same band and risk. */
  dueOn?: string | null;
};

const band = (item: DueOrdered) => (item.overdue ? 0 : item.dueSoon ? 1 : 2);
const time = (item: DueOrdered) => {
  const t = item.dueOn ? new Date(item.dueOn).getTime() : NaN;
  return Number.isNaN(t) ? Infinity : t;
};

/**
 * Bước 4 queue order, same as the web: overdue files first, then those with ≤ 1 working day left,
 * then the rest; higher risk first inside each band, then the earliest due day.
 */
export const byDueThenRisk = (a: DueOrdered, b: DueOrdered) => band(a) - band(b) || b.risk - a.risk || time(a) - time(b);

/** "Còn 2 ngày làm việc" / "Đến hạn hôm nay" / "Quá hạn 1 ngày làm việc". Same as the web. */
export function daysLeftWords(left: number | null | undefined): string | null {
  if (left == null) return null;
  if (left > 0) return `Còn ${left} ngày làm việc`;
  if (left === 0) return 'Đến hạn hôm nay';
  return `Quá hạn ${-left} ngày làm việc`;
}

/**
 * ON_TRACK / DUE_SOON (≤ 1 working day left) / OVERDUE, from what the server sends: its own
 * dueState when present, else isOverdue and the working days left (same rule as the web).
 */
export function dueStateOf(r: {
  dueState?: 'ON_TRACK' | 'DUE_SOON' | 'OVERDUE' | null;
  isOverdue?: boolean;
  workingDaysLeft?: number | null;
}): 'ON_TRACK' | 'DUE_SOON' | 'OVERDUE' | null {
  if (r.dueState) return r.dueState;
  if (r.isOverdue) return 'OVERDUE';
  if (r.workingDaysLeft == null) return null;
  return r.workingDaysLeft < 0 ? 'OVERDUE' : r.workingDaysLeft <= 1 ? 'DUE_SOON' : 'ON_TRACK';
}
