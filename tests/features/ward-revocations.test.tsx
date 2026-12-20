import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import { Alert } from 'react-native';

import { ApiError } from '@/core/api';

import { wardSanctionApi, type Revocation, type RevocationSettlement } from '@/features/sanction-complaints/sanction-api';
import {
  WardRevocationDetailScreen,
  WardRevocationNoticeScreen,
  WardRevocationsScreen,
} from '@/features/sanction-complaints/screens/WardRevocationScreens';
import { wardApi } from '@/features/ward-administration/ward-api';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@react-native-community/netinfo', () => jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('@/components/feedback/Toast', () => ({ showToast: jest.fn() }));

const settlement: RevocationSettlement = {
  unusedDays: 12,
  rentRefund: 0,
  depositPaid: 500_000,
  outstandingFees: 0,
  depositRefundEstimate: 500_000,
  depositRefundDueOn: null,
  frozen: false,
  notes: [],
};

const revocation = (over: Partial<Revocation> = {}): Revocation => ({
  revocationId: 3,
  contractId: 9,
  permitId: 5,
  slotCode: 'TP-04',
  vendorName: 'Cà phê Cô Ba',
  kind: 'VIOLATION',
  kindLabel: 'Do vi phạm điều kiện sử dụng ô',
  grounds: 'Vi phạm lấn chiếm 3 lần.',
  legalBasis: 'Điều 8 hợp đồng thuê ô.',
  basedOnThreshold: true,
  status: 'NOTICED',
  noticedAt: '2026-12-10T02:00:00Z',
  explanationMethod: 'WRITTEN',
  explanationDueOn: '2026-12-17',
  explanationText: 'Tôi đã khắc phục.',
  explainedAt: '2026-12-12T02:00:00Z',
  decisionNumber: null,
  decidedAt: null,
  signerName: null,
  signerTitle: null,
  decisionReasoning: null,
  effectiveOn: null,
  handoverDueOn: null,
  urgentReason: null,
  settlement,
  rentRefundedAt: null,
  rentRefundReference: null,
  closedAt: null,
  closeReason: null,
  restored: null,
  depositRefunded: false,
  decideBlockedReason: null,
  openComplaintId: null,
  nextStep: 'Người có thẩm quyền quyết định thu hồi hoặc rút thông báo.',
  ...over,
});

const clients: QueryClient[] = [];
let alert: jest.SpyInstance;
beforeEach(() => {
  mockParams = {};
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(wardApi, 'me').mockResolvedValue({ sanctionAuthorityTitle: 'Chủ tịch UBND phường' } as Awaited<ReturnType<typeof wardApi.me>>);
});
afterEach(() => {
  clients.splice(0).forEach((c) => c.clear());
  jest.restoreAllMocks();
});
async function show(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}
/** Presses a button of the native confirmation the screen raised. */
const answer = (label: string) => (alert.mock.calls.at(-1)![2] as { text: string; onPress?: () => void }[]).find((b) => b.text === label)!.onPress!();

