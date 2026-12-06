import { apiGet, apiPost, apiPut } from './client';

/**
 * ATTP (food-safety) certificates for some dishes of a stall. The vendor submits, the ward
 * reviews and forwards the file to the department (Chi cục ATTP, outside the system), then
 * records the department's result.
 */
export type FoodSafetyStatus =
  | 'SUBMITTED'
  | 'MORE_INFORMATION_REQUIRED'
  | 'FORWARDED'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN';

/**
 * The dossier of Điều 36 NĐ 15/2018/NĐ-CP (sửa bởi NĐ 155/2018): the first five are required,
 * the server refuses a file without them; the last three are optional.
 */
export type FoodSafetyEvidenceType =
  | 'APPLICATION_FORM'
  | 'BUSINESS_REGISTRATION'
  | 'PREMISES_DESCRIPTION'
  | 'HEALTH_CHECK'
  | 'TRAINING'
  | 'PREMISES_PHOTO'
  | 'CERTIFICATE'
  | 'OTHER';

export type FoodSafetyDecision =
  | 'FORWARD'
  | 'REQUEST_INFO'
  | 'REJECT'
  | 'RECORD_APPROVED'
  | 'RECORD_REJECTED';

export type FoodSafetyApplication = {
  applicationId: number;
  storefrontId: number;
  storefrontName: string;
  vendorName: string;
  status: FoodSafetyStatus;
  vendorNote: string | null;
  reviewReason: string | null;
  reviewedAt: string | null;
  forwardedAt: string | null;
  departmentName: string | null;
  certificateNumber: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  isExpired: boolean;
  resultReason: string | null;
  resultRecordedAt: string | null;
  submittedAt: string;
  dishes: { menuItemId: number; name: string; categoryName: string; imageUrl: string | null }[];
  evidence: { evidenceType: FoodSafetyEvidenceType; fileUrl: string; uploadedAt: string }[];
  /** What the viewer may do next: vendor RESUBMIT/WITHDRAW, or the ward decisions. */
  actions: string[];
};

export type FoodSafetySubmitInput = {
  storefrontId: number;
  menuItemIds: number[];
  note: string | null;
  evidence: { evidenceType: FoodSafetyEvidenceType; fileUrl: string }[];
};

export type FoodSafetyDecisionInput = {
  decision: FoodSafetyDecision;
  reason: string;
  expectedStatus: FoodSafetyStatus;
  departmentName?: string | null;
  certificateNumber?: string | null;
  issuedOn?: string | null;
  expiresOn?: string | null;
};

/** Required documents first, in the order the decree lists them. */
export const FOOD_SAFETY_EVIDENCE_LABELS: Record<FoodSafetyEvidenceType, string> = {
  APPLICATION_FORM: 'Đơn đề nghị cấp giấy ATTP',
  BUSINESS_REGISTRATION: 'Bản sao giấy đăng ký hộ kinh doanh',
  PREMISES_DESCRIPTION: 'Thuyết minh cơ sở vật chất',
  HEALTH_CHECK: 'Giấy xác nhận đủ sức khỏe',
  TRAINING: 'Xác nhận tập huấn kiến thức ATTP',
  PREMISES_PHOTO: 'Ảnh khu chế biến',
  CERTIFICATE: 'Giấy chứng nhận ATTP đã có',
  OTHER: 'Giấy tờ khác',
};

/** What each required document must contain, shown under its name. */
export const FOOD_SAFETY_EVIDENCE_HINTS: Partial<Record<FoodSafetyEvidenceType, string>> = {
  APPLICATION_FORM: 'Theo Mẫu số 01, Phụ lục I NĐ 155/2018/NĐ-CP',
  BUSINESS_REGISTRATION: 'Có ngành nghề kinh doanh thực phẩm',
  PREMISES_DESCRIPTION: 'Trang thiết bị, dụng cụ; kèm sơ đồ mặt bằng, quy trình chế biến/bảo quản',
  HEALTH_CHECK: 'Của chủ cơ sở và từng người trực tiếp chế biến, bán hàng',
  TRAINING: 'Chủ cơ sở tự xác nhận hoặc danh sách người đã tập huấn',
};

export const foodSafetyApi = {
  mine: () => apiGet<FoodSafetyApplication[]>('/vendor/food-safety'),
  get: (id: number) => apiGet<FoodSafetyApplication>(`/vendor/food-safety/${id}`),
  submit: (input: FoodSafetySubmitInput) => apiPost<FoodSafetyApplication>('/vendor/food-safety', input),
  resubmit: (id: number, input: FoodSafetySubmitInput) =>
    apiPut<FoodSafetyApplication>(`/vendor/food-safety/${id}`, input),
  withdraw: (id: number) => apiPost<FoodSafetyApplication>(`/vendor/food-safety/${id}/withdraw`),
  /**
   * Path of the đơn đề nghị (Mẫu số 01, Phụ lục I NĐ 155/2018/NĐ-CP) prefilled for the stall and the
   * picked dishes (all dishes needing a certificate when none are picked); opened with the token.
   */
  applicationFormPath: (storefrontId: number, menuItemIds: number[], format: 'pdf' | 'docx') =>
    `/vendor/food-safety/application-form?storefrontId=${storefrontId}&format=${format}` +
    menuItemIds.map((id) => `&menuItemIds=${id}`).join(''),

  wardList: (status?: FoodSafetyStatus) =>
    apiGet<FoodSafetyApplication[]>(`/ward/food-safety${status ? `?status=${status}` : ''}`),
  wardGet: (id: number) => apiGet<FoodSafetyApplication>(`/ward/food-safety/${id}`),
  decide: (id: number, input: FoodSafetyDecisionInput) =>
    apiPost<FoodSafetyApplication>(`/ward/food-safety/${id}/decision`, input),
};
