import type { StatusTone } from '@/theme';

/** Wording for a slot's rental contracts: statuses, dates and terms (as the web's tenancy-format.ts). Pure. */

const CONTRACT_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  ACTIVE: { label: 'Đang thuê', tone: 'ok' },
  SUSPENDED: { label: 'Đang đình chỉ', tone: 'danger' },
  EXPIRED: { label: 'Đã hết hạn', tone: 'neutral' },
  CANCELLED: { label: 'Đã huỷ', tone: 'neutral' },
  REVOKED: { label: 'Đã thu hồi', tone: 'danger' },
};

export const contractStatusOf = (code: string): { label: string; tone: StatusTone } => CONTRACT_STATUS[code] ?? { label: code, tone: 'neutral' };

/** A calendar day as `YYYY-MM-DD` is shown as dd/mm/yyyy, without any time-zone shift. */
export function dayText(isoDay: string): string {
  const [y, m, d] = isoDay.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** Whole days from `from` to `to` (both `YYYY-MM-DD`). */
export function daysBetween(from: string, to: string): number {
  const at = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((at(to) - at(from)) / 86_400_000);
}

/** Today as `YYYY-MM-DD` in Vietnam, whatever the phone's own zone. */
export function todayInVietnam(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** The day, in Vietnam, of a moment sent as a UTC timestamp. */
export const sentDay = (iso: string) => dayText(todayInVietnam(new Date(iso)));

/** "90 ngày (3 tháng)": a term in days, with whole months when it is one. */
export function termText(days: number): string {
  if (days >= 30 && days % 30 === 0) return `${days} ngày (${days / 30} tháng)`;
  return `${days} ngày`;
}

/** How long the contract still runs, and how urgent that is. */
export function remaining(endDate: string, today: string): { text: string; tone: StatusTone } {
  const left = daysBetween(today, endDate);
  if (left < 0) return { text: `Đã quá hạn ${-left} ngày`, tone: 'danger' };
  if (left === 0) return { text: 'Hết hạn hôm nay', tone: 'danger' };
  return { text: `Còn ${left} ngày`, tone: left <= 14 ? 'pending' : 'ok' };
}
