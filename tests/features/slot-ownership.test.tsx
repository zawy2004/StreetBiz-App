import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import type { SidewalkSlot } from '@/core/api/side-api';
import { OwnSlotNotice, SlotRowCard } from '@/features/sidewalk-slots/components/SlotParts';
import { ownRelation } from '@/features/sidewalk-slots/slot-ownership';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const slot = (over: Partial<SidewalkSlot> = {}): SidewalkSlot => ({
  slotId: 1,
  slotCode: 'NVL-01',
  zoneId: 1,
  zoneName: 'Nguyễn Văn Linh',
  wardUnitId: 10,
  latitude: 16.06,
  longitude: 108.22,
  widthMeters: 2,
  lengthMeters: 3,
  slotStatus: 'AVAILABLE',
  source: 'WARD_DEFINED',
  pricePerDay: 30_000,
  availableFrom: '05:00:00',
  availableTo: '22:00:00',
  distanceMeters: null,
  imageUrls: [],
  hasPower: false,
  hasWater: false,
  hasTrashBin: false,
  businessCategory: null,
  tenantName: null,
  holdExpiresAt: null,
  priceDisplayUnit: 'MONTH',
  pricePerMonth: 900_000,
  rentalMode: 'STANDARD',
  eventEndDate: null,
  monthlyPrice: 900_000,
  quarterDiscountPercent: null,
  ...over,
});

describe('ownRelation', () => {
  it('takes what the server says, and counts a hold just taken in this session', () => {
    expect(ownRelation(slot({ viewerRelation: 'RENTING' }), new Set())).toBe('RENTING');
    expect(ownRelation(slot({ viewerRelation: 'APPLIED' }), new Set([1]))).toBe('APPLIED');
    expect(ownRelation(slot(), new Set([1]))).toBe('HOLDING');
    expect(ownRelation(slot({ viewerRelation: null }), new Set([2]))).toBeNull();
  });
});

describe('SlotRowCard', () => {
  it('marks a slot the vendor rents as theirs instead of naming the tenant', async () => {
    await render(
      <SlotRowCard
        slot={slot({ slotStatus: 'ACTIVE', tenantName: 'Xe bánh mì', viewerRelation: 'RENTING' })}
        state="ACTIVE"
        own="RENTING"
        onPress={jest.fn()}
      />,
    );

    expect(screen.getByText('Ô của bạn')).toBeTruthy();
    expect(screen.getByLabelText(/^Ô NVL-01, Bạn đang thuê/)).toBeTruthy();
    expect(screen.queryByText(/hộ đang thuê: Xe bánh mì/)).toBeNull();
  });

  it("marks a slot the vendor applied for, and leaves other people's slots unmarked", async () => {
    const { rerender } = await render(
      <SlotRowCard
        slot={slot({ slotStatus: 'PENDING_APPLICATION' })}
        state="PENDING"
        own="APPLIED"
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText('Đơn của bạn')).toBeTruthy();

    await rerender(
      <SlotRowCard
        slot={slot({ slotStatus: 'ACTIVE', tenantName: 'Trà sữa' })}
        state="ACTIVE"
        own={null}
        onPress={jest.fn()}
      />,
    );
    expect(screen.queryByText('Ô của bạn')).toBeNull();
    expect(screen.getByText(/hộ đang thuê: Trà sữa/)).toBeTruthy();
  });
});

describe('OwnSlotNotice', () => {
  it('sends a vendor who rents the slot to their contracts', async () => {
    await render(<OwnSlotNotice relation="RENTING" />);

    expect(screen.getByText('Bạn đang thuê ô này.')).toBeTruthy();
    fireEvent.press(screen.getByText('Xem hợp đồng'));
    expect(router.push).toHaveBeenCalledWith('/vendor/slots/contracts');
  });

  it('sends a vendor who applied for the slot to their applications', async () => {
    await render(<OwnSlotNotice relation="APPLIED" />);

    expect(screen.getByText('Bạn đã nộp đơn thuê ô này, đang chờ phường duyệt.')).toBeTruthy();
    fireEvent.press(screen.getByText('Xem đơn'));
    expect(router.push).toHaveBeenCalledWith('/vendor/slots/rental-applications');
  });
});
