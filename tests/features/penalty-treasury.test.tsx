import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ApiError, financeApi, type PenaltyTreasuryDto } from '@/core/api';
import { vendorRegistrationApi } from '@/core/api/vendor-registration-api';
import { PenaltyPaymentScreen } from '@/features/fee-schedules/screens/PaymentScreens';
import { wardFinanceApi, type WardPenaltyReceipt } from '@/features/ward-administration/ward-finance-api';
import { PenaltyReceiptsScreen } from '@/features/ward-administration/screens/WardFinanceScreens';

const mockPick = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: '5' }),
}));
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
jest.mock('@/components/forms/FileSourceSheet', () => ({ useFilePicker: () => ({ pick: mockPick, sheet: null }) }));
// The receipt photo is fetched with the token in the app; here it is only a labelled tile.
jest.mock('@/components/common/ProtectedFile', () => {
  const { Text } = jest.requireActual('react-native');
  return { ProtectedFileTile: ({ label }: { label: string }) => <Text>{`tệp: ${label}`}</Text> };
});
jest.mock('@/components/forms/DateField', () => {
  const { TextInput } = jest.requireActual('react-native');
  return {
    DateField: ({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error?: string }) => (
      <>
        <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} />
        {error ? <TextInput accessibilityLabel={`${label} lỗi`} value={error} /> : null}
      </>
    ),
  };
});

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((c) => c.clear()));
function renderWith(node: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const fine = (over: Partial<PenaltyTreasuryDto> = {}): PenaltyTreasuryDto => ({
  penaltyId: 5,
  amount: 2_500_000,
  decisionNumber: '12/QĐ-XPHC',
  violationLabel: 'Lấn chiếm vỉa hè',
  slotCode: 'NVL-08',
  wardName: 'Phường Hải Châu',
  penaltyStatus: 'UNPAID',
  issuedAt: '2026-11-01T02:00:00Z',
  canSubmit: true,
  instructions: ['Nộp vào tài khoản Kho bạc ghi trong quyết định.', 'Tải biên lai lên đây.'],
  latestReceipt: null,
  ...over,
});
const receipt = (status: 'SUBMITTED' | 'ACCEPTED' | 'REJECTED', over = {}) => ({
  receiptId: 9,
  penaltyId: 5,
  status,
  receiptUrl: '/files/r.jpg',
  reference: 'BL-001',
  paidOn: '2026-11-02',
  note: null,
  submittedAt: '2026-11-02T03:00:00Z',
  reviewedAt: null,
  reviewNote: null,
  ...over,
});

let treasury: jest.SpyInstance;
let submit: jest.SpyInstance;
let upload: jest.SpyInstance;
beforeEach(() => {
  mockPick.mockReset();
  treasury = jest.spyOn(financeApi, 'penaltyTreasury');
  submit = jest.spyOn(financeApi, 'submitPenaltyReceipt');
  upload = jest.spyOn(vendorRegistrationApi, 'uploadEvidenceFile');
});
afterEach(() => jest.restoreAllMocks());

describe('paying a fine into the State Treasury (vendor)', () => {
  it('shows how to pay, then uploads the receipt once and sends it', async () => {
    treasury.mockResolvedValue(fine());
    mockPick.mockResolvedValue({ uri: 'file:///r.jpg', name: 'bien-lai.jpg', type: 'image/jpeg', size: 1000 });
    upload.mockResolvedValue({ fileUrl: '/files/r.jpg' } as never);
    submit.mockRejectedValueOnce(new ApiError('server_error', 500, 'Mất mạng')).mockResolvedValueOnce(receipt('SUBMITTED') as never);
    await renderWith(<PenaltyPaymentScreen />);

    expect(await screen.findByText('Nộp vào tài khoản Kho bạc ghi trong quyết định.')).toBeTruthy();
    expect(screen.getByText('12/QĐ-XPHC')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Gửi biên lai cho phường' }));
    expect(await screen.findByText('Chọn ảnh hoặc PDF biên lai nộp Kho bạc.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Chọn ảnh hoặc PDF biên lai' }));
    expect(await screen.findByText('bien-lai.jpg')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Số chứng từ'), ' BL-001 ');
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi biên lai cho phường' }));
    expect(await screen.findByText('Mất mạng')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Gửi biên lai cho phường' }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
    expect(upload).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenLastCalledWith(5, { receiptUrl: '/files/r.jpg', reference: 'BL-001', paidOn: today, note: null });
  });

  it('refuses a file over 5 MB and a payment day outside the allowed range', async () => {
    treasury.mockResolvedValue(fine());
    mockPick.mockResolvedValue({ uri: 'file:///big.pdf', name: 'big.pdf', type: 'application/pdf', size: 6 * 1024 * 1024 });
    await renderWith(<PenaltyPaymentScreen />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Chọn ảnh hoặc PDF biên lai' }));
    expect(await screen.findByText('Tệp tối đa 5 MB.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Ngày nộp'), '2026-10-01');
    expect(screen.getByLabelText('Ngày nộp lỗi').props.value).toBe('Ngày nộp phải từ ngày lập biên bản đến hôm nay.');
  });

  it('shows a receipt waiting for the ward, and no form', async () => {
    treasury.mockResolvedValue(fine({ canSubmit: false, latestReceipt: receipt('SUBMITTED') as never }));
    await renderWith(<PenaltyPaymentScreen />);
    expect(await screen.findByText('Chờ phường kiểm tra')).toBeTruthy();
    expect(screen.getByText(/Phường sẽ đối chiếu biên lai với Kho bạc/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Gửi biên lai cho phường' })).toBeNull();
  });

  it('explains a rejected receipt and lets the household send another', async () => {
    treasury.mockResolvedValue(fine({ latestReceipt: receipt('REJECTED', { reviewNote: 'Ảnh mờ' }) as never }));
    await renderWith(<PenaltyPaymentScreen />);
    expect(await screen.findByText(/Phường chưa chấp nhận biên lai này: Ảnh mờ/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gửi biên lai cho phường' })).toBeTruthy();
  });

  it('says when the fine is recorded as paid', async () => {
    treasury.mockResolvedValue(fine({ penaltyStatus: 'PAID', canSubmit: false, latestReceipt: receipt('ACCEPTED') as never }));
    await renderWith(<PenaltyPaymentScreen />);
    expect(await screen.findByText(/Phường đã ghi nhận khoản phạt này là đã nộp/)).toBeTruthy();
    expect(screen.getByText('Phường đã ghi nhận')).toBeTruthy();
  });

  it('offers a retry when the fine cannot be loaded', async () => {
    treasury.mockRejectedValueOnce(new ApiError('server_error', 500, 'Không tải được')).mockResolvedValueOnce(fine());
    await renderWith(<PenaltyPaymentScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Nộp tiền phạt vào Kho bạc')).toBeTruthy();
  });
});

describe('checking Treasury receipts (ward)', () => {
  const row = (status: 'SUBMITTED' | 'ACCEPTED' | 'REJECTED', receiptId: number, over = {}): WardPenaltyReceipt => ({
    receipt: receipt(status, { receiptId, ...over }) as never,
    vendorName: `Hộ ${receiptId}`,
    amount: 2_500_000,
    decisionNumber: '12/QĐ-XPHC',
    violationLabel: 'Lấn chiếm vỉa hè',
    slotCode: 'NVL-08',
    penaltyStatus: status === 'ACCEPTED' ? 'PAID' : 'UNPAID',
    reviewedByName: status === 'SUBMITTED' ? null : 'Cán bộ A',
  });

  it('records a checked receipt as paid, and sends one back with a reason', async () => {
    jest.spyOn(wardFinanceApi, 'penaltyReceipts').mockResolvedValue([row('SUBMITTED', 1), row('SUBMITTED', 2), row('ACCEPTED', 3)]);
    const accept = jest.spyOn(wardFinanceApi, 'acceptPenaltyReceipt').mockResolvedValue({ message: 'Đã ghi nhận' });
    const reject = jest.spyOn(wardFinanceApi, 'rejectPenaltyReceipt').mockResolvedValue({ message: 'Đã trả lại' });
    await renderWith(<PenaltyReceiptsScreen />);

    expect(await screen.findByText('Hộ 1')).toBeTruthy();
    expect(screen.queryByText('Hộ 3')).toBeNull();

    await fireEvent.press(screen.getAllByRole('button', { name: 'Đã đối chiếu, ghi nhận' })[0]!);
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi nhận đã nộp' }));
    await waitFor(() => expect(accept).toHaveBeenCalledWith(1, null));

    await fireEvent.press(screen.getAllByRole('button', { name: 'Chưa chấp nhận' })[1]!);
    expect(screen.getByRole('button', { name: 'Gửi lại cho hộ' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Lý do'), 'Ảnh mờ');
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi lại cho hộ' }));
    await waitFor(() => expect(reject).toHaveBeenCalledWith(2, 'Ảnh mờ'));
  });

  it('lists the handled receipts, and says when none wait', async () => {
    jest.spyOn(wardFinanceApi, 'penaltyReceipts').mockResolvedValue([row('ACCEPTED', 3, { reviewNote: 'Khớp Kho bạc' })]);
    await renderWith(<PenaltyReceiptsScreen />);
    expect(await screen.findByText('Không có biên lai nào đang chờ')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: /Đã xử lý/ }));
    expect(await screen.findByText('Hộ 3')).toBeTruthy();
    expect(screen.getByText('Phường ghi: Khớp Kho bạc')).toBeTruthy();
    expect(screen.getByText('Xử lý bởi Cán bộ A')).toBeTruthy();
  });
});
