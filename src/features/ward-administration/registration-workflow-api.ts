import { apiGet, apiPost } from '@/core/api';

// Bước 5 of the household registration (tiếp nhận -> phân công -> thẩm định -> quyết định):
// each step is a separate call by the officer holding that function. Mirrors the web's
// ward-api.ts and StreetBiz-BE WardComplianceController /ward/cases/registrations.

export type WardFunction = 'RECEPTION' | 'SPECIALIST' | 'APPROVER';

export const WARD_FUNCTION_LABELS: Record<WardFunction, string> = {
  RECEPTION: 'Tiếp nhận',
  SPECIALIST: 'Chuyên viên thẩm định',
  APPROVER: 'Lãnh đạo phê duyệt',
};

export type WardStaffMember = { userId: number; name: string; openFiles: number };

export type WardStaffFunctions = {
  userId: number;
  functions: WardFunction[];
  /** Two or more officers review or decide: the one who wrote the opinion cannot decide. */
  separatedDuties: boolean;
  specialists: WardStaffMember[];
};

export type SupplementItemInput = { code: string; label?: string | null; reason?: string | null };
export type SupplementItem = { code: string; label: string; reason: string | null };

export type RegistrationTimelineEntry = {
  id: number;
  step: string;
  stepLabel: string;
  outcome: string;
  outcomeLabel: string;
  officerId: number;
  officerName: string;
  opinion: string | null;
  items: SupplementItem[];
  singleOfficerDecision: boolean;
  createdAt: string;
};

export type SupplementRequest = {
  id: number;
  code: string;
  label: string;
  reason: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

export type RegistrationWorkflowAction =
  | 'receive'
  | 'assign'
  | 'claim'
  | 'opinion'
  | 'decide'
  | 'return'
  | 'confirm-identity'
  | 'authorization-check';

export type RegistrationWorkflow = {
  status: string;
  assignedTo: number | null;
  assignedToName: string | null;
  assignedAt: string | null;
  timeline: RegistrationTimelineEntry[];
  supplementRequests: SupplementRequest[];
  allowedActions: RegistrationWorkflowAction[];
};

/** The items a ward can ask the vendor to add or correct (SupplementItems on the server). */
export const SUPPLEMENT_ITEMS: { code: string; label: string }[] = [
  { code: 'HKD-01', label: 'Thông tin chủ hộ và ảnh CCCD' },
  { code: 'HKD-02', label: 'Giấy tờ pháp lý của cá nhân' },
  { code: 'HKD-04', label: 'Tên hộ kinh doanh' },
  { code: 'HKD-05', label: 'Địa chỉ trụ sở / giấy tờ chứng minh địa điểm' },
  { code: 'HKD-06', label: 'Ngành, nghề kinh doanh' },
  { code: 'HKD-08', label: 'Vốn kinh doanh, số lao động' },
  { code: 'HKD-09', label: 'Thành viên hộ gia đình' },
  { code: 'HKD-10', label: 'Văn bản ủy quyền / biên bản họp thành viên hộ' },
  { code: 'HKD-13', label: 'Các cam kết trong Mẫu số 1' },
  { code: 'HKD-16', label: 'Giấy chứng nhận đăng ký hộ kinh doanh đã có' },
  { code: 'OTHER', label: 'Nội dung khác' },
];

/** The inbox tab of each step, and which function works it. */
export const REGISTRATION_STAGES = [
  { key: 'reception', label: 'Chờ tiếp nhận', status: 'SUBMITTED', fn: 'RECEPTION' },
  { key: 'assign', label: 'Cần phân công', status: 'RECEIVED', fn: 'APPROVER' },
  { key: 'review', label: 'Đang thẩm định', status: 'UNDER_REVIEW', fn: 'SPECIALIST' },
  { key: 'decision', label: 'Chờ quyết định', status: 'PENDING_APPROVAL', fn: 'APPROVER' },
] as const satisfies readonly { key: string; label: string; status: string; fn: WardFunction }[];

export type RegistrationStage = (typeof REGISTRATION_STAGES)[number]['key'];

export type RegistrationVerdict = 'APPROVE' | 'REJECT' | 'MORE_INFO';

export const caseworkApi = {
  /** The caller's functions and the ward's specialists. */
  myFunctions: () => apiGet<WardStaffFunctions>('/ward/cases/registrations/my-functions'),
  timeline: (id: string) => apiGet<RegistrationWorkflow>(`/ward/cases/registrations/${id}/timeline`),
  receive: (
    id: string,
    body: { complete: boolean; items?: SupplementItemInput[]; reason?: string; expectedStatus: string },
  ) => apiPost<RegistrationWorkflow>(`/ward/cases/registrations/${id}/receive`, body),
  /** No assignee: the least-loaded specialist of the ward. */
  assign: (id: string, assigneeId: number | null, expectedStatus: string) =>
    apiPost<RegistrationWorkflow>(`/ward/cases/registrations/${id}/assign`, { assigneeId, expectedStatus }),
  opinion: (
    id: string,
    body: { opinion: RegistrationVerdict; reason: string; items?: SupplementItemInput[]; expectedStatus: string },
  ) => apiPost<RegistrationWorkflow>(`/ward/cases/registrations/${id}/opinion`, body),
  decide: (
    id: string,
    body: {
      decision: RegistrationVerdict;
      reason: string;
      items?: SupplementItemInput[];
      expectedStatus: string;
      confirmedHouseholdCode?: string | null;
    },
  ) => apiPost<RegistrationWorkflow>(`/ward/cases/registrations/${id}/decide`, body),
  /** HKD-10: the officer's checklist of the household's authorisation. */
  authorizationCheck: (id: string, body: { allMembersSigned: boolean; notarized: boolean; note?: string | null }) =>
    apiPost<RegistrationWorkflow>(`/ward/cases/registrations/${id}/authorization-check`, body),
  returnToSpecialist: (id: string, reason: string, expectedStatus: string) =>
    apiPost<RegistrationWorkflow>(`/ward/cases/registrations/${id}/return`, { reason, expectedStatus }),
};
