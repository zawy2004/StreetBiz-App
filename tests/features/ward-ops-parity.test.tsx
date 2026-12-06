import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import type { ReactElement } from 'react';
import { Alert } from 'react-native';

import { wardPayoutApi, type PayoutAccountDto } from '@/core/api';
import { PayoutAccountScreen } from '@/features/payout-accounts/PayoutAccountScreen';
import { SlotTenancyCard } from '@/features/ward-administration/components/SlotTenancyCard';
import { ZoneSegmentsCard } from '@/features/ward-administration/components/ZoneSegmentsCard';
import { remaining, termText, todayInVietnam } from '@/features/ward-administration/tenancy-format';
import { wardConfigApi, type WardSlot, type WardZone } from '@/features/ward-administration/ward-config-api';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: (...a: unknown[]) => mockPush(...a), canGoBack: () => true },
  Stack: { Screen: () => null },
}));
jest.mock('@react-native-community/netinfo', () => jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  Accuracy: { Highest: 6 },
}));

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((c) => c.clear());
  jest.restoreAllMocks();
  mockPush.mockReset();
});
function renderWith(node: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

const account: PayoutAccountDto = {
  connected: true,
  status: 'ACTIVE',
  provider: 'PAYOS',
  bankName: 'Vietcombank',
  accountNumberMasked: '****1111',
  accountName: 'UBND PHUONG HAI CHAU',
  clientIdMasked: 'abcd****',
  webhookConfirmed: true,
  webhookConfigured: true,
  lastCheckedAt: null,
  lastError: null,
  connectedAt: '2026-10-01T00:00:00Z',
  updatedAt: null,
};
const change = { requestId: 31, bankName: 'BIDV', accountNumberMasked: '****2222', accountName: 'NGUYEN VAN A', requestedByName: 'Cán bộ Bình', requestedAt: '2026-12-05T02:00:00Z', canDecide: true };

describe("changing the ward's receiving account (four eyes)", () => {
  it('the approver checks the proposed account and approves it', async () => {
    jest.spyOn(wardPayoutApi, 'get').mockResolvedValue({ ...account, pendingChange: change });
    const approve = jest.spyOn(wardPayoutApi, 'approveChange').mockResolvedValue({ ...account, bankName: 'BIDV', pendingChange: null });
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === 'Duyệt')?.onPress?.());
    await renderWith(<PayoutAccountScreen owner="ward" />);

    expect(await screen.findByText('Đề nghị đổi tài khoản đang chờ duyệt')).toBeTruthy();
    expect(screen.getByText('NGUYEN VAN A')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Duyệt tài khoản này' }));
    await waitFor(() => expect(approve).toHaveBeenCalledWith(31));
    await waitFor(() => expect(screen.queryByText('Đề nghị đổi tài khoản đang chờ duyệt')).toBeNull());
  });

  it('rejects only with a reason', async () => {
    jest.spyOn(wardPayoutApi, 'get').mockResolvedValue({ ...account, pendingChange: change });
    const reject = jest.spyOn(wardPayoutApi, 'rejectChange').mockResolvedValue({ ...account, pendingChange: null });
    await renderWith(<PayoutAccountScreen owner="ward" />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Từ chối' }));
    expect(screen.getByRole('button', { name: 'Từ chối đề nghị' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Lý do từ chối'), ' Chủ tài khoản là cá nhân ');
    await fireEvent.press(screen.getByRole('button', { name: 'Từ chối đề nghị' }));
    await waitFor(() => expect(reject).toHaveBeenCalledWith(31, 'Chủ tài khoản là cá nhân'));
  });

  it('the proposer cannot decide their own proposal', async () => {
    jest.spyOn(wardPayoutApi, 'get').mockResolvedValue({ ...account, pendingChange: { ...change, canDecide: false } });
    await renderWith(<PayoutAccountScreen owner="ward" />);

    expect(await screen.findByText(/Người đề nghị không tự duyệt/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Duyệt tài khoản này' })).toBeNull();
  });
});

const slot: WardSlot = {
  slotId: 7,
  slotCode: 'HC-07',
  zoneId: 2,
  zoneName: 'Bạch Đằng',
  latitude: 16.07,
  longitude: 108.22,
  widthMeters: 1.5,
  lengthMeters: 2,
  status: 'ACTIVE',
  source: 'WARD_DEFINED',
  hasPower: false,
  hasWater: false,
  hasTrashBin: true,
  businessCategory: null,
  canHardDelete: false,
  canEditGeometry: false,
  versionToken: 'v1',
  imageUrls: [],
};
const contract = (id: number, name: string, status: string, start: string, end: string) => ({ contractId: id, vendorName: name, vendorPhone: '0905123456', storefrontName: 'Quầy bánh mì', contractStatus: status, startDate: start, endDate: end, renewalCount: 1 });

describe('who rents a slot', () => {
  it('words terms and how long is left', () => {
    expect(termText(90)).toBe('90 ngày (3 tháng)');
    expect(termText(45)).toBe('45 ngày');
    expect(remaining('2026-12-10', '2026-12-06')).toEqual({ text: 'Còn 4 ngày', tone: 'pending' });
    expect(remaining('2026-12-01', '2026-12-06')).toEqual({ text: 'Đã quá hạn 5 ngày', tone: 'danger' });
    expect(todayInVietnam(new Date('2026-12-05T18:30:00Z'))).toBe('2026-12-06');
  });

  it('shows the running contract, the renewal waiting on it and earlier tenants', async () => {
    jest.spyOn(wardConfigApi, 'slotTenancy').mockResolvedValue({
      current: contract(40, 'Bánh mì Cô Hoa', 'ACTIVE', '2026-09-01', '2026-12-31'),
      openRenewal: { renewalId: 5, status: 'SUBMITTED', requestedTermDays: 90, currentEndDate: '2026-12-31', proposedEndDate: '2027-03-31', createdAt: '2026-12-01T03:00:00Z' },
      openApplication: null,
      past: [contract(12, 'Chè Bà Ba', 'EXPIRED', '2026-01-01', '2026-06-30')],
    });
    await renderWith(<SlotTenancyCard slot={slot} now={new Date('2026-12-06T03:00:00Z')} />);

    expect(await screen.findByText('Bánh mì Cô Hoa')).toBeTruthy();
    expect(screen.getByText('Còn 25 ngày')).toBeTruthy();
    expect(screen.getByText('Đang xin gia hạn thêm 90 ngày (3 tháng)')).toBeTruthy();
    expect(screen.getByText('Hết hạn mới nếu được duyệt: 31/03/2027 (gửi ngày 01/12/2026).')).toBeTruthy();
    expect(screen.getByText('Người thuê trước (1)')).toBeTruthy();

    await fireEvent.press(screen.getByRole('link', { name: 'Xem hồ sơ gia hạn' }));
    expect(mockPush).toHaveBeenCalledWith('/ward/inbox/renewals/5');
    await fireEvent.press(screen.getByRole('link', { name: 'Xem hợp đồng và các khoản thu' }));
    expect(mockPush).toHaveBeenCalledWith('/ward/more/finance/40');
  });

  it('points to the application waiting on a vacant slot', async () => {
    jest.spyOn(wardConfigApi, 'slotTenancy').mockResolvedValue({
      current: null,
      openRenewal: null,
      openApplication: { applicationId: 77, vendorName: 'Xôi Cô Lan', status: 'SUBMITTED', requestedTermDays: 30, createdAt: '2026-12-04T01:00:00Z' },
      past: [],
    });
    await renderWith(<SlotTenancyCard slot={{ ...slot, status: 'PENDING_APPLICATION' }} />);

    expect(await screen.findByText('Đơn thuê đang chờ duyệt: Xôi Cô Lan')).toBeTruthy();
    await fireEvent.press(screen.getByRole('link', { name: 'Xem đơn thuê' }));
    expect(mockPush).toHaveBeenCalledWith('/ward/inbox/rental-applications/77');
  });
});

const zone = {
  zoneId: 2,
  zoneName: 'Bạch Đằng',
  versionToken: 'z1',
  streetSegments: [{ segmentId: 11, axis: { startLatitude: 16.07, startLongitude: 108.22, endLatitude: 16.071, endLongitude: 108.22 }, plannedSlotsA: 6, plannedSlotsB: null }],
} as unknown as WardZone;

describe('street segments of a zone', () => {
  it('lists each stretch with its length and sets the slots per side', async () => {
    const update = jest.spyOn(wardConfigApi, 'updateStreetSegment').mockResolvedValue({ ...zone, versionToken: 'z2' });
    await renderWith(<ZoneSegmentsCard zone={zone} />);

    expect(screen.getByText('Dài khoảng 111 m')).toBeTruthy();
    expect(screen.getByText('Bên A: 6 ô · Bên B: chưa định')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Sửa số ô mỗi bên' }));
    await fireEvent.changeText(screen.getByLabelText('Số ô bên B'), '4');
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu số ô' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(2, { ...zone.streetSegments![0], plannedSlotsA: 6, plannedSlotsB: 4 }, 'z1'));
  });

  it('draws a new stretch from where the officer stands at each end', async () => {
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
    (Location.getCurrentPositionAsync as jest.Mock)
      .mockResolvedValueOnce({ coords: { latitude: 16.06, longitude: 108.22, accuracy: 6 } })
      .mockResolvedValueOnce({ coords: { latitude: 16.0605, longitude: 108.22, accuracy: 40 } })
      .mockResolvedValueOnce({ coords: { latitude: 16.0605, longitude: 108.22, accuracy: 5 } });
    const add = jest.spyOn(wardConfigApi, 'addStreetSegment').mockResolvedValue({ ...zone, versionToken: 'z2' });
    await renderWith(<ZoneSegmentsCard zone={zone} />);

    expect(screen.getByRole('button', { name: 'Ghi điểm cuối' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi điểm đầu' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Ghi điểm cuối' }));
    // A vague fix is refused until the officer marks it again.
    expect(await screen.findByText(/GPS đang sai số hơn 15 m/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thêm đoạn này' })).toBeDisabled();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Ghi lại' })[1]!);
    await waitFor(() => expect(screen.queryByText(/GPS đang sai số/)).toBeNull());
    expect(screen.getByText('Đoạn dài khoảng 56 m.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Thêm đoạn này' }));
    await waitFor(() => expect(add).toHaveBeenCalledWith(2, { startLatitude: 16.06, startLongitude: 108.22, endLatitude: 16.0605, endLongitude: 108.22 }, 'z1'));
  });

  it('deletes a stretch after asking', async () => {
    const remove = jest.spyOn(wardConfigApi, 'deleteStreetSegment').mockResolvedValue({ ...zone, streetSegments: [] });
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === 'Xoá')?.onPress?.());
    await renderWith(<ZoneSegmentsCard zone={zone} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Xoá đoạn 1' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith(2, 11, 'z1'));
  });
});
