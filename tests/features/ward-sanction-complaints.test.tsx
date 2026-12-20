import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ApiError } from '@/core/api';

import { wardSanctionApi, type Complaint } from '@/features/sanction-complaints/sanction-api';
import { WardComplaintDetailScreen, WardComplaintsScreen } from '@/features/sanction-complaints/screens/WardComplaintScreens';
import { wardApi } from '@/features/ward-administration/ward-api';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({ id: '12' }),
}));
jest.mock('@react-native-community/netinfo', () => jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('@/components/feedback/Toast', () => ({ showToast: jest.fn() }));

const complaint = (over: Partial<Complaint> = {}): Complaint => ({
  complaintId: 12,
  targetType: 'PENALTY',
  penaltyId: 3,
  revocationId: null,
  violationId: 8,
  targetTitle: 'Quyết định xử phạt: lấn chiếm vỉa hè',
  targetDecisionNumber: '07/QĐ-XPVPHC',
  targetAmount: 225_000,
  decisionDate: '2026-12-10',
  status: 'SUBMITTED',
  content: 'Tôi bán đúng ô được cấp.',
  requestedOutcome: 'ANNUL',
  requestedAmount: null,
  attachments: [],
  submittedAt: '2026-12-12T02:00:00Z',
  acceptanceDueOn: '2026-12-22',
  acceptedAt: null,
  acceptanceNote: null,
  isComplex: false,
  resolutionDueOn: null,
  dialogueAt: null,
  dialogueMinutes: null,
  executionSuspendedAt: null,
  suspensionDecisionNumber: null,
  outcome: null,
  resolutionDecisionNumber: null,
  resolutionSummary: null,
  amendedAmount: null,
  resolvedAt: null,
  resolverName: null,
  resolverTitle: null,
  withdrawnAt: null,
  vendorName: 'Bánh mì Cô Hoa',
  slotCode: 'HC-07',
  currentDueOn: '2026-12-22',
  daysLeft: 2,
  overdue: false,
  nextStep: 'Phường thụ lý hoặc trả lời không thụ lý.',
  refund: null,
  ...over,
});

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((c) => c.clear());
  jest.restoreAllMocks();
});
async function show(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}
const authority = (title: string | null) =>
  jest.spyOn(wardApi, 'me').mockResolvedValue({ sanctionAuthorityTitle: title } as Awaited<ReturnType<typeof wardApi.me>>);
const ok = { message: 'Đã ghi.' };

describe('ward complaints against sanction decisions', () => {
  it('lists the complaints with their status', async () => {
    jest.spyOn(wardSanctionApi, 'complaints').mockResolvedValue([complaint()]);
    await show(<WardComplaintsScreen />);
    expect(await screen.findByText('Quyết định xử phạt: lấn chiếm vỉa hè')).toBeTruthy();
    // The filter chip and the row's status pill.
    expect(screen.getAllByText('Chờ thụ lý')).toHaveLength(2);
    expect(screen.getByText(/#12 · Bánh mì Cô Hoa · Ô HC-07/)).toBeTruthy();
  });

  it('accepts a complaint when the officer holds the authority', async () => {
    authority('Chủ tịch UBND phường');
    jest.spyOn(wardSanctionApi, 'complaint').mockResolvedValue(complaint());
    const accept = jest.spyOn(wardSanctionApi, 'decideAcceptance').mockResolvedValue(ok);
    await show(<WardComplaintDetailScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Thụ lý' }));
    await waitFor(() => expect(accept).toHaveBeenCalledWith(12, { accept: true, isComplex: false, note: null }));
  });

  it('needs a reason to refuse a complaint', async () => {
    authority('Chủ tịch UBND phường');
    jest.spyOn(wardSanctionApi, 'complaint').mockResolvedValue(complaint());
    const accept = jest.spyOn(wardSanctionApi, 'decideAcceptance').mockResolvedValue(ok);
    await show(<WardComplaintDetailScreen />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Không thụ lý' }));
    const refuse = screen.getByRole('button', { name: 'Không thụ lý' });
    expect(refuse).toBeDisabled();
    await fireEvent.press(refuse);
    expect(accept).not.toHaveBeenCalled();
  });

  it('leaves the decisions to the authority holder', async () => {
    authority(null);
    jest.spyOn(wardSanctionApi, 'complaint').mockResolvedValue(complaint());
    await show(<WardComplaintDetailScreen />);
    expect(await screen.findByText('Cần người có thẩm quyền')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thụ lý' })).toBeNull();
  });

  it('issues a resolution only with its number and findings', async () => {
    authority('Chủ tịch UBND phường');
    jest.spyOn(wardSanctionApi, 'complaint').mockResolvedValue(complaint({ status: 'ACCEPTED', acceptedAt: '2026-12-13T02:00:00Z' }));
    const resolve = jest.spyOn(wardSanctionApi, 'resolve').mockResolvedValue(ok);
    await show(<WardComplaintDetailScreen />);
    const issue = await screen.findByRole('button', { name: 'Ban hành quyết định' });
    expect(issue).toBeDisabled();
    await fireEvent.press(issue);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('lowers a fine to the amount the decision sets', async () => {
    authority('Chủ tịch UBND phường');
    jest.spyOn(wardSanctionApi, 'complaint').mockResolvedValue(complaint({ status: 'ACCEPTED', acceptedAt: '2026-12-13T02:00:00Z' }));
    const resolve = jest.spyOn(wardSanctionApi, 'resolve').mockResolvedValue(ok);
    await show(<WardComplaintDetailScreen />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Sửa (giảm) tiền phạt' }));
    await fireEvent.changeText(screen.getByLabelText('Số quyết định giải quyết *'), '05/QĐ-GQKN');
    await fireEvent.changeText(screen.getByLabelText('Kết quả xác minh, đối thoại và kết luận (Điều 31) *'), 'Giảm do vi phạm lần đầu.');
    expect(screen.getByRole('button', { name: 'Ban hành quyết định' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Số tiền phạt sau khi sửa *'), '150000');
    await fireEvent.press(screen.getByRole('button', { name: 'Ban hành quyết định' }));
    await waitFor(() =>
      expect(resolve).toHaveBeenCalledWith(12, {
        outcome: 'AMENDED',
        decisionNumber: '05/QĐ-GQKN',
        summary: 'Giảm do vi phạm lần đầu.',
        amendedAmount: 150_000,
      }),
    );
  });

  it('reloads the complaint when another officer acted first', async () => {
    authority('Chủ tịch UBND phường');
    const load = jest.spyOn(wardSanctionApi, 'complaint').mockResolvedValue(complaint());
    jest.spyOn(wardSanctionApi, 'decideAcceptance').mockRejectedValue(new ApiError('conflict', 409, 'Hồ sơ đã được cán bộ khác xử lý.'));
    await show(<WardComplaintDetailScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Thụ lý' }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });
});
