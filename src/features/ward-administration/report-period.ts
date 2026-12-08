import type { ReportPeriod } from './useWardReports';

/** The periods the ward's money screens offer, in Vietnamese local days. */
export type Preset = 'thisMonth' | 'lastMonth' | 'd30' | 'year';
export const PRESETS: { key: Preset; label: string }[] = [
  { key: 'thisMonth', label: 'Tháng này' },
  { key: 'lastMonth', label: 'Tháng trước' },
  { key: 'd30', label: '30 ngày' },
  { key: 'year', label: 'Năm nay' },
];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function periodOf(p: Preset, now = new Date()): ReportPeriod {
  if (p === 'thisMonth') return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) };
  if (p === 'lastMonth') return { from: ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: ymd(new Date(now.getFullYear(), now.getMonth(), 0)) };
  if (p === 'd30') {
    const f = new Date(now);
    f.setDate(f.getDate() - 30);
    return { from: ymd(f), to: ymd(now) };
  }
  return { from: ymd(new Date(now.getFullYear(), 0, 1)), to: ymd(now) };
}
