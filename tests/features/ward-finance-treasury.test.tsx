import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Alert } from 'react-native';

import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { wardReportApi, type WardReceiptDto } from '@/core/api';
import { filterReceipts, methodOptions, receiptTotals, referenceLabel, shiftMonth } from '@/features/ward-administration/receipt-view';
import { WardFinanceDetailScreen } from '@/features/ward-administration/screens/WardFinanceScreens';
import { RemittanceExportCard, WardReceiptsScreen, WardTreasuryScreen } from '@/features/ward-administration/screens/TreasuryScreens';
import { wardApi } from '@/features/ward-administration/ward-api';
import { wardFinanceApi, type WardFinanceContractDetail } from '@/features/ward-administration/ward-finance-api';
import { pickFile } from '@/services/upload/pick-file';

// Fines are paid into the State Treasury (Điều 73, 78); only the sanction authority relieves one,
// by a decision of their own (Điều 77). The ward checks receipts against the Treasury's statement.
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ contractId: '12' }),
}));
jest.mock('@react-native-community/netinfo', () => jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('@/components/common/ProtectedFile', () => ({ shareProtectedFile: jest.fn().mockResolvedValue(undefined), ProtectedFileTile: () => null }));
jest.mock('@/services/upload/pick-file', () => ({ pickFile: jest.fn() }));

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((c) => c.clear());
  jest.restoreAllMocks();
  (shareProtectedFile as jest.Mock).mockClear();
});
function renderWith(node: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}
// The confirm dialog: press its "Xác nhận" button straight away.
const autoConfirm = () => jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === 'Xác nhận')?.onPress?.());

const contract: WardFinanceContractDetail = {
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
    { penaltyId: 8, violationId: 2, violationType: 'OUTSIDE_HOURS', amount: 1_000_000, status: 'UNPAID', decisionNumber: '20/QĐ-XPHC', createdAt: '2026-11-03T00:00:00Z', paidAt: null, waiverReason: null, paymentDueDate: '2026-11-13' },
    { penaltyId: 9, violationId: 3, violationType: 'OUTSIDE_HOURS', amount: 600_000, status: 'UNPAID', decisionNumber: '21/QĐ-XPHC', createdAt: '2026-11-04T00:00:00Z', paidAt: null, waiverReason: null, amountBeforeRelief: 900_000, reliefDecisionNumber: '05/QĐ-GP' },
  ],
  depositPaid: 0,
  depositRefund: null,
  canRefundDeposit: false,
  refundBlockedReason: null,
  slotPriceOverride: null,
  zonePrice: 300_000,
};

describe('relieving a fine (Điều 77)', () => {
  it('an officer without the authority sees why, and cannot collect a fine at the ward', async () => {
    jest.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(contract);
    jest.spyOn(wardApi, 'me').mockResolvedValue({ userId: 'u', wardId: 1, name: 'Cán bộ', sanctionAuthorityTitle: null });
    await renderWith(<WardFinanceDetailScreen />);

    expect(await screen.findAllByText(/Chỉ Chủ tịch, Phó Chủ tịch UBND phường/)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Giảm tiền phạt' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thu tại chỗ' })).toBeNull();
    expect(screen.getByText('Hạn nộp Kho bạc: 13/11/2026')).toBeTruthy();
    expect(screen.getByText('Đã giảm từ 900.000 đ theo QĐ số 05/QĐ-GP')).toBeTruthy();
  });

  it('reduces a fine to less than it was, with the decision number and a reason', async () => {
    jest.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(contract);
    jest.spyOn(wardApi, 'me').mockResolvedValue({ userId: 'u', wardId: 1, name: 'Chủ tịch', sanctionAuthorityTitle: 'Chủ tịch UBND phường' });
    const reduce = jest.spyOn(wardFinanceApi, 'reducePenalty').mockResolvedValue({ message: 'Đã giảm tiền phạt' });
    autoConfirm();
    await renderWith(<WardFinanceDetailScreen />);

    await fireEvent.press((await screen.findAllByRole('button', { name: 'Giảm tiền phạt' }))[0]!);
    const confirm = screen.getByRole('button', { name: 'Xác nhận' });
    await fireEvent.changeText(screen.getByLabelText('Số quyết định giảm tiền phạt'), '15/QĐ-GP');
    await fireEvent.changeText(screen.getByLabelText('Lý do giảm'), 'Hoàn cảnh khó khăn');
    // It starts at the current amount, which is not a reduction.
    expect(confirm).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Số tiền phạt sau khi giảm'), '600.000');
    expect(screen.getByRole('button', { name: 'Xác nhận' })).toBeEnabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(reduce).toHaveBeenCalledWith(8, 600_000, '15/QĐ-GP', 'Hoàn cảnh khó khăn'));
  });

  it('waives a fine only with the waiver decision number', async () => {
    jest.spyOn(wardFinanceApi, 'getContract').mockResolvedValue(contract);
    jest.spyOn(wardApi, 'me').mockResolvedValue({ userId: 'u', wardId: 1, name: 'Chủ tịch', sanctionAuthorityTitle: 'Chủ tịch UBND phường' });
    const waive = jest.spyOn(wardFinanceApi, 'waivePenalty').mockResolvedValue({ message: 'Đã miễn' });
    autoConfirm();
    await renderWith(<WardFinanceDetailScreen />);

    await fireEvent.press((await screen.findAllByRole('button', { name: 'Miễn khoản phạt' }))[1]!);
    await fireEvent.changeText(screen.getByLabelText('Lý do miễn'), 'Thiên tai');
    expect(screen.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Số quyết định miễn tiền phạt'), '06/QĐ-MP');
    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(waive).toHaveBeenCalledWith(9, 'Thiên tai', '06/QĐ-MP'));
  });
});

