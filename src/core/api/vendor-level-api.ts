import { apiGet } from './client';

/** Bước 8: one check of a level; `action` says where the vendor fixes it (null: the ward does it). */
export type LevelCheck = {
  code: string;
  label: string;
  met: boolean;
  action: 'registration' | 'penalties' | null;
};

export type VendorLevelStep = {
  level: number;
  name: string;
  description: string;
  reached: boolean;
  checks: LevelCheck[];
};

export type VendorLevel = {
  vendorId: number;
  currentLevel: number;
  currentName: string;
  storedLevel: number | null;
  levels: VendorLevelStep[];
  nextMissing: LevelCheck[];
};

export const vendorLevelApi = {
  mine: () => apiGet<VendorLevel>('/vendor/level'),
};
