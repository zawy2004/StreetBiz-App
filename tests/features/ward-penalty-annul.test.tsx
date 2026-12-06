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

it('records that the decision of a paid fine was annulled, with a reason', async () => {
  jest.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(detail);
  jest.spyOn(wardApi, 'me').mockResolvedValue({ sanctionAuthorityTitle: null } as never);
  const annul = jest.spyOn(wardFinanceApi, 'annulPaidPenalty').mockResolvedValue({ message: 'Đã ghi nhận huỷ quyết định' });
  // The confirm dialog: press its "Xác nhận" button straight away.
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === 'Xác nhận')?.onPress?.());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  await render(
    <QueryClientProvider client={client}>
      <WardFinanceDetailScreen />
    </QueryClientProvider>,
  );

  // Only the paid fine offers it. The unpaid one is paid into the Treasury, never at the ward.
  const annulButtons = await screen.findAllByRole('button', { name: 'Quyết định đã bị huỷ' });
  expect(annulButtons).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Thu tại chỗ' })).toBeNull();
  expect(screen.getByText(/phường không thu/)).toBeTruthy();

  await fireEvent.press(annulButtons[0]!);
  expect(screen.getByText('Ghi nhận quyết định đã bị huỷ')).toBeTruthy();
  expect(screen.getByText(/do Kho bạc hoàn trả/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();

  await fireEvent.changeText(screen.getByLabelText('Lý do huỷ quyết định'), ' Toà huỷ quyết định ');
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
  await waitFor(() => expect(annul).toHaveBeenCalledWith(7, 'Toà huỷ quyết định'));
  client.clear();
});
