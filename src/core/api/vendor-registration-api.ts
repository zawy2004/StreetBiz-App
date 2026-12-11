import { appendFile, type PickedFile } from '@/core/api/upload';
import { apiGet, apiGetBlob, apiPathFromFileUrl, apiPost, apiPut, apiUpload } from './client';
import type { FinanceCheckoutDto } from './finance-api';

/**
 * Mirrors StreetBiz-BE `VendorRegistrationController` (REG-01…REG-05).
 * Value sets come from `Application/Common/Security/VendorConstants.cs`.
 */

/** BusinessRegistrations.vendor_type (DB CHECK). */
export const VENDOR_TYPE = {
  fixedStorefront: 'FIXED_STOREFRONT',
  itinerant: 'ITINERANT',
} as const;

export type ApiVendorType = (typeof VENDOR_TYPE)[keyof typeof VENDOR_TYPE];

/** BusinessRegistrations.owner_gender values. */
export const OWNER_GENDER = {
  male: 'MALE',
  female: 'FEMALE',
  other: 'OTHER',
} as const;
export type ApiOwnerGender = (typeof OWNER_GENDER)[keyof typeof OWNER_GENDER];

/** BusinessRegistrations.id_type values -- the legal document backing owner identity. */
export const OWNER_ID_TYPE = {
  citizenId: 'CCCD',
  passport: 'PASSPORT',
} as const;
export type ApiOwnerIdType = (typeof OWNER_ID_TYPE)[keyof typeof OWNER_ID_TYPE];

/** BusinessRegistrations.registration_status (DB CHECK). */
export type RegistrationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  /** Bước 4: an officer received the file and issued the receipt number. */
  | 'RECEIVED'
  | 'UNDER_REVIEW'
  /** Bước 5: the specialist's opinion is with the leader. */
  | 'PENDING_APPROVAL'
  /** Bước 6: approved, the (simulated) tax office is issuing the household code. */
  | 'AWAITING_TAX_CODE'
  | 'MORE_INFORMATION_REQUIRED'
  | 'APPROVED'
  /** Bước 9: paused by a Mẫu số 3 notice. */
  | 'SUSPENDED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'TERMINATED';

/** Statuses a vendor may still edit — mirrors `RegistrationStatuses.Editable`. */
export const EDITABLE_STATUSES: RegistrationStatus[] = [
  'DRAFT',
  'SUBMITTED',
  'MORE_INFORMATION_REQUIRED',
];

/** RegistrationEvidence.evidence_type (DB CHECK). */
export const EVIDENCE_TYPE = {
  /** CCCD mặt trước — số, họ tên, ngày sinh, giới tính, quốc tịch, địa chỉ thường trú. */
  identityDocument: 'IDENTITY_DOCUMENT',
  /** CCCD mặt sau — dân tộc, ngày cấp, nơi cấp (không in ở mặt trước). */
  identityDocumentBack: 'IDENTITY_DOCUMENT_BACK',
  /** Ảnh chân dung, để đối chiếu với ảnh in trên CCCD. */
  portraitSelfie: 'PORTRAIT_SELFIE',
  /** Giấy phép con của ngành nghề kinh doanh có điều kiện — không bắt buộc. */
  businessLicense: 'BUSINESS_LICENSE',
  addressProof: 'ADDRESS_PROOF',
  other: 'OTHER',
  /** Bản sao giấy tờ pháp lý của một thành viên hộ gia đình — mỗi thành viên một tệp. */
  householdMemberId: 'HOUSEHOLD_MEMBER_ID',
  /** Bản sao biên bản họp thành viên hộ gia đình về việc thành lập hộ kinh doanh. */
  householdMeetingMinutes: 'HOUSEHOLD_MEETING_MINUTES',
  /** Bản sao văn bản ủy quyền cho một thành viên làm chủ hộ kinh doanh. */
  householdAuthorization: 'HOUSEHOLD_AUTHORIZATION',
} as const;

export type ApiEvidenceType = (typeof EVIDENCE_TYPE)[keyof typeof EVIDENCE_TYPE];

export type ApiHouseholdMember = {
  memberId?: number;
  fullName: string;
  dateOfBirth: string | null;
  idNumber: string | null;
  relationshipToOwner: string | null;
  capitalContribution: number | null;
};

