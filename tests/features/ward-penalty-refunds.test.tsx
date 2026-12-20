import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ApiError } from '@/core/api';

import { wardSanctionApi, type PenaltyRefund } from '@/features/sanction-complaints/sanction-api';
import { WardPenaltyRefundsScreen } from '@/features/sanction-complaints/screens/WardPenaltyRefundsScreen';
import { wardApi } from '@/features/ward-administration/ward-api';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({}),
}));
jest.mock('@react-native-community/netinfo', () => jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('@/components/feedback/Toast', () => ({ showToast: jest.fn() }));

const refund = (over: Partial<PenaltyRefund> = {}): PenaltyRefund => ({
  refundId: 4,
  penaltyId: 3,
  complaintId: 12,
  penaltyDecisionNumber: '07/QĐ-XPVPHC',
  basisDecisionNumber: '05/QĐ-GQKN',
  basisDecidedAt: '2026-12-18T02:00:00Z',
  fineAmount: 225_000,
  lateAmount: 0,
  total: 225_000,
  status: 'AWAITING_ORDER',
  statusLabel: 'Chờ phường lập Lệnh hoàn trả',
  accountHolder: 'NGUYEN THI BA',
  accountNumber: '0011001234567',
  bankName: 'Vietcombank',
  accountSubmittedAt: '2026-12-19T02:00:00Z',
  orderDueOn: '2026-12-26',
  orderNumber: null,
  orderIssuedOn: null,
  treasuryReference: null,
  treasuryRefundedOn: null,
  vendorConfirmedAt: null,
  disputedAt: null,
  disputeNote: null,
  createdAt: '2026-12-18T02:00:00Z',
  vendorName: 'Cà phê Cô Ba',
  orderOverdue: false,
  nextStep: 'Phường lập Lệnh hoàn trả gửi Kho bạc.',
  ...over,
});

const clients: QueryClient[] = [];
beforeEach(() => {
  jest.spyOn(wardApi, 'me').mockResolvedValue({ sanctionAuthorityTitle: 'Chủ tịch UBND phường' } as Awaited<ReturnType<typeof wardApi.me>>);
});
afterEach(() => {
  clients.splice(0).forEach((c) => c.clear());
  jest.restoreAllMocks();
});
async function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  await render(
    <QueryClientProvider client={client}>
      <WardPenaltyRefundsScreen />
    </QueryClientProvider>,
  );
}

describe('ward penalty refunds through the State Treasury', () => {
  it('records the refund order with its number and day', async () => {
    jest.spyOn(wardSanctionApi, 'refunds').mockResolvedValue([refund()]);
    const order = jest.spyOn(wardSanctionApi, 'recordOrder').mockResolvedValue({ message: 'Đã ghi.' });
    await show();
    const save = await screen.findByRole('button', { name: 'Ghi nhận lệnh hoàn trả' });
    expect(save).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Số Lệnh hoàn trả khoản thu NSNN *'), '12/LHT');
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi nhận lệnh hoàn trả' }));
    await waitFor(() => expect(order).toHaveBeenCalledWith(4, { orderNumber: '12/LHT', issuedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }));
  });

  it('records the Treasury reference once the order was sent', async () => {
    jest.spyOn(wardSanctionApi, 'refunds').mockResolvedValue([refund({ status: 'ORDER_SENT', orderNumber: '12/LHT', orderIssuedOn: '2026-12-20' })]);
    const treasury = jest.spyOn(wardSanctionApi, 'recordTreasuryRefund').mockResolvedValue({ message: 'Đã ghi.' });
    await show();
    await fireEvent.changeText(await screen.findByLabelText('Số chứng từ hoàn trả của Kho bạc *'), 'KB-2026-77');
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi nhận chứng từ Kho bạc' }));
    await waitFor(() => expect(treasury).toHaveBeenCalledWith(4, { reference: 'KB-2026-77', refundedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }));
  });

  it('keeps refunds waiting on the household out of the to-do view', async () => {
    jest.spyOn(wardSanctionApi, 'refunds').mockResolvedValue([refund({ refundId: 5, status: 'AWAITING_ACCOUNT', vendorName: 'Bún Dì Sáu' })]);
    await show();
    expect(await screen.findByText('Không có khoản nào')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Chờ hộ kinh doanh (1)' }));
    expect(await screen.findByText(/Bún Dì Sáu/)).toBeTruthy();
  });

  it('reloads the refunds when another officer acted first', async () => {
    const load = jest.spyOn(wardSanctionApi, 'refunds').mockResolvedValue([refund()]);
    jest.spyOn(wardSanctionApi, 'recordOrder').mockRejectedValue(new ApiError('conflict', 409, 'Hồ sơ đã được cán bộ khác xử lý.'));
    await show();
    await fireEvent.changeText(await screen.findByLabelText('Số Lệnh hoàn trả khoản thu NSNN *'), '12/LHT');
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi nhận lệnh hoàn trả' }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });
});
