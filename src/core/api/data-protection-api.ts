import { apiDelete, apiGet, apiPost } from './client';

/** Bước 10: the purposes a person consents to (ConsentRecords). Same as the web client. */
export type ConsentPurpose = 'REGISTRATION_PROCESSING' | 'ID_IMAGE_STORAGE' | 'ETHNICITY' | 'SELFIE';

export type ApiConsent = {
  purpose: ConsentPurpose;
  label: string;
  granted: boolean;
  version: string | null;
  grantedAt: string | null;
  withdrawnAt: string | null;
};

export const consentApi = {
  list: () => apiGet<ApiConsent[]>('/me/consents'),
  grant: (purpose: ConsentPurpose) => apiPost<ApiConsent[]>(`/me/consents/${purpose}`),
  /** ETHNICITY clears the stored value; SELFIE deletes the portrait. */
  withdraw: (purpose: ConsentPurpose) => apiDelete<ApiConsent[]>(`/me/consents/${purpose}`),
};
