import type { LevelCheck, VendorLevel, VendorLevelStep } from '@/core/api';

/** Where "Làm ngay" goes for a check the vendor can fix; the ward's own checks have no route. */
export const LEVEL_ACTION_ROUTE: Record<NonNullable<LevelCheck['action']>, string> = {
  registration: '/vendor/home/registrations',
  penalties: '/vendor/finance',
};

/** The level above the one held, or null at the top (cấp 5). */
export function nextLevel(level: VendorLevel): VendorLevelStep | null {
  return level.levels.find((l) => l.level === level.currentLevel + 1) ?? null;
}
