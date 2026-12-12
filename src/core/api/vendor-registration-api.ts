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
  /** Bước 4: the ward received the file (receipt number and due day given). */
  | 'RECEIVED'
  | 'UNDER_REVIEW'
  /** Bước 5: the specialist gave an opinion; waiting for the approver. */
  | 'PENDING_APPROVAL'
  /** Bước 6: approved; the tax office is issuing the household business code. */
  | 'AWAITING_TAX_CODE'
  | 'MORE_INFORMATION_REQUIRED'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'SUSPENDED'
  /** The household business ended (a post-registration procedure). */
  | 'TERMINATED';

/** Statuses a vendor may still edit — mirrors `RegistrationStatuses.Editable`. */
export const EDITABLE_STATUSES: RegistrationStatus[] = [
  'DRAFT',
  'SUBMITTED',
  'MORE_INFORMATION_REQUIRED',
];

/** Filed and with the ward, not decided yet — mirrors `RegistrationStatuses.ActivePending`. */
export const WITH_WARD_STATUSES: string[] = [
  'SUBMITTED',
  'RECEIVED',
  'UNDER_REVIEW',
  'PENDING_APPROVAL',
  'AWAITING_TAX_CODE',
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
  /** Ảnh Giấy chứng nhận đăng ký hộ kinh doanh đã có (lối vào A). */
  businessCertificate: 'BUSINESS_CERTIFICATE',
} as const;

export type ApiEvidenceType = (typeof EVIDENCE_TYPE)[keyof typeof EVIDENCE_TYPE];

export type ApiHouseholdMember = {
  memberId?: number;
  fullName: string;
  dateOfBirth: string | null;
  idNumber: string | null;
  relationshipToOwner: string | null;
  capitalContribution: number | null;
  // ---- Mẫu số 1 mục 7: the members table also lists the owner (isOwner) ----
  gender?: ApiOwnerGender | null;
  nationality?: string | null;
  ethnicity?: string | null;
  permanentAddress?: string | null;
  currentAddress?: string | null;
  isOwner?: boolean;
};

/** How the household reaches StreetBiz (Bước 2): BusinessRegistrations.entry_route. */
export const ENTRY_ROUTE = {
  /** Already holds a household business certificate: the ward compares and confirms it. */
  existingCertificate: 'EXISTING_CERTIFICATE',
  /** Registers a new household business through the ward (the full procedure). */
  newRegistration: 'NEW_REGISTRATION',
  /** A low-income street seller who need not register (khoản 3 Điều 82 Nghị định 168/2025). */
  exemptItinerant: 'EXEMPT_ITINERANT',
} as const;
export type ApiEntryRoute = (typeof ENTRY_ROUTE)[keyof typeof ENTRY_ROUTE];

/** Mẫu số 1 mục 6: one person or the members of a household register the business. */
export const REGISTRATION_FORM = { individual: 'INDIVIDUAL', household: 'HOUSEHOLD' } as const;
export type ApiRegistrationForm = (typeof REGISTRATION_FORM)[keyof typeof REGISTRATION_FORM];

/** Mẫu số 1 mục 5: how VAT is worked out. PRESUMPTIVE is offered only where the ward allows it. */
export const VAT_METHOD = { declaration: 'DECLARATION', presumptive: 'PRESUMPTIVE' } as const;
export type ApiVatMethod = (typeof VAT_METHOD)[keyof typeof VAT_METHOD];

/** A line of the business-lines table (Mẫu số 1 mục 3); the main one has a level-4 code. */
export type ApiRegistrationBusinessLine = {
  lineCode: string | null;
  lineName: string;
  isMain: boolean;
};

/** A level-4 line of the Vietnamese economic-sectors system, from GET /api/business-lines. */
export type ApiBusinessLine = {
  code: string;
  name: string;
  isConditional: boolean;
  isFoodRelated: boolean;
};

/** A non-blocking finding returned with the registration (for example HKD-07, a conditional line). */
export type ApiRegistrationNotice = { code: string; field: string; message: string };

/** GET /api/vendor/registrations/name-check: the printed name and whether the ward already has it. */
export type ApiBusinessNameCheck = {
  householdBusinessName: string;
  forbiddenWord: string | null;
  taken: boolean;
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
  // ---- Mẫu số 1 Phụ lục II, Thông tư 68/2025/TT-BTC (absent from servers older than it) ----
  registrationForm?: ApiRegistrationForm;
  businessNameForeign?: string | null;
  businessNameShort?: string | null;
  hqPhone?: string | null;
  noFixedLocation?: boolean;
  currentAddress?: string | null;
  idExpiryDate?: string | null;
  taxNoticeAddress?: string | null;
  vatMethod?: ApiVatMethod;
  commitDataSharingAt?: string | null;
  commitEligibilityAt?: string | null;
  commitPremisesAt?: string | null;
  commitTruthfulAt?: string | null;
  ethnicityConsentAt?: string | null;
  idImageConsentAt?: string | null;
  ocrConfirmedAt?: string | null;
  capitalAmountInWords?: string | null;
  businessLines?: ApiRegistrationBusinessLine[] | null;
  notices?: ApiRegistrationNotice[] | null;
  entryRoute?: ApiEntryRoute;
  householdBusinessCode?: string | null;
  existingCertificateIssuedOn?: string | null;
  existingCertificateIssuer?: string | null;
  lowIncomeDeclaredAt?: string | null;
  /** "Hộ kinh doanh" or "Hồ sơ người bán" (an exempt street seller). */
  resultKind?: string | null;
  /** "HỘ KINH DOANH …" as Mẫu số 1 prints it; null for a seller's file. */
  householdBusinessName?: string | null;
  /** Where the file stands at the ward: receipt, due day (absent on a draft and from older servers). */
  procedure?: ApiRegistrationProcedure | null;
  /** Bước 4: set on a draft that owes the ward's registration fee before it is filed (paid by
   * payOS into the ward's account; the payment files it). */
  feeDue?: ApiRegistrationFeeDue | null;
};

