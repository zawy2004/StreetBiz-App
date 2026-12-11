import type { ApiChangeRequest, ChangeKind, FileChangeBody, RegistrationStatus } from '@/core/api';
import { OPEN_CHANGE_STATUSES, WITH_WARD_STATUSES } from '@/core/api';

/**
 * Bước 9: what a household can file after its certificate, and "Dừng thủ tục" (Mẫu số 6) for
 * anything the ward has not decided. Same rules and words as the web client's ChangeProceduresCard.
 */
export type ProcedureKind = Exclude<ChangeKind, 'WITHDRAW_PROCEDURE'> | 'STOP_FILE' | 'STOP_REQUEST';

export const PROCEDURE_TITLES: Record<ProcedureKind, string> = {
  CHANGE: 'Thay đổi thông tin (Mẫu số 2)',
  SUSPEND: 'Tạm ngừng kinh doanh (Mẫu số 3)',
  RESUME: 'Tiếp tục kinh doanh trước thời hạn (Mẫu số 3)',
  TERMINATE: 'Chấm dứt hoạt động (Mẫu số 4)',
  REISSUE: 'Cấp lại Giấy chứng nhận (Mẫu số 5)',
  STOP_FILE: 'Dừng thủ tục (Mẫu số 6)',
  STOP_REQUEST: 'Dừng thủ tục (Mẫu số 6)',
};

export const PROCEDURE_NOTES: Partial<Record<ProcedureKind, string>> = {
  TERMINATE:
    'Quầy sẽ bị ẩn khỏi bản đồ và không nhận đơn mới. Không thực hiện được khi còn hợp đồng thuê ô hoặc nợ phí thuê ô (HKD-14).',
  SUSPEND:
    'Trong thời gian tạm ngừng, quầy bị ẩn khỏi bản đồ và không nhận đơn mới; hết hạn sẽ tự động hoạt động lại.',
  CHANGE:
    'Chỉ điền nội dung muốn thay đổi. Đổi chủ hộ hoặc thành viên cần biên bản họp/văn bản ủy quyền mới.',
  STOP_FILE: 'Chỉ dừng được thủ tục chưa có kết quả giải quyết.',
  STOP_REQUEST: 'Chỉ dừng được thủ tục chưa có kết quả giải quyết.',
};

/** The menu buttons, in order, for a registration in `status`. */
export function proceduresFor(status: RegistrationStatus): { kind: ProcedureKind; label: string; danger?: boolean }[] {
  if (status === 'APPROVED' || status === 'SUSPENDED') {
    return [
      ...(status === 'APPROVED'
        ? [
            { kind: 'CHANGE' as const, label: 'Thay đổi thông tin' },
            { kind: 'SUSPEND' as const, label: 'Tạm ngừng' },
          ]
        : [{ kind: 'RESUME' as const, label: 'Tiếp tục kinh doanh' }]),
      { kind: 'REISSUE', label: 'Cấp lại Giấy chứng nhận' },
      { kind: 'TERMINATE', label: 'Chấm dứt', danger: true },
    ];
  }
  if (WITH_WARD_STATUSES.includes(status) || status === 'MORE_INFORMATION_REQUIRED') {
    return [{ kind: 'STOP_FILE', label: 'Dừng thủ tục' }];
  }
  return [];
}

/** A request that can still be stopped with Mẫu số 6. */
export const canStop = (r: Pick<ApiChangeRequest, 'status' | 'kind'>) =>
  OPEN_CHANGE_STATUSES.includes(r.status) && r.kind !== 'WITHDRAW_PROCEDURE';

export type ProcedureForm = {
  reason: string;
  fromDate: string;
  toDate: string;
  name: string;
  address: string;
  businessLine: string;
  capital: string;
  targetId?: number;
};

const opt = (v: string) => (v.trim() ? v.trim() : undefined);

/** The body POSTed to /change-requests; `today` is yyyy-mm-dd. */
export function buildProcedureBody(kind: ProcedureKind, f: ProcedureForm, today: string): FileChangeBody {
  const reason = opt(f.reason);
  switch (kind) {
    case 'STOP_FILE':
      return { kind: 'WITHDRAW_PROCEDURE', reason };
    case 'STOP_REQUEST':
      return { kind: 'WITHDRAW_PROCEDURE', targetChangeRequestId: f.targetId, reason };
    case 'CHANGE': {
      const digits = f.capital.replace(/\D/g, '');
      return {
        kind: 'CHANGE',
        reason,
        change: {
          name: opt(f.name),
          address: opt(f.address),
          businessLine: opt(f.businessLine),
          capitalAmount: digits ? Number(digits) : undefined,
        },
      };
    }
    case 'SUSPEND':
      return { kind: 'SUSPEND', fromDate: f.fromDate, toDate: f.toDate, reason };
    case 'RESUME':
      return { kind: 'RESUME', fromDate: today, reason };
    default:
      return { kind, reason };
  }
}

/** Errors the form shows before sending; the server checks again and returns all of its own. */
export function procedureErrors(kind: ProcedureKind, f: ProcedureForm): Partial<Record<keyof ProcedureForm, string>> {
  const errors: Partial<Record<keyof ProcedureForm, string>> = {};
  if (kind === 'CHANGE' && ![f.name, f.address, f.businessLine, f.capital].some((v) => v.trim())) {
    errors.name = 'Điền ít nhất một nội dung muốn thay đổi.';
  }
  if (kind === 'SUSPEND') {
    if (!f.fromDate) errors.fromDate = 'Chọn ngày bắt đầu tạm ngừng.';
    if (!f.toDate) errors.toDate = 'Chọn ngày kết thúc tạm ngừng.';
    else if (f.fromDate && f.toDate < f.fromDate) errors.toDate = 'Ngày kết thúc phải sau ngày bắt đầu.';
  }
  return errors;
}

export const isProcedureKind = (k: string | undefined): k is ProcedureKind =>
  k != null && Object.prototype.hasOwnProperty.call(PROCEDURE_TITLES, k);