describe('ward slot revocation in two steps', () => {
  it('lists the revocations with their status', async () => {
    jest.spyOn(wardSanctionApi, 'revocations').mockResolvedValue([revocation()]);
    await show(<WardRevocationsScreen />);
    expect(await screen.findByText(/Ô TP-04/)).toBeTruthy();
    // The filter chip and the row's status pill.
    expect(screen.getAllByText('Dự kiến thu hồi')).toHaveLength(2);
  });

  it('sends the notice only with grounds and legal basis, from the permit it was opened on', async () => {
    mockParams = { permitId: '5' };
    jest.spyOn(wardSanctionApi, 'preview').mockResolvedValue(settlement);
    const notice = jest.spyOn(wardSanctionApi, 'notice').mockResolvedValue({ message: 'Đã gửi thông báo.', id: 3 });
    await show(<WardRevocationNoticeScreen />);
    expect(await screen.findByText('Nếu quyết định hôm nay')).toBeTruthy();
    const send = screen.getByRole('button', { name: 'Gửi thông báo dự kiến thu hồi' });
    expect(send).toBeDisabled();
    await fireEvent.press(send);
    expect(notice).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Hành vi / sự việc dẫn đến thu hồi *'), 'Vi phạm lấn chiếm 3 lần.');
    await fireEvent.changeText(screen.getByLabelText('Căn cứ (điều khoản hợp đồng, giấy phép, văn bản pháp luật) *'), 'Điều 8 hợp đồng.');
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi thông báo dự kiến thu hồi' }));
    await waitFor(() =>
      expect(notice).toHaveBeenCalledWith({
        permitId: 5,
        kind: 'VIOLATION',
        grounds: 'Vi phạm lấn chiếm 3 lần.',
        legalBasis: 'Điều 8 hợp đồng.',
        explanationMethod: 'WRITTEN',
        basedOnThreshold: false,
      }),
    );
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/ward/more/revocations/3'));
  });

  it('asks before the decision that revokes the permit, and decides only once confirmed', async () => {
    mockParams = { id: '3' };
    jest.spyOn(wardSanctionApi, 'revocation').mockResolvedValue(revocation());
    const decide = jest.spyOn(wardSanctionApi, 'decide').mockResolvedValue({ message: 'Đã ra quyết định.' });
    await show(<WardRevocationDetailScreen />);
    await fireEvent.changeText(await screen.findByLabelText('Số quyết định thu hồi *'), '09/QĐ-THO');
    await fireEvent.changeText(screen.getByLabelText('Ý kiến về giải trình và lý do quyết định *'), 'Giải trình không có căn cứ.');
    await fireEvent.press(screen.getByRole('button', { name: 'Ra quyết định thu hồi' }));
    expect(alert).toHaveBeenCalledWith('Ra quyết định thu hồi?', expect.stringContaining('không hoàn tác'), expect.any(Array));
    expect(decide).not.toHaveBeenCalled();
    answer('Ra quyết định');
    await waitFor(() =>
      expect(decide).toHaveBeenCalledWith(3, { decisionNumber: '09/QĐ-THO', reasoning: 'Giải trình không có căn cứ.', urgentReason: null }),
    );
  });

  it('cannot decide while the server says the decision is blocked', async () => {
    mockParams = { id: '3' };
    jest.spyOn(wardSanctionApi, 'revocation').mockResolvedValue(
      revocation({ explainedAt: null, explanationText: null, decideBlockedReason: 'Hộ kinh doanh còn hạn giải trình đến 17/12/2026.' }),
    );
    await show(<WardRevocationDetailScreen />);
    expect(await screen.findByText('Hộ kinh doanh còn hạn giải trình đến 17/12/2026.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Số quyết định thu hồi *'), '09/QĐ-THO');
    await fireEvent.changeText(screen.getByLabelText('Ý kiến về giải trình và lý do quyết định *'), 'x');
    expect(screen.getByRole('button', { name: 'Ra quyết định thu hồi' })).toBeDisabled();
  });

  it('records the rent paid back after a decision', async () => {
    mockParams = { id: '3' };
    jest.spyOn(wardSanctionApi, 'revocation').mockResolvedValue(
      revocation({ status: 'DECIDED', decisionNumber: '09/QĐ-THO', decidedAt: '2026-12-18T02:00:00Z', settlement: { ...settlement, rentRefund: 120_000, frozen: true } }),
    );
    const refund = jest.spyOn(wardSanctionApi, 'recordRentRefund').mockResolvedValue({ message: 'Đã ghi.' });
    await show(<WardRevocationDetailScreen />);
    await fireEvent.changeText(await screen.findByLabelText('Mã giao dịch / số chứng từ chuyển khoản *'), 'FT2612180001');
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi nhận đã hoàn' }));
    await waitFor(() => expect(refund).toHaveBeenCalledWith(3, 'FT2612180001'));
  });

  it('reloads the revocation when another officer acted first', async () => {
    mockParams = { id: '3' };
    const load = jest.spyOn(wardSanctionApi, 'revocation').mockResolvedValue(
      revocation({ status: 'DECIDED', decisionNumber: '09/QĐ-THO', decidedAt: '2026-12-18T02:00:00Z', settlement: { ...settlement, rentRefund: 120_000, frozen: true } }),
    );
    jest.spyOn(wardSanctionApi, 'recordRentRefund').mockRejectedValue(new ApiError('conflict', 409, 'Hồ sơ đã được cán bộ khác xử lý.'));
    await show(<WardRevocationDetailScreen />);
    await fireEvent.changeText(await screen.findByLabelText('Mã giao dịch / số chứng từ chuyển khoản *'), 'FT2612180001');
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi nhận đã hoàn' }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });
});
