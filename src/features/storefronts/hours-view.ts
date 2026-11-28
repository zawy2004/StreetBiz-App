import type { BusinessHour, RentalWindow } from '@/core/api/seller-store-api';

/** ISO weekdays, Monday first: the order the editor lists them and the server stores them. */
export const DAYS = [
  { day: 1, label: 'Thứ Hai', short: 'T2' },
  { day: 2, label: 'Thứ Ba', short: 'T3' },
  { day: 3, label: 'Thứ Tư', short: 'T4' },
  { day: 4, label: 'Thứ Năm', short: 'T5' },
  { day: 5, label: 'Thứ Sáu', short: 'T6' },
  { day: 6, label: 'Thứ Bảy', short: 'T7' },
  { day: 7, label: 'Chủ nhật', short: 'CN' },
] as const;

/** The server's own limit (StorefrontHours.Validate). */
export const MAX_WINDOWS_PER_DAY = 3;
export const DEFAULT_WINDOW = { opensAt: '08:00', closesAt: '12:00' };

export type Window = { opensAt: string; closesAt: string };
/** Index 0 is Monday; a day with no windows is closed all day. */
export type Week = Window[][];

export const emptyWeek = (): Week => DAYS.map(() => []);

/** "HH:mm" or "HH:mm:ss" → "HH:mm". */
const hhmm = (time: string) => time.slice(0, 5);

export function toWeek(hours: BusinessHour[]): Week {
  const week = emptyWeek();
  for (const h of hours) {
    week[h.dayOfWeek - 1]?.push({ opensAt: hhmm(h.opensAt), closesAt: hhmm(h.closesAt) });
  }
  return week.map((day) => [...day].sort((a, b) => a.opensAt.localeCompare(b.opensAt)));
}

/** The payload, and for each row of it where it came from (so a server error can find its line). */
export function fromWeek(week: Week): { hours: BusinessHour[]; origin: { day: number; index: number }[] } {
  const hours: BusinessHour[] = [];
  const origin: { day: number; index: number }[] = [];
  week.forEach((windows, dayIndex) =>
    windows.forEach((w, index) => {
      hours.push({ dayOfWeek: dayIndex + 1, opensAt: w.opensAt, closesAt: w.closesAt });
      origin.push({ day: dayIndex, index });
    }),
  );
  return { hours, origin };
}

export const sameWeek = (a: Week, b: Week) => JSON.stringify(a) === JSON.stringify(b);

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Does a window sit inside the hours the ward rents the pitch for? Same rule as the server. */
export function fitsRentalWindow(w: Window, allowed: RentalWindow | null): boolean {
  if (!allowed) return true;
  const from = hhmm(allowed.from);
  const to = hhmm(allowed.to);
  return allowed.overnight ? w.opensAt >= from || w.closesAt <= to : from <= w.opensAt && w.closesAt <= to;
}

export const describeRentalWindow = (allowed: RentalWindow) =>
  `${hhmm(allowed.from)}–${hhmm(allowed.to)}${allowed.overnight ? ' (qua đêm)' : ''}`;

/** Per-line problems, keyed "dayIndex.windowIndex"; an empty object means the week can be saved. */
export function validateWeek(week: Week, allowed: RentalWindow | null): Record<string, string> {
  const errors: Record<string, string> = {};
  week.forEach((windows, dayIndex) => {
    windows.forEach((w, index) => {
      const key = `${dayIndex}.${index}`;
      if (!TIME.test(w.opensAt) || !TIME.test(w.closesAt)) errors[key] = 'Nhập giờ mở và đóng cửa.';
      else if (w.opensAt >= w.closesAt)
        errors[key] = 'Giờ mở phải trước giờ đóng. Mở đến nửa đêm thì chọn 23:59; ca sau nửa đêm ghi ở ngày kế tiếp.';
      else if (!fitsRentalWindow(w, allowed)) errors[key] = `Ngoài giờ cho thuê của khu vực (${describeRentalWindow(allowed!)}).`;
    });
    const sorted = windows
      .map((w, index) => ({ ...w, index }))
      .filter((w) => !errors[`${dayIndex}.${w.index}`])
      .sort((a, b) => a.opensAt.localeCompare(b.opensAt));
    for (let n = 1; n < sorted.length; n++) {
      // Windows that only touch (close 12:00, open 12:00) are fine.
      if (sorted[n]!.opensAt < sorted[n - 1]!.closesAt) errors[`${dayIndex}.${sorted[n]!.index}`] = 'Chồng lên một khung giờ khác trong ngày.';
    }
  });
  return errors;
}

/** Copies one day's windows onto other days (replacing what they had). */
export function copyDay(week: Week, from: number, to: number[]): Week {
  return week.map((windows, i) => (to.includes(i) && i !== from ? week[from]!.map((w) => ({ ...w })) : windows));
}

/** The next window after the last one of a day: from where it closes to midnight, else the default. */
export function nextWindow(windows: Window[]): Window {
  const last = windows[windows.length - 1];
  return last && last.closesAt < '23:00' ? { opensAt: last.closesAt, closesAt: '23:59' } : { ...DEFAULT_WINDOW };
}

/** A day's hours in one line, for the row summary and screen readers: "08:00–12:00, 17:00–22:00". */
export const describeDay = (windows: Window[]) =>
  windows.length === 0 ? 'Nghỉ cả ngày' : windows.map((w) => `${w.opensAt}–${w.closesAt}`).join(', ');