export type ApiRegistration = {
  registrationId: number;
  vendorType: ApiVendorType;
  displayName: string;
  declaredAddress: string | null;
  addressLatitude: number | null;
  addressLongitude: number | null;
  wardUnitId: number;
  registrationStatus: RegistrationStatus;
  fastTrackFlag: boolean;
  reviewDecisionReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
  // ---- Chủ hộ kinh doanh (Mẫu số 01 Phụ lục II, Thông tư 68/2025/TT-BTC) ----
  ownerDateOfBirth: string | null;
  ownerGender: ApiOwnerGender | null;
  ownerEthnicity: string | null;
  ownerNationality: string | null;
  idType: ApiOwnerIdType | null;
  idIssuedDate: string | null;
  idIssuedPlace: string | null;
  permanentAddress: string | null;
  contactAddress: string | null;
  // ---- Ngành nghề, quy mô hộ kinh doanh ----
  businessLine: string | null;
  businessLineCode: string | null;
  capitalAmount: number | null;
  laborCount: number | null;
  plannedStartDate: string | null;
  // ---- Cam kết ATTP / xác minh danh tính ----
  foodSafetyCommitmentAt: string | null;
  identityVerifiedAt: string | null;
  identityVerificationNote: string | null;
  householdMembers: ApiHouseholdMember[];
  /** Receipt, due day and fee of the filing (Bước 4). Absent from older servers. */
  procedure?: ApiRegistrationProcedure | null;
  /** Bước 4: set on a draft that owes the ward's registration fee before it is filed (paid by
   * payOS into the ward's account; the payment files it). Null otherwise. */
  feeDue?: ApiRegistrationFeeDue | null;
};

/** Bước 4: the registration fee a draft owes before it goes to the ward (same as the web client). */
export type ApiRegistrationFeeDue = {
  amount: number;
  payeeName: string;
  bankName: string | null;
  accountName: string | null;
  lastTransactionId: number | null;
  lastPaymentStatus: string | null;
};

/** Where a filed registration stands at the ward (same shape as the web client). */
export type ApiRegistrationProcedure = {
  /** Giấy tiếp nhận number; provisional until an officer receives the file (receivedAt). */
  receiptNumber: string | null;
  submittedAt: string;
  /** The day the result is due (yyyy-MM-dd); null until received. */
  resultDueOn: string | null;
  isOverdue: boolean;
  feeStatus: string | null;
  feeAmount: number | null;
  feeReceiptNumber: string | null;
  certificateNumber: string | null;
  certificateIssuedAt: string | null;
  receivedAt?: string | null;
  /** Working days left: 0 on the due day, negative once past; null when the clock is not running. */
  workingDaysLeft?: number | null;
  feePaidAt?: string | null;
  feePaymentId?: number | null;
};


export type ApiEvidence = {
  evidenceId: number;
  registrationId: number;
  evidenceType: ApiEvidenceType;
  fileUrl: string;
  uploadedAt: string;
};

export type ApiRegistrationDetail = {
  registration: ApiRegistration;
  evidence: ApiEvidence[];
};

export type UploadedFile = {
  fileUrl: string;
  contentType: string;
  sizeBytes: number;
};

/** Mirrors `EvidenceFiles` on the backend. */
export const EVIDENCE_MAX_BYTES = 5 * 1024 * 1024;
export const EVIDENCE_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export type RegistrationPayload = {
  vendorType: ApiVendorType;
  displayName: string;
  declaredAddress: string | null;
  addressLatitude: number | null;
  addressLongitude: number | null;
  wardUnitId: number;
  ownerDateOfBirth: string | null;
  ownerGender: ApiOwnerGender | null;
  ownerEthnicity: string | null;
  ownerNationality: string | null;
  idType: ApiOwnerIdType | null;
  idIssuedDate: string | null;
  idIssuedPlace: string | null;
  permanentAddress: string | null;
  contactAddress: string | null;
  businessLine: string | null;
  businessLineCode: string | null;
  capitalAmount: number | null;
  laborCount: number | null;
  plannedStartDate: string | null;
  foodSafetyCommitment: boolean;
  householdMembers: ApiHouseholdMember[];
};

export type EvidencePayload = {
  evidenceType: ApiEvidenceType;
  fileUrl: string;
  ocrExtractedData: string | null;
  /** Separate, explicit consent to later run AI-OCR on this photo (WARD-04/05/06's document
   * check) -- only meaningful (and only sent as true) for IDENTITY_DOCUMENT uploads. Luat Bao
   * ve du lieu ca nhan 2025 / Nghi dinh 356/2025/ND-CP requires this consent to be its own
   * affirmative action, never bundled into a general terms checkbox. */
  biometricConsent?: boolean;
};

