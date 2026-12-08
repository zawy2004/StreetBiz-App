import {
  PERMIT_SUSPENSION_MONTHS,
  type ExhibitHoldExtensionGround,
  type ExhibitHoldGround,
  type PenaltyScheduleItem,
  type ViolationExhibit,
  type ViolationExhibitInput,
} from './ward-api';

/** Pure helpers of the sanction form parts (Điều 21-26, 125 Luật XLVPHC); nothing here calls the API. */

/** A draft exhibit row while it is being written: quantity is still text. */
export type ExhibitDraft = {
  description: string;
  quantity: string;
  unit: string;
  /** Điều 125 khoản 9: its condition when held. */
  condition: string;
  /** Điều 125 khoản 1: why it is held ('' until chosen). */
  holdGround: ExhibitHoldGround | '';
  /** Điều 125 khoản 3: sealed in the violator's presence, or why not. */
  sealed: boolean;
  unsealedReason: string;
  /** Held after the record only: who signed its own hold record. */
  violatorSigned: boolean;
  witnessName: string;
};

export const EMPTY_EXHIBIT: ExhibitDraft = {
  description: '',
  quantity: '1',
  unit: 'cái',
  condition: '',
  holdGround: '',
  sealed: true,
  unsealedReason: '',
  violatorSigned: true,
  witnessName: '',
};

/** Điều 125 khoản 1: the grounds a thing may be held on. */
export const HOLD_GROUND_OPTIONS: { value: ExhibitHoldGround; label: string }[] = [
  { value: 'VERIFY', label: 'Để xác minh tình tiết làm căn cứ ra quyết định' },
  { value: 'PREVENT', label: 'Để ngăn chặn ngay vi phạm hành chính' },
  { value: 'ENFORCE', label: 'Để bảo đảm thi hành quyết định xử phạt' },
];

/** Điều 125 khoản 8: the grounds a hold may be extended on, and how far. */
export const HOLD_EXTENSION_OPTIONS: {
  value: ExhibitHoldExtensionGround;
  label: string;
  months: number;
}[] = [
  {
    value: 'EXPLANATION_OR_VERIFICATION',
    label: 'Vụ việc phải giải trình hoặc xác minh thêm (đến 01 tháng)',
    months: 1,
  },
  {
    value: 'COMPLEX',
    label: 'Vụ việc đặc biệt nghiêm trọng, phức tạp (đến 02 tháng)',
    months: 2,
  },
];

export function holdGroundLabel(ground: ExhibitHoldGround | undefined) {
  return HOLD_GROUND_OPTIONS.find((o) => o.value === ground)?.label ?? null;
}

/** The months typed, if a whole number inside [min, max] (default 1-24); null otherwise. */
export function parseSuspensionMonths(
  text: string,
  frame: { min: number; max: number } = PERMIT_SUSPENSION_MONTHS,
): number | null {
  const months = Number(text);
  return Number.isInteger(months) &&
    text.trim() !== '' &&
    months >= frame.min &&
    months <= frame.max
    ? months
    : null;
}

/**
 * The rate row's tước-giấy-phép frame (Điều 25), with its middle -- the default term, rounded
 * down in the violator's favour. Null when the decree provides no such sanction.
 */
export function suspensionFrame(
  schedule:
    | Pick<PenaltyScheduleItem, 'permitSuspensionMinMonths' | 'permitSuspensionMaxMonths'>
    | undefined,
): { min: number; max: number; middle: number } | null {
  const min = schedule?.permitSuspensionMinMonths;
  const max = schedule?.permitSuspensionMaxMonths;
  if (min == null || max == null) return null;
  return { min, max, middle: Math.floor((min + max) / 2) };
}

/**
 * A filled draft row as the API takes it, or a Vietnamese reason it cannot be sent yet. `later`:
 * held after the record, so it needs the violator's signature or a witness (Điều 125 khoản 9).
 */
export function exhibitFromDraft(
  draft: ExhibitDraft,
  later = false,
): ViolationExhibitInput | string {
  const description = draft.description.trim();
  const unit = draft.unit.trim();
  const condition = draft.condition.trim();
  const quantity = Number(draft.quantity.replace(',', '.'));
  if (!description) return 'Nhập tên tang vật.';
  if (!Number.isFinite(quantity) || quantity <= 0) return 'Số lượng tang vật phải lớn hơn 0.';
  if (!unit) return 'Nhập đơn vị tính của tang vật.';
  if (!condition) return 'Ghi tình trạng của tang vật khi tạm giữ.';
  if (!draft.holdGround) return 'Chọn căn cứ tạm giữ.';
  if (!draft.sealed && !draft.unsealedReason.trim()) return 'Ghi lý do không niêm phong tang vật.';
  if (later && !draft.violatorSigned && !draft.witnessName.trim())
    return 'Người vi phạm không ký thì phải có người chứng kiến ký biên bản tạm giữ.';
  return {
    description,
    quantity,
    unit,
    condition,
    holdGround: draft.holdGround,
    sealed: draft.sealed,
    ...(draft.sealed ? {} : { unsealedReason: draft.unsealedReason.trim() }),
    ...(later
      ? {
          violatorSigned: draft.violatorSigned,
          ...(draft.violatorSigned ? {} : { witnessName: draft.witnessName.trim() }),
        }
      : {}),
  };
}

/** "2 cái Bàn nhựa" -- the way the record lists an exhibit. */
export function exhibitLine(exhibit: Pick<ViolationExhibit, 'description' | 'quantity' | 'unit'>) {
  return `${exhibit.quantity.toLocaleString('vi-VN')} ${exhibit.unit} ${exhibit.description}`;
}

/** dd/MM/yyyy of a yyyy-MM-dd date, read as a calendar day (no time zone shift). */
export function calendarDay(isoDate: string) {
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** What a held exhibit still needs, as a warning, or null when its hold is in order. */
export function holdWarning(exhibit: ViolationExhibit): string | null {
  if (exhibit.status !== 'HELD') return null;
  if (exhibit.holdDecisionOverdue)
    return 'Quá 24 giờ chưa có quyết định tạm giữ: phải trả lại ngay (Điều 125 khoản 2).';
  if (exhibit.holdExpired)
    return 'Đã hết thời hạn tạm giữ: phải trả lại, trừ khi đã có quyết định kéo dài.';
  if (!exhibit.holdDecisionNumber && exhibit.holdDecisionOverdue === false)
    return 'Chờ quyết định tạm giữ của người có thẩm quyền trong 24 giờ kể từ khi tạm giữ.';
  return null;
}

/** The latest yyyy-MM-dd an extension on `months` may reach for a thing held at `heldAt`. */
export function extensionLimit(heldAt: string, months: number): string {
  const held = new Date(new Date(heldAt).toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  const limit = new Date(held.getFullYear(), held.getMonth() + months, held.getDate());
  // A month without that day (31 Jan + 1 month) ends on its last day, as the server counts.
  if (limit.getDate() !== held.getDate()) limit.setDate(0);
  const mm = String(limit.getMonth() + 1).padStart(2, '0');
  const dd = String(limit.getDate()).padStart(2, '0');
  return `${limit.getFullYear()}-${mm}-${dd}`;
}
