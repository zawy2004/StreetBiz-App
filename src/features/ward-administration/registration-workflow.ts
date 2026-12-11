/**
 * Bước 5: the four-step review of a household-registration file (tiếp nhận, phân công, thẩm định,
 * phê duyệt), on the server's /ward/cases/registrations endpoints. Same types, labels and items as
 * the web client (ward-api.ts there), so both show the same words.
 */

/** WardStaffFunctions.function_code. One officer may hold several. */
export type WardFunction = 'RECEPTION' | 'SPECIALIST' | 'APPROVER';
export const WARD_FUNCTION_LABELS: Record<WardFunction, string> = {
  RECEPTION: 'Tiếp nhận',
  SPECIALIST: 'Chuyên viên thẩm định',
  APPROVER: 'Lãnh đạo phê duyệt',
};

export type WardStaffMember = { userId: number; name: string; openFiles: number };

/** GET /ward/cases/registrations/my-functions: the caller's functions and the ward's specialists. */
export type WardStaffFunctions = {
  userId: number;
  functions: WardFunction[];
  /** Two or more officers review or decide: the one who wrote the opinion cannot decide. */
  separatedDuties: boolean;
  specialists: WardStaffMember[];
};

export type ReviewVerdict = 'APPROVE' | 'REJECT' | 'MORE_INFO';

/** One item the ward asks the vendor to add or correct: a code from SUPPLEMENT_ITEMS, OTHER with its words. */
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

/** What the server lets the signed-in officer do on this file now (same on web and app). */
export type RegistrationWorkflowAction =
  | 'receive'
  | 'assign'
  | 'claim'
  | 'opinion'
  | 'decide'
  | 'return'
  | 'confirm-identity'
  | 'authorization-check';

/** GET /ward/cases/registrations/{id}/timeline, and what every step returns. */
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

/** The fallback a decision sends when the leader approves without typing a reason (as on the web). */
export const DEFAULT_APPROVAL_REASON = 'Hồ sơ hợp lệ, đủ điều kiện cấp Giấy chứng nhận đăng ký hộ kinh doanh';

/** One timeline line, in the server's words: "Phân công: Đã phân công". */
export function reviewLine(t: Pick<RegistrationTimelineEntry, 'stepLabel' | 'outcomeLabel'>): string {
  return `${t.stepLabel}: ${t.outcomeLabel}`;
}

/** The registration inbox split by step; each pile shows only to an officer with that function. */
export type StepTabKey = 'STEP_RECEIVE' | 'STEP_ASSIGN' | 'STEP_REVIEW' | 'STEP_DECIDE';
export const STEP_TABS: { key: StepTabKey; label: string; status: string; needs: WardFunction }[] = [
  { key: 'STEP_RECEIVE', label: 'Chờ tiếp nhận', status: 'SUBMITTED', needs: 'RECEPTION' },
  { key: 'STEP_ASSIGN', label: 'Cần phân công', status: 'RECEIVED', needs: 'APPROVER' },
  { key: 'STEP_REVIEW', label: 'Đang thẩm định', status: 'UNDER_REVIEW', needs: 'SPECIALIST' },
  { key: 'STEP_DECIDE', label: 'Chờ quyết định', status: 'PENDING_APPROVAL', needs: 'APPROVER' },
];
export function stepTabsFor(functions: readonly WardFunction[] | null | undefined) {
  if (!functions) return [];
  return STEP_TABS.filter((t) => functions.includes(t.needs));
}

/** What the file waits for when this officer has nothing to do on it. */
export function waitingWords(status: string, assignedToName: string | null | undefined): string | null {
  switch (status) {
    case 'SUBMITTED':
      return 'Hồ sơ đang chờ cán bộ tiếp nhận.';
    case 'RECEIVED':
      return 'Hồ sơ đã tiếp nhận, đang chờ lãnh đạo phân công chuyên viên.';
    case 'UNDER_REVIEW':
      return assignedToName ? `Chuyên viên ${assignedToName} đang thẩm định.` : 'Hồ sơ đang được thẩm định.';
    case 'PENDING_APPROVAL':
      return 'Hồ sơ đang chờ lãnh đạo phê duyệt.';
    case 'AWAITING_TAX_CODE':
      return 'Hồ sơ đã được phê duyệt, đang cấp mã số hộ kinh doanh.';
    default:
      return null;
  }
}

/** Checks an item the way the server does: a known code, and OTHER only with its own words. */
export function itemReady(item: SupplementItemInput): boolean {
  if (!SUPPLEMENT_ITEMS.some((i) => i.code === item.code)) return false;
  return item.code !== 'OTHER' || (item.label ?? '').trim().length > 0;
}