/** The registration procedure at the ward (the fields this app shows). */
export type ApiRegistrationProcedure = {
  receiptNumber: string;
  submittedAt: string;
  resultDueOn: string | null;
  isOverdue: boolean;
  feeStatus: 'PAID' | 'EXEMPT' | null;
  feeAmount: number | null;
  receivedAt?: string | null;
  workingDaysLeft?: number | null;
  feePaidAt?: string | null;
};

/** Bước 4: the registration fee a draft owes before it goes to the ward. */
export type ApiRegistrationFeeDue = {
  amount: number;
  payeeName: string;
  bankName: string | null;
  accountName: string | null;
  lastTransactionId: number | null;
  lastPaymentStatus: string | null;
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
  // ---- Mẫu số 1 (Bước 1) and the entry route (Bước 2) ----
  entryRoute?: ApiEntryRoute;
  registrationForm?: ApiRegistrationForm;
  businessNameForeign?: string | null;
  businessNameShort?: string | null;
  hqPhone?: string | null;
  noFixedLocation?: boolean;
  currentAddress?: string | null;
  idExpiryDate?: string | null;
  taxNoticeAddress?: string | null;
  vatMethod?: ApiVatMethod;
  commitDataSharing?: boolean;
  commitEligibility?: boolean;
  commitPremises?: boolean;
  commitTruthful?: boolean;
  ethnicityConsent?: boolean;
  idImageConsent?: boolean;
  ocrConfirmed?: boolean;
  businessLines?: ApiRegistrationBusinessLine[];
  householdBusinessCode?: string | null;
  existingCertificateIssuedOn?: string | null;
  existingCertificateIssuer?: string | null;
  lowIncomeDeclared?: boolean;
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

  /** REG-03 */
  list: () => apiGet<ApiRegistration[]>('/vendor/registrations'),

  /** Bước 4: opens (or shows again) the payOS VietQR for the registration fee of a draft. */
  payFee: (registrationId: number, idempotencyKey: string) =>
    apiPost<FinanceCheckoutDto>(`/vendor/registrations/${registrationId}/fee-checkout`, undefined, {
      headers: { 'Idempotency-Key': idempotencyKey },
    }),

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

  /** Mẫu số 1 mục 1 as it is typed: the printed name and whether the ward already has it (HKD-04). */
  checkName: (name: string, wardUnitId: number, excludeId?: number | null) =>
    apiGet<ApiBusinessNameCheck>(
      `/vendor/registrations/name-check?${new URLSearchParams({
        name,
        wardUnitId: String(wardUnitId),
        ...(excludeId ? { excludeId: String(excludeId) } : {}),
      })}`,
    ),

  /** Level-4 business lines matching `query` (code or words), for the business-lines table. */
  searchBusinessLines: (query: string) =>
    apiGet<ApiBusinessLine[]>(`/business-lines?${new URLSearchParams({ query })}`),

  /** Bước 6: receipt, supplement notice, certificate and tax-office notice, newest first. */
  listDocuments: (registrationId: number) =>
    apiGet<ApiRegistrationDocument[]>(`/vendor/registrations/${registrationId}/documents`),

  /** Bước 7: who files on the household head's behalf (HKD-11). */
  getFiler: (registrationId: number) =>
    apiGet<ApiRegistrationFiler | null>(`/vendor/registrations/${registrationId}/filer`),

  /** Filings someone made in the caller's name, waiting for their confirmation (no SMS). */
  listFilingConsents: () => apiGet<ApiOwnerConsentRequest[]>('/vendor/filing-consents'),

  confirmFiling: (registrationId: number) =>
    apiPost<ApiOwnerConsentRequest>(`/vendor/filing-consents/${registrationId}/confirm`),

  getFoodSafety: (registrationId: number) =>
    apiGet<ApiFoodSafety>(`/vendor/registrations/${registrationId}/food-safety`),

  signFoodSafetyCommitment: (registrationId: number) =>
    apiPost<ApiFoodSafety>(`/vendor/registrations/${registrationId}/food-safety/commitment`),

  setFoodSafetyCertificate: (
    registrationId: number,
    body: { certificateNumber: string; issuedOn: string; expiresOn: string },
  ) => apiPut<ApiFoodSafety>(`/vendor/registrations/${registrationId}/food-safety/certificate`, body),
};

export type ApiRegistrationFiler = {
  ownerAccountId: number;
  ownerName: string;
  ownerPhoneMasked: string;
  relationship: string | null;
  ownerConfirmedAt: string | null;
  authorizationOnFile: boolean;
};

export type ApiOwnerConsentRequest = {
  registrationId: number;
  displayName: string;
  filerName: string;
  relationship: string | null;
  registrationStatus: string;
  confirmedAt: string | null;
};

export type ApiFoodSafety = {
  mode: 'COMMITMENT' | 'CERTIFICATE' | 'NOT_APPLICABLE';
  modeLabel: string;
  commitmentAt: string | null;
  certificateNumber: string | null;
  certificateIssuedOn: string | null;
  certificateExpiresOn: string | null;
  satisfied: boolean;
  notices: ApiRegistrationNotice[];
};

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
