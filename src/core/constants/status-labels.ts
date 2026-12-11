import type { StatusTone } from '@/theme/colors';

/**
 * Maps backend status codes (see StreetBiz-BE docs/database-reverse-engineering.md
 * — registration_status, application_status, slot_status, permit_status,
 * contract_status, renewal_status, change_status, transfer_status,
 * penalty_status, item_status, order_status, report_status, transaction_status)
 * to a short Vietnamese label and one of the 3 status tones.
 */
export const STATUS_LABELS: Record<string, { label: string; tone: StatusTone }> = {
  DRAFT: { label: 'Nháp', tone: 'neutral' },
  // PENDING is a live backend status, not a leftover: rental applications, slot
  // proposals, renewals, transfers and orders all use it.
  PENDING: { label: 'Chờ duyệt', tone: 'pending' },
  SUBMITTED: { label: 'Đã nộp', tone: 'pending' },
  // Bước 4: an officer received the household-registration file (receipt number issued).
  RECEIVED: { label: 'Đã tiếp nhận', tone: 'pending' },
  UNDER_REVIEW: { label: 'Đang xét', tone: 'pending' },
  // Bước 5–6: the leader decides, then the (simulated) tax office issues the household code.
  PENDING_APPROVAL: { label: 'Chờ phê duyệt', tone: 'pending' },
  AWAITING_TAX_CODE: { label: 'Đang cấp mã số', tone: 'pending' },
  MORE_INFORMATION_REQUIRED: { label: 'Cần bổ sung', tone: 'pending' },
  APPROVED: { label: 'Đã duyệt', tone: 'ok' },
  ACTIVE: { label: 'Đang hoạt động', tone: 'ok' },
  VALID: { label: 'Hợp lệ', tone: 'ok' },
  NOT_YET_VALID: { label: 'Chưa có hiệu lực', tone: 'pending' },
  NOT_FOUND: { label: 'Không tìm thấy', tone: 'danger' },
  AVAILABLE: { label: 'Còn trống', tone: 'ok' },
  PENDING_APPLICATION: { label: 'Đang có đơn', tone: 'pending' },
  OPEN: { label: 'Đang mở', tone: 'ok' },
  PAID: { label: 'Đã thanh toán', tone: 'ok' },
  UNPAID: { label: 'Chưa thanh toán', tone: 'danger' },
  WAIVED: { label: 'Đã miễn', tone: 'neutral' },
  // A decision whose sanction is a warning (Điều 22 Luật XLVPHC): nothing to pay.
  WARNED: { label: 'Đã cảnh cáo', tone: 'neutral' },
  // Exhibits held at a violation (tang vật), until the decision settles them.
  HELD: { label: 'Đang tạm giữ', tone: 'pending' },
  CONFISCATED: { label: 'Đã tịch thu', tone: 'danger' },
  RETURNED: { label: 'Đã trả lại', tone: 'ok' },
  RESOLVED: { label: 'Đã xử lý', tone: 'ok' },
  ACCEPTED: { label: 'Đã chấp nhận', tone: 'ok' },
  ACCEPTED_BY_RECEIVER: { label: 'Bên nhận đã đồng ý', tone: 'pending' },
  PENDING_PAYMENT: { label: 'Chờ thanh toán', tone: 'pending' },
  PLACED: { label: 'Chờ người bán', tone: 'pending' },
  COMPLETED: { label: 'Hoàn tất', tone: 'ok' },
  READY_FOR_PICKUP: { label: 'Sẵn sàng lấy', tone: 'ok' },
  PICKED_UP: { label: 'Đã lấy món', tone: 'ok' },
  RENTED: { label: 'Đã thuê', tone: 'neutral' },
  REJECTED: { label: 'Từ chối', tone: 'danger' },
  EXPIRED: { label: 'Hết hạn', tone: 'danger' },
  OVERDUE: { label: 'Quá hạn', tone: 'danger' },
  SUSPENDED: { label: 'Tạm ngưng', tone: 'danger' },
  REVOKED: { label: 'Đã thu hồi', tone: 'danger' },
  CANCELLED: { label: 'Đã huỷ', tone: 'danger' },
  WITHDRAWN: { label: 'Đã rút', tone: 'neutral' },
  TERMINATED: { label: 'Đã chấm dứt', tone: 'neutral' },
  FAILED: { label: 'Thất bại', tone: 'danger' },
  SUCCESS: { label: 'Thanh toán thành công', tone: 'ok' },
  // A payment received for something already paid: the ward pays it back.
  REFUND_REQUIRED: { label: 'Chờ hoàn tiền', tone: 'pending' },
  REFUNDED: { label: 'Đã hoàn tiền', tone: 'ok' },
  CLOSED: { label: 'Đã đóng', tone: 'neutral' },
  PAUSED: { label: 'Tạm dừng', tone: 'pending' },
  SOLD_OUT: { label: 'Hết món', tone: 'danger' },
  PREPARING: { label: 'Đang chuẩn bị', tone: 'pending' },
  HIDDEN: { label: 'Đã ẩn', tone: 'neutral' },
  DISMISSED: { label: 'Đã bỏ qua', tone: 'neutral' },
  VISIBLE: { label: 'Đang hiển thị', tone: 'ok' },
  MISSING: { label: 'Không còn tồn tại', tone: 'danger' },
  ARCHIVED: { label: 'Đã lưu trữ', tone: 'neutral' },
  // ATTP file sent on by the ward to the food-safety department.
  FORWARDED: { label: 'Đã chuyển cục', tone: 'pending' },
  // A recorded violation still waiting for the sanction decision (WARD-12/13).
  PENDING_SANCTION: { label: 'Chờ xử phạt', tone: 'pending' },
  SANCTIONED: { label: 'Đã ra quyết định', tone: 'ok' },
  INACTIVE: { label: 'Ngừng hoạt động', tone: 'neutral' },
  LOCKED: { label: 'Đã khoá', tone: 'danger' },
};

export function statusLabel(code: string) {
  return STATUS_LABELS[code] ?? { label: code, tone: 'neutral' as const };
}
