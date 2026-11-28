import { appendFile, type PickedFile } from '@/core/api/upload';
import { apiDelete, apiGet, apiPost, apiPut, apiUpload } from './client';

export type SellerStore = {
  storefrontId: number;
  registrationId: number;
  contractId: number;
  name: string;
  description: string | null;
  availabilityStatus: string;
  /** The stall's own photo (`/api/uploads/menu-images/...`); missing or null shows none. */
  imageUrl?: string | null;
};
export type StoreInput = Omit<SellerStore, 'storefrontId' | 'imageUrl'> & {
  /** From `uploadMenuImage`; '' removes the photo, omitted keeps it. */
  imageUrl?: string;
};
/** Where a dish stands with ATTP; MISSING and PENDING dishes are not shown to buyers. */
export type DishFoodSafetyStatus = 'NOT_REQUIRED' | 'MISSING' | 'PENDING' | 'APPROVED';
export type SellerMenuItem = {
  menuItemId: number;
  storefrontId: number;
  categoryId: number;
  name: string;
  description: string | null;
  unitPrice: number;
  availabilityStatus: string;
  imageUrl: string | null;
  categoryName: string;
  requiresFoodSafety: boolean;
  foodSafetyStatus: DishFoodSafetyStatus;
  foodSafetyExpiresOn: string | null;
  /** English name for the price board, typed by the vendor (optional). */
  nameEn: string | null;
  /** What one price buys ("ổ", "ly", "kg"…), as posted on the price board. */
  priceUnit: string;
};
/** The stall's dishes plus how many it may sell at once. */
export type SellerMenu = { items: SellerMenuItem[]; maxItems: number };
export type MenuInput = {
  categoryId: number;
  name: string;
  description: string | null;
  unitPrice: number;
  availabilityStatus: string;
  /** From `uploadMenuImage`; required for a new dish, omit to keep the current photo. */
  imageUrl?: string | null;
  /** Required, 1–30 characters (Luật Giá 2023 Điều 29: a posted price names its unit); 422 without it. */
  priceUnit: string;
  /** Optional, at most 180 characters. */
  nameEn?: string | null;
};
/** One dish as the price board shows it. */
export type PriceBoardItem = {
  menuItemId: number;
  name: string;
  nameEn: string | null;
  priceUnit: string;
  unitPrice: number;
};
export type PriceChangeKind = 'CREATED' | 'UPDATED' | 'ARCHIVED' | 'RESTORED';
/** One append-only row of the stall's price history: the whole dish as it stood after a change. */
export type PriceHistoryEntry = {
  priceHistoryId: number;
  menuItemId: number;
  name: string;
  nameEn: string | null;
  priceUnit: string;
  unitPrice: number;
  /** The dish's price on its previous row; null for its first row. */
  previousUnitPrice: number | null;
  isListed: boolean;
  changeKind: PriceChangeKind;
  changedAt: string;
  /** The vendor's own name, or "Quản trị viên" for a moderator's hide/restore. */
  changedByName: string;
};
/**
 * BUY-06: the stall's price board as the vendor manages it. `version` is "Bản số N"; `qrUrl` is
 * what the printed board's QR encodes (`/q/{token}?v=N`) and `printUrl` the public A5 page. Both
 * are null without a live permit or without the server's public base URL.
 */
export type SellerPriceBoard = {
  storefrontId: number;
  storefrontName: string;
  slotCode: string | null;
  version: number;
  updatedAt: string | null;
  qrUrl: string | null;
  printUrl: string | null;
  items: PriceBoardItem[];
  /** The 50 latest changes, newest first. */
  history: PriceHistoryEntry[];
  /**
   * One paper board per slot the business holds with a live permit: same prices, each with that
   * slot's own signed QR. `qrUrl`/`printUrl` above are the first of these (the storefront's slot).
   */
  boards: PriceBoardPermit[];
};
export type PriceBoardPermit = { permitId: number; contractId: number; slotCode: string; qrUrl: string | null; printUrl: string | null };
export type SellerCategory = { categoryId: number; name: string; requiresFoodSafety: boolean };
export type RentalChoice = {
  contractId: number;
  applicationId: number;
  slotCode: string;
  startDate: string;
  endDate: string;
  contractStatus: string;
};
export type ApplicationChoice = { applicationId: number; registrationId: number };

/** One weekly opening window: ISO weekday (Monday = 1) and "HH:mm" times. */
export type BusinessHour = { dayOfWeek: number; opensAt: string; closesAt: string };
/** The hours the ward rents the pitch for; `overnight` when it runs past midnight (from is later than to). */
export type RentalWindow = { from: string; to: string; overnight: boolean };
export type StoreHours = {
  storefrontId: number;
  hours: BusinessHour[];
  allowedWindow: RentalWindow | null;
  availabilityStatus: string;
  /** Open right now: the switch is on and the hours (if any) cover this minute, Da Nang time. */
  isOpenNow: boolean;
};

export const sellerStoreApi = {
  /** STORE-03: the stall's weekly opening hours and the ward's rental window they must fit. */
  hours: (id: number) => apiGet<StoreHours>(`/seller/storefronts/${id}/business-hours`),
  /** Replaces the whole week; an empty list clears it. */
  saveHours: (id: number, hours: BusinessHour[]) =>
    apiPut<StoreHours>(`/seller/storefronts/${id}/business-hours`, { hours }),
  stores: () => apiGet<SellerStore[]>('/seller/storefronts'),
  saveStore: (id: number | null, input: StoreInput) =>
    id === null
      ? apiPost<SellerStore>('/seller/storefronts', input)
      : apiPut<SellerStore>(`/seller/storefronts/${id}`, input),
  categories: () => apiGet<SellerCategory[]>('/seller/storefronts/food-categories'),
  menu: (id: number) => apiGet<SellerMenu>(`/seller/storefronts/${id}/menu-items`),
  /** Stores a dish or stall photo (public) and returns the URL to send as `imageUrl`. */
  uploadMenuImage: (file: PickedFile) => {
    const form = new FormData();
    appendFile(form, file);
    return apiUpload<{ fileUrl: string }>('/uploads/menu-images', form);
  },
  saveItem: (storeId: number, id: number | null, input: MenuInput) =>
    id === null
      ? apiPost<SellerMenuItem>(`/seller/storefronts/${storeId}/menu-items`, input)
      : apiPut<SellerMenuItem>(`/seller/storefronts/${storeId}/menu-items/${id}`, input),
  archiveItem: (storeId: number, id: number) =>
    apiDelete<void>(`/seller/storefronts/${storeId}/menu-items/${id}`),
  priceBoard: (storeId: number) => apiGet<SellerPriceBoard>(`/seller/storefronts/${storeId}/price-board`),
  contracts: () => apiGet<RentalChoice[]>('/vendor/rental-contracts?status=ACTIVE'),
  applications: () => apiGet<ApplicationChoice[]>('/vendor/rental-applications'),
};
