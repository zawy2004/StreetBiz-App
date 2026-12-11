import { STATUS_LABELS } from '@/core/constants/status-labels';
import { registrationTrack, TRACK_STEPS } from '@/features/business-registrations/registration-track';
import { dueStateOf } from '@/features/ward-administration/inbox-order';
import {
  itemReady,
  OPEN_REGISTRATION,
  reviewLine,
  statusLabel,
  statusLabels,
  stepTabsFor,
  SUPPLEMENT_ITEMS,
  waitingWords,
} from '@/features/ward-administration/ward-api';

describe('Bước 5 – the vendor sees six stops (same as the web)', () => {
  const CREATED = '2026-12-01T02:00:00Z';
  const REVIEWED = '2026-12-05T02:00:00Z';

  it('draws Đã nộp → Đã tiếp nhận → Đang thẩm định → Chờ phê duyệt → Đang cấp mã số → Đã cấp', () => {
    expect(TRACK_STEPS.map((s) => s.label)).toEqual([
      'Đã nộp',
      'Đã tiếp nhận',
      'Đang thẩm định',
      'Chờ phê duyệt',
      'Đang cấp mã số',
      'Đã cấp',
    ]);
  });

  it.each([
    ['SUBMITTED', 1, 'Chờ tiếp nhận'],
    ['RECEIVED', 2, 'Chờ phân công'],
    ['UNDER_REVIEW', 2, 'Chuyên viên đang xem'],
    ['PENDING_APPROVAL', 3, 'Lãnh đạo đang xét'],
    ['AWAITING_TAX_CODE', 4, 'Đang cấp mã số hộ'],
  ])('puts %s at stop %i with "%s"', (status, index, note) => {
    const model = registrationTrack(status, CREATED, null);
    expect(model.currentIndex).toBe(index);
    expect(model.steps[index]?.note).toBe(note);
    expect(model.steps.slice(0, index).every((s) => s.state === 'done')).toBe(true);
    expect(model.progress).toBeCloseTo(index / 5);
  });

  it('ends on Đã cấp, Kết quả for a refusal, and pauses the last stop when suspended', () => {
    expect(registrationTrack('APPROVED', CREATED, REVIEWED).steps[5]?.state).toBe('approved');
    const rejected = registrationTrack('REJECTED', CREATED, REVIEWED);
    expect(rejected.steps[5]).toMatchObject({ label: 'Kết quả', state: 'rejected' });
    const suspended = registrationTrack('SUSPENDED', CREATED, REVIEWED);
    expect(suspended.steps[5]).toMatchObject({ state: 'paused', note: 'Tạm ngừng' });
  });

  it('sends a returned file back to the first stop', () => {
    const model = registrationTrack('MORE_INFORMATION_REQUIRED', CREATED, REVIEWED);
    expect(model.steps[0]?.state).toBe('returned');
    expect(model.steps[1]?.state).toBe('paused');
  });
});

describe('Bước 5 – ward words and helpers', () => {
  it('labels the new statuses on both sides and keeps them open at the ward', () => {
    expect(STATUS_LABELS.PENDING_APPROVAL?.label).toBe('Chờ phê duyệt');
    expect(STATUS_LABELS.AWAITING_TAX_CODE?.label).toBe('Đang cấp mã số');
    expect(statusLabels.UNDER_REVIEW).toBe('Đang thẩm định');
    expect(statusLabels.SUSPENDED).toBe('Tạm ngừng kinh doanh');
    expect(OPEN_REGISTRATION).toEqual(expect.arrayContaining(['PENDING_APPROVAL', 'AWAITING_TAX_CODE']));
  });

  it('keeps "Đang xét duyệt" for the other cases and the queue word for conflicts', () => {
    expect(statusLabel('proposals', 'UNDER_REVIEW')).toBe('Đang xét duyệt');
    expect(statusLabel('conflicts', 'UNDER_REVIEW')).toBe('Đang xếp hàng');
  });

  it('shows each step tab only to an officer holding its function', () => {
    expect(stepTabsFor(undefined)).toEqual([]);
    expect(stepTabsFor(['SPECIALIST']).map((t) => t.label)).toEqual(['Đang thẩm định']);
    expect(stepTabsFor(['RECEPTION', 'APPROVER']).map((t) => t.status)).toEqual([
      'SUBMITTED',
      'RECEIVED',
      'PENDING_APPROVAL',
    ]);
  });

  it('writes a timeline line in the server words', () => {
    expect(reviewLine({ stepLabel: 'Phân công', outcomeLabel: 'Đã phân công' })).toBe('Phân công: Đã phân công');
  });

  it('says what the file waits for', () => {
    expect(waitingWords('UNDER_REVIEW', 'Lê Văn C')).toBe('Chuyên viên Lê Văn C đang thẩm định.');
    expect(waitingWords('PENDING_APPROVAL', null)).toBe('Hồ sơ đang chờ lãnh đạo phê duyệt.');
    expect(waitingWords('APPROVED', null)).toBeNull();
  });

  it('accepts only known items, and OTHER only with its own words (as the server does)', () => {
    expect(SUPPLEMENT_ITEMS.map((i) => i.code)).toContain('HKD-10');
    expect(itemReady({ code: 'HKD-04' })).toBe(true);
    expect(itemReady({ code: 'HKD-99' })).toBe(false);
    expect(itemReady({ code: 'OTHER', label: '  ' })).toBe(false);
    expect(itemReady({ code: 'OTHER', label: 'Ảnh mặt tiền' })).toBe(true);
  });

  it('works out the due state from what the server sends', () => {
    expect(dueStateOf({ dueState: 'DUE_SOON' })).toBe('DUE_SOON');
    expect(dueStateOf({ isOverdue: true, workingDaysLeft: 2 })).toBe('OVERDUE');
    expect(dueStateOf({ workingDaysLeft: 1 })).toBe('DUE_SOON');
    expect(dueStateOf({ workingDaysLeft: 3 })).toBe('ON_TRACK');
    expect(dueStateOf({ workingDaysLeft: null })).toBeNull();
  });
});
