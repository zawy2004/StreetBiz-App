import { apiDelete, apiGet, apiPost, apiPut } from './client';

/**
 * The address that receives transactional mail (registration results, receipts, permit expiry).
 * `email` is set only once proven by the 6-digit code; `pendingEmail` is where a live code was sent.
 * Sign-in stays phone-based.
 */
export type AccountEmail = {
  email: string | null;
  verified: boolean;
  pendingEmail: string | null;
  codeExpiresAtUtc: string | null;
  notificationsEnabled: boolean;
};

export const ACCOUNT_EMAIL_KEY = ['account', 'email'] as const;

export const accountEmailApi = {
  get: () => apiGet<AccountEmail>('/account/email'),
  /** 429 with retryAfterSeconds when asked again within a minute (or past 5 an hour). */
  requestCode: (email: string) => apiPost<AccountEmail>('/account/email/code', { email }),
  verify: (code: string) => apiPost<AccountEmail>('/account/email/verify', { code }),
  remove: () => apiDelete<AccountEmail>('/account/email'),
  setNotifications: (enabled: boolean) => apiPut<AccountEmail>('/account/email/notifications', { enabled }),
};
