import { apiDelete, apiGet, apiPost } from './client';

/** Bước 10: the purposes a person consents to (ConsentRecords). */
export type ConsentPurpose =
  'REGISTRATION_PROCESSING' | 'ID_IMAGE_STORAGE' | 'ETHNICITY' | 'SELFIE';

export type ApiConsent = {
  purpose: ConsentPurpose;
  label: string;
  granted: boolean;
  version: string | null;
  grantedAt: string | null;
  withdrawnAt: string | null;
};

export type PostAuditStatus = 'PENDING' | 'PASSED' | 'NEEDS_ADJUSTMENT' | 'VIOLATION';

export type ApiPostAudit = {
  registrationId: number;
  name: string;
  householdBusinessCode: string | null;
  approvedAt: string | null;
  status: PostAuditStatus;
  statusLabel: string;
  selectedAt: string | null;
  recordedAt: string | null;
  note: string | null;
};

export type KpiCount = { key: string; label: string; count: number };

export type ApiWardKpi = {
  from: string;
  to: string;
  byStatus: KpiCount[];
  decided: number;
  decidedOnTime: number;
  onTimeRate: number | null;
  averageProcessingDays: number | null;
  received: number;
  supplementsByCode: KpiCount[];
  supplementRate: number | null;
  postAudited: number;
  postAuditPassed: number;
  postAuditPassRate: number | null;
};

export const consentApi = {
  list: () => apiGet<ApiConsent[]>('/me/consents'),
  grant: (purpose: ConsentPurpose) => apiPost<ApiConsent[]>(`/me/consents/${purpose}`),
  /** ETHNICITY clears the stored value; SELFIE deletes the portrait. */
  withdraw: (purpose: ConsentPurpose) => apiDelete<ApiConsent[]>(`/me/consents/${purpose}`),
};
