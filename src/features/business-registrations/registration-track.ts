import type { RegistrationStatus } from '@/core/api';
import type { StatusTone } from '@/theme';

/**
 * Where a registration stands, drawn as a parcel-tracking line of six stops (Bước 5).
 * Presentation only: it reads the status the backend already returned and changes nothing.
 */
export type TrackStepState =
  | 'done'
  | 'current'
  | 'todo'
  /** The ward sent it back (MORE_INFORMATION_REQUIRED): the arrow returns to stop 1. */
  | 'returned'
  | 'paused'
  | 'approved'
  | 'rejected'
  | 'withdrawn';

export type TrackStep = {
  key: TrackStepKey;
  label: string;
  /** Short line under the stop, e.g. a date or "Bạn cần bổ sung". */
  note?: string;
  state: TrackStepState;
};

/**
 * Bước 5: the six stops a vendor sees, in the order the ward works the file:
 * Đã nộp → Đã tiếp nhận → Đang thẩm định → Chờ phê duyệt → Đang cấp mã số → Đã cấp.
 */
export type TrackStepKey = 'submitted' | 'received' | 'review' | 'approval' | 'issuing' | 'result';

export const TRACK_STEPS: { key: TrackStepKey; label: string }[] = [
  { key: 'submitted', label: 'Đã nộp' },
  { key: 'received', label: 'Đã tiếp nhận' },
  { key: 'review', label: 'Đang thẩm định' },
  { key: 'approval', label: 'Chờ phê duyệt' },
  { key: 'issuing', label: 'Đang cấp mã số' },
  { key: 'result', label: 'Đã cấp' },
];

const LAST = TRACK_STEPS.length - 1;

export type RegistrationTrackModel = {
  steps: TrackStep[];
  /** Index of the stop the file is at now (the one with aria-current="step"). */
  currentIndex: number;
  /** Colour family of the stop the file is at. */
  tone: StatusTone;
  /** How far the painted line runs, 0..1, left to right. */
  progress: number;
};

const dayMonth = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) : undefined;

/** Where each status sits while the ward works on it, and the word under that stop. */
const IN_PROGRESS: Record<string, { index: number; note: string }> = {
  SUBMITTED: { index: 1, note: 'Chờ tiếp nhận' },
  RECEIVED: { index: 2, note: 'Chờ phân công' },
  UNDER_REVIEW: { index: 2, note: 'Chuyên viên đang xem' },
  PENDING_APPROVAL: { index: 3, note: 'Lãnh đạo đang xét' },
  AWAITING_TAX_CODE: { index: 4, note: 'Đang cấp mã số hộ' },
};

/** Pure mapping from a registration status (+ its dates) to the six stops. */
export function registrationTrack(
  status: RegistrationStatus | string,
  createdAt: string | null | undefined,
  reviewedAt: string | null | undefined,
): RegistrationTrackModel {
  const submittedOn = dayMonth(createdAt);
  const reviewedOn = dayMonth(reviewedAt);
  const build = (
    stateAt: (i: number) => TrackStepState,
    notes: Partial<Record<number, string>>,
    labels: Partial<Record<number, string>> = {},
  ): TrackStep[] =>
    TRACK_STEPS.map((s, i) => ({
      key: s.key,
      label: labels[i] ?? s.label,
      note: notes[i],
      state: stateAt(i),
    }));

  const working = IN_PROGRESS[status];
  if (working) {
    return {
      steps: build(
        (i) => (i < working.index ? 'done' : i === working.index ? 'current' : 'todo'),
        { 0: submittedOn, [working.index]: working.note },
      ),
      currentIndex: working.index,
      tone: 'pending',
      progress: working.index / LAST,
    };
  }

  switch (status) {
    case 'DRAFT':
      return {
        steps: build((i) => (i === 0 ? 'current' : 'todo'), { 0: 'Nháp' }),
        currentIndex: 0,
        tone: 'neutral',
        progress: 0,
      };
    case 'MORE_INFORMATION_REQUIRED':
      return {
        steps: build((i) => (i === 0 ? 'returned' : i === 1 ? 'paused' : 'todo'), {
          0: 'Bạn cần bổ sung',
          1: 'Tạm dừng',
        }),
        currentIndex: 0,
        tone: 'pending',
        progress: 1 / LAST,
      };
    case 'APPROVED':
      return {
        steps: build((i) => (i === LAST ? 'approved' : 'done'), {
          0: submittedOn,
          [LAST]: reviewedOn ? `Đã cấp ${reviewedOn}` : 'Đã cấp',
        }),
        currentIndex: LAST,
        tone: 'ok',
        progress: 1,
      };
    case 'SUSPENDED':
      // Bước 9: certified, then paused by a Mẫu số 3 notice; the last stop says so.
      return {
        steps: build((i) => (i === LAST ? 'paused' : 'done'), { 0: submittedOn, [LAST]: 'Tạm ngừng' }),
        currentIndex: LAST,
        tone: 'pending',
        progress: 1,
      };
    case 'REJECTED':
      return {
        steps: build(
          (i) => (i === LAST ? 'rejected' : 'done'),
          { 0: submittedOn, [LAST]: reviewedOn ? `Từ chối ${reviewedOn}` : 'Từ chối' },
          { [LAST]: 'Kết quả' },
        ),
        currentIndex: LAST,
        tone: 'danger',
        progress: 1,
      };
    case 'TERMINATED':
    case 'WITHDRAWN':
      return {
        steps: build(() => 'withdrawn', { 0: status === 'TERMINATED' ? 'Đã chấm dứt' : 'Đã rút' }),
        currentIndex: 0,
        tone: 'neutral',
        progress: 0,
      };
    default:
      return {
        steps: build((i) => (i === 0 ? 'current' : 'todo'), {}),
        currentIndex: 0,
        tone: 'neutral',
        progress: 0,
      };
  }
}