describe('Kho bạc Nhà nước', () => {
  const statements = { uncheckedAcceptedCount: 2, imports: [{ importId: 4, fileName: 'bang-ke-11.xlsx', periodFrom: '2026-11-01', periodTo: '2026-11-30', lineCount: 3, matchedCount: 2, importedByName: 'Cán bộ A', importedAt: '2026-12-01T02:00:00Z' }] };

  it('declares the account the decisions name', async () => {
    jest.spyOn(wardFinanceApi, 'treasuryAccount').mockResolvedValue({ accountNumber: null, accountName: null, bankName: null, canEdit: true });
    jest.spyOn(wardFinanceApi, 'treasuryStatements').mockResolvedValue({ uncheckedAcceptedCount: 0, imports: [] });
    const save = jest.spyOn(wardFinanceApi, 'saveTreasuryAccount').mockResolvedValue({ accountNumber: '7111', accountName: 'KBNN khu vực XII', bankName: null, canEdit: true });
    await renderWith(<WardTreasuryScreen />);

    expect(await screen.findByText('Chưa khai')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Khai tài khoản Kho bạc' }));
    await fireEvent.changeText(screen.getByLabelText('Số tài khoản thu ngân sách'), ' 7111 ');
    await fireEvent.changeText(screen.getByLabelText('Tên đơn vị Kho bạc'), 'KBNN khu vực XII');
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu tài khoản' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ accountNumber: '7111', accountName: 'KBNN khu vực XII', bankName: null }));
  });

  it('imports the statement, lists the lines that do not match, and opens an earlier one', async () => {
    jest.spyOn(wardFinanceApi, 'treasuryAccount').mockResolvedValue({ accountNumber: '7111', accountName: 'KBNN khu vực XII', bankName: null, canEdit: false });
    jest.spyOn(wardFinanceApi, 'treasuryStatements').mockResolvedValue(statements);
    (pickFile as jest.Mock).mockResolvedValue({ uri: 'file:///bk.xlsx', name: 'bk.xlsx', type: XLSX, size: 900 });
    const upload = jest.spyOn(wardFinanceApi, 'importTreasuryStatement').mockResolvedValue({
      importId: 5,
      lineCount: 2,
      acceptedCount: 1,
      confirmedCount: 0,
      paidWithoutReceiptCount: 0,
      unmatchedCount: 1,
      lines: [
        { lineNo: 1, paidOn: '2026-11-20', reference: 'CT-01', decisionNumber: '20/QĐ-XPHC', amount: 1_000_000, payerName: null, result: 'RECEIPT_ACCEPTED', penaltyId: 8, receiptId: 3, vendorName: 'Cô Lan', note: null },
        { lineNo: 2, paidOn: '2026-11-21', reference: 'CT-02', decisionNumber: null, amount: 500_000, payerName: null, result: 'NOT_FOUND', penaltyId: null, receiptId: null, vendorName: null, note: 'Không có số quyết định' },
      ],
    });
    jest.spyOn(wardFinanceApi, 'treasuryStatement').mockResolvedValue([
      { lineNo: 1, paidOn: null, reference: 'CT-09', decisionNumber: null, amount: 700_000, payerName: null, result: 'ALREADY_CHECKED', penaltyId: 2, receiptId: null, vendorName: 'Cô Hoa', note: null },
    ]);
    await renderWith(<WardTreasuryScreen />);

    expect(await screen.findByText('2 biên lai đã ghi nhận nhưng chưa có trong bảng kê nào của Kho bạc.')).toBeTruthy();
    expect(screen.getByText(/Chỉ Chủ tịch, Phó Chủ tịch UBND phường/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Tải tệp mẫu' }));
    expect(shareProtectedFile).toHaveBeenCalledWith('/ward/finance/treasury-statements/template', 'Bang-ke-thu-phat-Kho-bac.xlsx', XLSX);

    await fireEvent.press(screen.getByRole('button', { name: 'Chọn tệp bảng kê' }));
    expect(await screen.findByText('Kết quả đối chiếu')).toBeTruthy();
    expect(upload).toHaveBeenCalledWith(expect.objectContaining({ name: 'bk.xlsx' }));
    expect(screen.getByText('Không khớp khoản phạt nào')).toBeTruthy();
    expect(screen.getByText('Không có số quyết định')).toBeTruthy();
    // Only the problem lines are listed.
    expect(screen.queryByText('Đã ghi nhận biên lai')).toBeNull();

    await fireEvent.press(screen.getByText('bang-ke-11.xlsx'));
    expect(await screen.findByText('Đã đối chiếu trước đó')).toBeTruthy();
    expect(screen.getByText('Cô Hoa')).toBeTruthy();
  });

  it('refuses a file that is not an .xlsx', async () => {
    jest.spyOn(wardFinanceApi, 'treasuryAccount').mockResolvedValue({ accountNumber: '7111', accountName: 'KBNN', bankName: null, canEdit: false });
    jest.spyOn(wardFinanceApi, 'treasuryStatements').mockResolvedValue({ uncheckedAcceptedCount: 0, imports: [] });
    (pickFile as jest.Mock).mockResolvedValue({ uri: 'file:///a.pdf', name: 'a.pdf', type: 'application/pdf', size: 900 });
    const upload = jest.spyOn(wardFinanceApi, 'importTreasuryStatement');
    await renderWith(<WardTreasuryScreen />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Chọn tệp bảng kê' }));
    await waitFor(() => expect(pickFile).toHaveBeenCalled());
    expect(upload).not.toHaveBeenCalled();
  });
});

const receipt = (over: Partial<WardReceiptDto>): WardReceiptDto => ({
  invoiceId: 1,
  invoiceNumber: 'HD-0001',
  issuedAt: '2026-12-02T09:07:00Z',
  kind: 'FEE',
  payerName: 'Nguyễn Thị Lan',
  payerPhone: '0905000111',
  slotCode: 'NVL-08',
  description: 'Phí thuê ô kỳ 3',
  amount: 300_000,
  provider: 'PAYOS',
  providerReference: 'PAYOS-778899',
  paymentStatus: 'SUCCESS',
  ...over,
});

describe('lịch sử thu', () => {
  const list = [
    receipt({}),
    receipt({ invoiceId: 2, invoiceNumber: 'HD-0002', kind: 'PENALTY', payerName: 'Trần Văn Đức', slotCode: null, description: 'Tiền phạt QĐ 20', amount: 1_000_000, provider: 'TREASURY', providerReference: 'BL-55' }),
    receipt({ invoiceId: 3, invoiceNumber: 'HD-0003', amount: 300_000, paymentStatus: 'REFUND_REQUIRED' }),
  ];

  it('words references, filters with accents ignored and keeps refunds out of the total', () => {
    expect(referenceLabel('PAYOS', 'PAYOS-778899')).toBe('Mã đơn payOS 778899');
    expect(referenceLabel('TREASURY', 'BL-55')).toBe('Biên lai Kho bạc BL-55');
    expect(referenceLabel('CASH', null)).toBeNull();
    expect(filterReceipts(list, { kind: 'ALL', method: 'ALL', query: 'duc' }).map((r) => r.invoiceId)).toEqual([2]);
    expect(filterReceipts(list, { kind: 'FEE', method: 'PAYOS', query: '' })).toHaveLength(2);
    expect(receiptTotals(list)).toEqual({ count: 3, collected: 1_300_000, returned: 300_000, returnedCount: 1 });
    expect(methodOptions(list)[0]).toEqual({ value: 'PAYOS', label: 'Chuyển khoản VietQR (payOS)', count: 2 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
  });

  it('shows the period, narrows by kind and hands over a receipt as PDF', async () => {
    jest.spyOn(wardReportApi, 'receipts').mockResolvedValue({ from: '2026-12-01', to: '2026-12-06', items: list });
    await renderWith(<WardReceiptsScreen />);

    expect(await screen.findByText('1.300.000 đ')).toBeTruthy();
    expect(screen.getByText('Không tính 300.000 đ của 1 khoản đang hoặc đã hoàn trả cho hộ.')).toBeTruthy();
    expect(screen.getByText('Chờ hoàn tiền')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Tiền phạt' }));
    expect(screen.getByText('Đã thu (theo bộ lọc)')).toBeTruthy();
    expect(screen.queryByText('Nguyễn Thị Lan')).toBeNull();
    const row = screen.getByText('Trần Văn Đức').parent!.parent!.parent!;
    expect(within(row).getByText('Nộp Kho bạc · Biên lai Kho bạc BL-55')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Biên lai PDF' }));
    await waitFor(() => expect(shareProtectedFile).toHaveBeenCalledWith('/ward/reports/receipts/2/pdf', 'HD-0002.pdf', 'application/pdf'));
  });
});

describe('bảng kê nộp ngân sách (TT 74/2022)', () => {
  it('downloads the chosen month, never one still to come', async () => {
    await renderWith(<RemittanceExportCard now={new Date(2026, 0, 15)} />);
    expect(screen.getByRole('button', { name: 'Tháng sau' })).toBeDisabled();

    await fireEvent.press(screen.getByRole('button', { name: 'Tháng trước' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Tải bảng kê tháng 12/2025' }));
    await waitFor(() => expect(shareProtectedFile).toHaveBeenCalledWith('/ward/reports/remittance/export?year=2025&month=12', 'bang-ke-nop-ngan-sach_2025-12.xlsx', XLSX));
  });
});
