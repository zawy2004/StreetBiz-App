import { apiGet, apiPost } from './client';

/** Bước 9: the procedures after the certificate (Mẫu số 2–6, Thông tư 68/2025). Same as the web client. */
export type ChangeKind = 'CHANGE' | 'SUSPEND' | 'RESUME' | 'TERMINATE' | 'WITHDRAW_PROCEDURE' | 'REISSUE';

export type ChangeStatus =
  | 'SUBMITTED'
  | 'RECEIVED'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'RECORDED'
  | 'REJECTED'
  | 'WITHDRAWN';

export const OPEN_CHANGE_STATUSES: ChangeStatus[] = ['SUBMITTED', 'RECEIVED', 'PENDING_APPROVAL'];

export type ApiFieldChange = { field: string; label: string; oldValue: string | null; newValue: string | null };

export type ApiChangeRequest = {
  id: number;
  registrationId: number;
  registrationName: string;
  kind: ChangeKind;
  kindLabel: string;
  form: string;
  status: ChangeStatus;
  statusLabel: string;
  wardUnitId: number;
  receiptNumber: string | null;
  dueDate: string | null;
  createdAt: string;
  decidedAt: string | null;
  decisionReason: string | null;
  changes: ApiFieldChange[];
  fromDate: string | null;
  toDate: string | null;
  reason: string | null;
  allowedActions: string[];
};

export type ApiRegistrationVersion = {
  id: number;
  version: number;
  changeRequestId: number | null;
  snapshot: string;
  createdAt: string;
};

/** Mẫu số 2: only the fields given are changed. */
export type ChangeInput = {
  name?: string;
  address?: string;
  businessLine?: string;
  capitalAmount?: number;
};

export type FileChangeBody = {
  kind: ChangeKind;
  change?: ChangeInput;
  fromDate?: string;
  toDate?: string;
  reason?: string;
  targetChangeRequestId?: number;
};

export const changeRequestsPath = (registrationId: number) => `/vendor/registrations/${registrationId}/change-requests`;

export const registrationChangeApi = {
  list: (registrationId: number) => apiGet<ApiChangeRequest[]>(changeRequestsPath(registrationId)),
  file: (registrationId: number, body: FileChangeBody) =>
    apiPost<ApiChangeRequest>(changeRequestsPath(registrationId), body),
  /** The PDF of the form (Mẫu số 2–6), fetched with the bearer token. */
  formPath: (registrationId: number, requestId: number) => `${changeRequestsPath(registrationId)}/${requestId}/form`,
  history: (registrationId: number) =>
    apiGet<ApiRegistrationVersion[]>(`/vendor/registrations/${registrationId}/history`),
};
