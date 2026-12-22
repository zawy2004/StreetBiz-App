import type { SidewalkSlot, SlotViewerRelation } from '@/core/api/side-api';

/**
 * How the signed-in vendor stands to a slot. The server says so (viewerRelation); a hold just taken
 * in this session counts too, before the slot list reloads.
 */
export function ownRelation(
  slot: Pick<SidewalkSlot, 'slotId' | 'viewerRelation'>,
  myHeldSlotIds: ReadonlySet<number> | undefined,
): SlotViewerRelation | null {
  return slot.viewerRelation ?? (myHeldSlotIds?.has(slot.slotId) ? 'HOLDING' : null);
}

/** The words on the slot's chip and in its detail for each way it is the vendor's own. */
export const OWN_LABELS: Record<
  SlotViewerRelation,
  { chip: string; spoken: string; note: string }
> = {
  RENTING: { chip: 'Ô của bạn', spoken: 'Bạn đang thuê', note: 'Bạn đang thuê ô này.' },
  APPLIED: {
    chip: 'Đơn của bạn',
    spoken: 'Bạn đã nộp đơn',
    note: 'Bạn đã nộp đơn thuê ô này, đang chờ phường duyệt.',
  },
  HOLDING: { chip: 'Bạn đang giữ', spoken: 'Bạn đang giữ', note: 'Bạn đang giữ chỗ ô này.' },
};