/** Statuses the ward is still working on (no decision yet) -- same list as the web client. */
export const WITH_WARD_STATUSES: RegistrationStatus[] = [
  'SUBMITTED',
  'RECEIVED',
  'UNDER_REVIEW',
  'PENDING_APPROVAL',
  'AWAITING_TAX_CODE',
];

/** Bước 6: an official document the ward or the tax office issued, stored as PDF and DOCX. */
export type ApiRegistrationDocument = {
  id: number;
  kind: 'RECEIPT' | 'SUPPLEMENT_NOTICE' | 'CERTIFICATE' | 'TAX_NOTICE';
  kindLabel: string;
  format: 'PDF' | 'DOCX';
  documentNumber: string;
  fileName: string;
  sizeBytes: number;
  createdAt: string;
};

/** Bước 7 (HKD-11): a file someone else made in the caller's name, waiting for their confirmation. */
export type ApiOwnerConsentRequest = {
  registrationId: number;
  displayName: string;
  filerName: string;
  relationship: string | null;
  registrationStatus: RegistrationStatus;
  confirmedAt: string | null;
};

export const vendorRegistrationApi = {
  /** REG-01. The controller wraps the created row in `{ message, data }`. */
  submit: async (payload: RegistrationPayload) => {
    const response = await apiPost<{ message: string; data: ApiRegistration }>(
      '/vendor/registrations',
      payload,
    );
    return response.data;
  },

  /** REG-01: files a complete draft with the ward (DRAFT -> SUBMITTED). Creating or updating a
   * draft never files it; until this is called the ward does not see the registration. */
  file: async (registrationId: number) => {
    const response = await apiPost<{ message: string; data: ApiRegistration }>(
      `/vendor/registrations/${registrationId}/submit`,
    );
    return response.data;
  },

  /** Bước 4: opens (or shows again) the payOS VietQR for the registration fee of a draft. */
  payFee: (registrationId: number, idempotencyKey: string) =>
    apiPost<FinanceCheckoutDto>(`/vendor/registrations/${registrationId}/fee-checkout`, undefined, {
      headers: { 'Idempotency-Key': idempotencyKey },
    }),

  /** REG-03 */
  list: () => apiGet<ApiRegistration[]>('/vendor/registrations'),

  /** REG-03 detail, with the evidence documents attached so far. */
  get: (registrationId: number) =>
    apiGet<ApiRegistrationDetail>(`/vendor/registrations/${registrationId}`),

  /** Stores a document and returns the URL to attach with `submitEvidence`. */
  uploadEvidenceFile: (file: PickedFile) => {
    const form = new FormData();
    appendFile(form, file);
    return apiUpload<UploadedFile>('/uploads/evidence', form);
  },

  /** Evidence files require the bearer token, so they are fetched rather than linked. */
  downloadEvidenceFile: (fileUrl: string) => apiGetBlob(apiPathFromFileUrl(fileUrl)),

  /** REG-02 */
  submitEvidence: (registrationId: number, payload: EvidencePayload) =>
    apiPost<ApiEvidence>(`/vendor/registrations/${registrationId}/evidence`, payload),

  /** REG-04 — updating an editable registration also re-submits it for review. */
  update: (registrationId: number, payload: RegistrationPayload) =>
    apiPut<ApiRegistration>(`/vendor/registrations/${registrationId}`, payload),

  /** REG-05 */
  withdraw: (registrationId: number) =>
    apiPost<{ message: string }>(`/vendor/registrations/${registrationId}/withdraw`),

  /** Mẫu số 01 Phụ lục II, TT 68/2025/TT-BTC, filled with this registration's own data. Watermarked
   * "BẢN NHÁP" until the ward approves it. */
  downloadDocument: (registrationId: number, format: 'docx' | 'pdf'): Promise<Blob> =>
    apiGetBlob(`/vendor/registrations/${registrationId}/document?format=${format}`),

  /** Bước 6: the documents issued for this file (receipt, supplement notice, certificate, tax notice). */
  listDocuments: (registrationId: number) =>
    apiGet<ApiRegistrationDocument[]>(`/vendor/registrations/${registrationId}/documents`),

  /** Bước 7 (HKD-11): files made in the caller's name; confirmed in-app, never by SMS. */
  listFilingConsents: () => apiGet<ApiOwnerConsentRequest[]>('/vendor/filing-consents'),

  confirmFiling: (registrationId: number) =>
    apiPost<ApiOwnerConsentRequest>(`/vendor/filing-consents/${registrationId}/confirm`),
};
