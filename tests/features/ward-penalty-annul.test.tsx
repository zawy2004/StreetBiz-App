import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { wardApi } from '@/features/ward-administration/ward-api';
import { wardFinanceApi, type WardFinanceContractDetail } from '@/features/ward-administration/ward-finance-api';
import { WardFinanceDetailScreen } from '@/features/ward-administration/screens/WardFinanceScreens';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ contractId: '12' }),
}));
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);

const detail: WardFinanceContractDetail = {
  contractId: 12,
  slotId: 3,
  slotCode: 'NVL-08',
  zoneName: 'Nguyễn Văn Linh',
  rentalMode: 'STANDARD',
  vendorName: 'Bánh mì Cô Lan',
  vendorPhone: null,
  contractStatus: 'ACTIVE',
  startDate: '2026-10-01',
  endDate: '2026-12-31',
  scheduleTotal: 900_000,
  outstanding: 0,
  items: [],
  penalties: [
    { penaltyId: 7, violationId: 1, violationType: 'UNAUTHORIZED_BUSINESS_USE', amount: 2_500_000, status: 'PAID', decisionNumber: '12/QĐ', createdAt: '2026-11-01T00:00:00Z', paidAt: '2026-11-02T00:00:00Z', waiverReason: null },
    { penaltyId: 8, violationId: 2, violationType: 'OUTSIDE_HOURS', amount: 1_000_000, status: 'UNPAID', decisionNumber: null, createdAt: '2026-11-03T00:00:00Z', paidAt: null, waiverReason: null },
  ],
  depositPaid: 0,
  depositRefund: null,
  canRefundDeposit: false,
  refundBlockedReason: null,
  slotPriceOverride: null,
  zonePrice: 300_000,
};

afterEach(() => jest.restoreAllMocks());

/**
 * Điều 18 Luật XLVPHC: the person who imposed a fine annuls it, or lowers it, by a numbered
 * decision. What was paid comes back from the State Treasury, never from StreetBiz.
 */
async function open(authority: string | null) {
  jest.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(detail);
  jest.spyOn(wardApi, 'me').mockResolvedValue({ sanctionAuthorityTitle: authority } as never);
  const correct = jest.spyOn(wardFinanceApi, 'correctPenalty').mockResolvedValue({ message: 'Đã ra quyết định' });
  // The confirm dialog: press its "Xác nhận" button straight away.
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === 'Xác nhận')?.onPress?.());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  await render(
    <QueryClientProvider client={client}>
      <WardFinanceDetailScreen />
    </QueryClientProvider>,
  );
  return { correct, client };
}

it('annuls a paid fine by a numbered decision, the Treasury refunding it', async () => {
  const { correct, client } = await open('Chủ tịch UBND phường');

  // Both fines offer it to the authority; the unpaid one is still paid into the Treasury, never at the ward.
  const buttons = await screen.findAllByRole('button', { name: 'Huỷ / sửa quyết định' });
  expect(buttons).toHaveLength(2);
  expect(screen.queryByRole('button', { name: 'Thu tại chỗ' })).toBeNull();
  expect(screen.getByText(/phường không thu/)).toBeTruthy();

  await fireEvent.press(buttons[0]!);
  expect(screen.getByText('Huỷ hoặc sửa quyết định xử phạt')).toBeTruthy();
  expect(screen.getByText(/do Kho bạc Nhà nước hoàn trả/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();

  await fireEvent.changeText(screen.getByLabelText('Số quyết định huỷ bỏ / sửa đổi'), '09/QĐ-HB');
  await fireEvent.changeText(screen.getByLabelText('Căn cứ huỷ / sửa (sai sót nào, phát hiện ra sao)'), ' Ghi sai hành vi trong biên bản ');
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
  await waitFor(() =>
    expect(correct).toHaveBeenCalledWith(7, { change: 'ANNUL', newAmount: null, decisionNumber: '09/QĐ-HB', reason: 'Ghi sai hành vi trong biên bản' }),
  );
  client.clear();
});

it('amends a paid fine to a lower amount only', async () => {
  const { correct, client } = await open('Chủ tịch UBND phường');

  await fireEvent.press((await screen.findAllByRole('button', { name: 'Huỷ / sửa quyết định' }))[0]!);
  await fireEvent.press(screen.getByRole('tab', { name: 'Sửa số tiền phạt' }));
  await fireEvent.changeText(screen.getByLabelText('Số quyết định huỷ bỏ / sửa đổi'), '10/QĐ-SĐ');
  await fireEvent.changeText(screen.getByLabelText('Căn cứ huỷ / sửa (sai sót nào, phát hiện ra sao)'), 'Áp sai khung');
  await fireEvent.changeText(screen.getByLabelText('Số tiền phạt đúng'), '3000000');
  expect(screen.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();

  await fireEvent.changeText(screen.getByLabelText('Số tiền phạt đúng'), '2000000');
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
  await waitFor(() =>
    expect(correct).toHaveBeenCalledWith(7, { change: 'AMEND', newAmount: 2_000_000, decisionNumber: '10/QĐ-SĐ', reason: 'Áp sai khung' }),
  );
  client.clear();
});

it('leaves the change to the person who imposed the fine', async () => {
  const { client } = await open(null);
  expect(await screen.findByText('Chỉ người đã ra quyết định xử phạt (hoặc người được giao) mới huỷ hoặc sửa quyết định.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Huỷ / sửa quyết định' })).toBeNull();
  client.clear();
});
