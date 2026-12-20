import type { StatusTone } from '@/theme';
import { formatVietnamDate, formatVietnamDateTime } from '@/utils/format';
import type { ComplaintDecision, ComplaintStatus, RefundStatus, RequestedOutcome, RevocationKind, RevocationStatus } from './sanction-api';

type Label = { label: string; tone: StatusTone };

export const COMPLAINT_STATUS: Record<ComplaintStatus, Label> = {
  SUBMITTED: { label: 'Chờ thụ lý', tone: 'pending' },
  ACCEPTED: { label: 'Đang giải quyết', tone: 'pending' },
  NOT_ACCEPTED: { label: 'Không thụ lý', tone: 'neutral' },
  WITHDRAWN: { label: 'Đã rút đơn', tone: 'neutral' },
  RESOLVED: { label: 'Đã có quyết định', tone: 'ok' },
};

/** Short chip words; the server's own statusLabel is the long form. */
export const REFUND_STATUS: Record<RefundStatus, Label> = {
  AWAITING_ACCOUNT: { label: 'Chờ tài khoản', tone: 'pending' },
  AWAITING_ORDER: { label: 'Chờ lệnh hoàn trả', tone: 'pending' },
  ORDER_SENT: { label: 'Đã gửi Kho bạc', tone: 'pending' },
  REFUNDED: { label: 'Kho bạc đã hoàn', tone: 'ok' },
  CONFIRMED: { label: 'Đã nhận tiền', tone: 'ok' },
  DISPUTED: { label: 'Báo chưa nhận', tone: 'danger' },
};

export const REVOCATION_STATUS: Record<RevocationStatus, Label> = {
  NOTICED: { label: 'Dự kiến thu hồi', tone: 'pending' },
  DECIDED: { label: 'Đã quyết định thu hồi', tone: 'danger' },
  WITHDRAWN: { label: 'Đã rút thông báo', tone: 'neutral' },
  ANNULLED: { label: 'Quyết định đã bị huỷ', tone: 'ok' },
};

export const REVOCATION_KIND_LABEL: Record<RevocationKind, string> = {
  VIOLATION: 'Do vi phạm điều kiện sử dụng ô',
  PUBLIC_INTEREST: 'Vì lợi ích công cộng (chỉnh trang, thi công, sự kiện...)',
  FORCE_MAJEURE: 'Do sự kiện bất khả kháng',
};

export const REQUESTED_OUTCOME_LABEL: Record<RequestedOutcome, string> = {
  ANNUL: 'Huỷ quyết định',
  AMEND: 'Sửa (giảm) quyết định',
};

export const DECISION_LABEL: Record<ComplaintDecision, string> = {
  UPHELD: 'Giữ nguyên quyết định',
  AMENDED: 'Sửa quyết định',
  ANNULLED: 'Huỷ quyết định',
};

export const isOpenComplaint = (status: ComplaintStatus) => status === 'SUBMITTED' || status === 'ACCEPTED';

/** "25/10/2026" from a calendar day ("2026-10-25"), never shifted by a time zone. */
export const day = (isoDate: string | null | undefined) => (isoDate ? formatVietnamDate(isoDate.slice(0, 10)) : '');

/** "09/10/2026 08:12" in Vietnam time from a server instant, read as UTC with or without its "Z". */
export function at(iso: string | null | undefined): string {
  if (!iso) return '';
  return formatVietnamDateTime(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
}

/** A sentence on the deadline a complaint runs against now. */
export function deadlineLine(daysLeft: number | null, dueOn: string | null, overdue: boolean): string {
  if (!dueOn) return '';
  if (overdue) return `Quá hạn từ ${day(dueOn)}`;
  if (daysLeft == null) return `Hạn ${day(dueOn)}`;
  return daysLeft === 0 ? `Hạn hôm nay (${day(dueOn)})` : `Còn ${daysLeft} ngày (hạn ${day(dueOn)})`;
}

/** Account numbers are digits only, 6 to 30 of them (the server's rule). */
export const isAccountNumber = (value: string) => /^[0-9]{6,30}$/.test(value.trim());

export const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const complaintDocName = (id: number, kind: string) =>
  `${kind === 'application' ? 'don-khieu-nai' : kind === 'acceptance' ? 'thong-bao-thu-ly' : 'quyet-dinh-giai-quyet'}-${id}.docx`;

export const revocationDocName = (id: number, kind: string) =>
  `${kind === 'notice' ? 'thong-bao-du-kien-thu-hoi' : 'quyet-dinh-thu-hoi'}-${id}.docx`;
