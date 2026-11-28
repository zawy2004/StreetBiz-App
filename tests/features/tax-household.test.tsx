import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Alert } from 'react-native';

import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { taxApi, type TaxDeclarationsDto, type TaxEstimateDto, type TaxOverviewDto, type TaxPolicyDto, type TaxProfileDto } from '@/core/api';
import { vendorRegistrationApi } from '@/core/api/vendor-registration-api';
import { RevenueLedgerScreen, shiftMonth } from '@/features/tax/screens/RevenueLedgerScreen';
import { parseCostRatio, TaxEstimateScreen } from '@/features/tax/screens/TaxEstimateScreen';
import { TaxFilingsScreen } from '@/features/tax/screens/TaxFilingsScreen';
import { TaxHomeScreen } from '@/features/tax/screens/TaxHomeScreen';
import { TaxSettingsScreen } from '@/features/tax/screens/TaxSettingsScreen';
import { formatCompactVnd, formatDay, formatPercent, groupDigits, parseDigits, taxYears, todayIso, validTaxCode } from '@/features/tax/tax-format';

const mockPush = jest.fn();
const mockPick = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: (h: string) => mockPush(h), canGoBack: () => true },
  Stack: { Screen: () => null },
}));
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
jest.mock('@/components/forms/FileSourceSheet', () => ({ useFilePicker: () => ({ pick: mockPick, sheet: null }) }));
jest.mock('@/components/common/ProtectedFile', () => ({ shareProtectedFile: jest.fn(async () => undefined) }));
jest.mock('@/components/forms/DateField', () => {
  const { TextInput } = jest.requireActual('react-native');
  return {
    DateField: ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} />,
  };
});
jest.mock('@/components/native/Toggle', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    Toggle: ({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) => (
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} onPress={() => onChange(!value)}>
        <Text>{value ? 'bật' : 'tắt'}</Text>
      </Pressable>
    ),
  };
});

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((c) => c.clear());
  jest.restoreAllMocks();
  mockPush.mockReset();
  mockPick.mockReset();
});
function renderWith(node: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

const policy: TaxPolicyDto = {
  policyId: 1,
  taxYear: 2026,
  versionNo: 2,
  inherited: false,
  legalBasis: 'Luật Thuế TNCN 2025',
  revenueThreshold: 500_000_000,
  eInvoiceThreshold: 1_000_000_000,
  group2Ceiling: 3_000_000_000,
  group3Ceiling: 50_000_000_000,
  pitDeductsThreshold: true,
  pitProfitRateG2: 0.15,
  pitProfitRateG3: 0.17,
  pitProfitRateG4: 0.2,
  annualNoticeMonth: 1,
  annualNoticeDay: 31,
  warnRatio: 0.8,
  note: null,
  createdAt: '2026-01-01T00:00:00Z',
  rates: [
    { code: 'FOOD_SERVICE', name: 'Ăn uống', vatRate: 0.03, pitRate: 0.015, note: null },
    { code: 'OTHER', name: 'Khác', vatRate: 0.02, pitRate: 0.01, note: null },
  ],
};
const profile: TaxProfileDto = { exists: true, taxCode: null, industryCode: 'FOOD_SERVICE', industryName: 'Ăn uống', eInvoiceRegistered: false, shareRevenueWithWard: false, consentUpdatedAt: null };
const overview = (over: Partial<TaxOverviewDto> = {}): TaxOverviewDto => ({
  taxYear: 2026,
  today: '2026-11-29',
  yearEnded: false,
  policy,
  revenue: { online: 300_000_000, recorded: 120_000_000, total: 420_000_000 },
  group: 'G1',
  groupDescription: 'Dưới ngưỡng không chịu thuế',
  level: 'NEAR',
  thresholdRatio: 0.84,
  remainingToThreshold: 80_000_000,
  projection: { enough: true, daysOfData: 200, dailyRate: 1_500_000, projectedRevenue: 520_000_000, projectedGroup: 'G2', projectedLevel: 'OVER', willCross: true, crossingDate: '2026-12-20' },
  obligations: [{ code: 'NOTICE', title: 'Thông báo doanh thu năm', detail: 'Trước 31/01 năm sau', kind: 'TODO', done: false }],
  obligationsOnceOver: [{ code: 'EINV', title: 'Dùng hoá đơn điện tử', detail: 'Khi vượt 1 tỷ', kind: 'INFO', done: null }],
  nextDeadline: { periodType: 'YEAR', periodNo: 1, label: 'Thông báo năm 2026', dueDate: '2027-01-31', daysLeft: 63, status: 'NOT_YET' },
  profile,
  months: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, online: i < 11 ? 25_000_000 : 0, recorded: i < 11 ? 10_000_000 : 0, total: i < 11 ? 35_000_000 : 0 })),
  disclaimer: 'Số liệu chỉ để tham khảo.',
  ...over,
});

describe('tax format and form helpers', () => {
  it('formats days, money and percents the Vietnamese way', () => {
    expect(formatDay('2026-10-18')).toBe('18/10/2026');
    expect(formatCompactVnd(1_500_000_000)).toBe('1,5 tỷ');
    expect(formatCompactVnd(500_000_000)).toBe('500 triệu');
    expect(formatCompactVnd(90_000)).toBe('90.000 đ');
    expect(formatPercent(0.015)).toBe('1,5%');
    expect(groupDigits('001500000')).toBe('1.500.000');
    expect(parseDigits('1.500.000')).toBe(1_500_000);
    expect(parseDigits('')).toBe(0);
    expect(taxYears(new Date('2028-03-01'))).toEqual([2028, 2027, 2026]);
    expect(todayIso(new Date('2026-11-28T18:00:00Z'))).toBe('2026-11-29');
  });

  it('checks a tax code, a cost ratio and moves months', () => {
    expect(validTaxCode('')).toBe(true);
    expect(validTaxCode('0123456789')).toBe(true);
    expect(validTaxCode('0123456789-001')).toBe(true);
    expect(validTaxCode('12345')).toBe(false);
    expect(validTaxCode('abcdefghij')).toBe(false);
    expect(parseCostRatio('')).toEqual({ ratio: undefined });
    expect(parseCostRatio('60')).toEqual({ ratio: 0.6 });
    expect(parseCostRatio('120').error).toBe('Nhập tỷ lệ từ 0 đến 99.');
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
  });
});

describe('tax home', () => {
  it('shows the standing, the forecast, the next date and what to do, and exports', async () => {
    jest.spyOn(taxApi, 'overview').mockResolvedValue(overview());
    await renderWith(<TaxHomeScreen />);

    expect(await screen.findByText(/Còn 80\.000\.000.* nữa là chạm ngưỡng/)).toBeTruthy();
    expect(screen.getByText('Gần ngưỡng')).toBeTruthy();
    expect(screen.getByText('Dự kiến vượt ngưỡng vào 20/12/2026.')).toBeTruthy();
    expect(screen.getByText('Thông báo năm 2026')).toBeTruthy();
    expect(screen.getByText('Thông báo doanh thu năm')).toBeTruthy();
    expect(screen.queryByText('Dùng hoá đơn điện tử')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Nếu doanh thu vượt ngưỡng, bạn còn phải làm gì?' }));
    expect(screen.getByText('Dùng hoá đơn điện tử')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: /^Sổ doanh thu\./ }));
    expect(mockPush).toHaveBeenCalledWith('/vendor/finance/tax/ledger');
    await fireEvent.press(screen.getByRole('button', { name: 'Sổ doanh thu (Excel)' }));
    expect(shareProtectedFile).toHaveBeenCalledWith('/vendor/tax/revenue-book/export?year=2026', 'so-doanh-thu-2026.xlsx', expect.any(String));
  });

  it('says when there is too little data to forecast, and when the threshold is passed', async () => {
    jest.spyOn(taxApi, 'overview').mockResolvedValue(
      overview({ level: 'OVER', revenue: { online: 0, recorded: 600_000_000, total: 600_000_000 }, projection: { ...overview().projection, enough: false, daysOfData: 5 }, nextDeadline: null }),
    );
    await renderWith(<TaxHomeScreen />);
    expect(await screen.findByText(/Đã vượt ngưỡng 500\.000\.000.* khoảng 100\.000\.000/)).toBeTruthy();
    expect(screen.getByText(/hiện có 5 ngày/)).toBeTruthy();
  });
});

describe('revenue book', () => {
  const now = new Date('2026-11-29T03:00:00Z');
  const ledger = {
    year: 2026,
    month: 11,
    totals: { online: 50_000, recorded: 200_000, total: 250_000 },
    days: [
      {
        date: '2026-11-28',
        online: 50_000,
        onlineOrders: 2,
        recorded: 200_000,
        total: 250_000,
        entries: [
          { entryId: 4, date: '2026-11-28', amount: 200_000, channel: 'CASH' as const, note: 'Chợ đêm', createdAt: '', voided: false, voidReason: null },
          { entryId: 3, date: '2026-11-28', amount: 90_000, channel: 'EWALLET' as const, note: null, createdAt: '', voided: true, voidReason: 'Ghi nhầm' },
        ],
      },
    ],
  };

  it('records a sale, voids one with a reason, and moves between months', async () => {
    const read = jest.spyOn(taxApi, 'ledger').mockResolvedValue(ledger);
    const add = jest.spyOn(taxApi, 'addEntry').mockResolvedValue(ledger.days[0]!.entries[0]!);
    const voidEntry = jest.spyOn(taxApi, 'voidEntry').mockResolvedValue({ ...ledger.days[0]!.entries[0]!, voided: true });
    await renderWith(<RevenueLedgerScreen now={now} />);

    expect(await screen.findByText('Chợ đêm', { exact: false })).toBeTruthy();
    expect(screen.getByText('Đã huỷ: Ghi nhầm · không tính vào doanh thu')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tháng sau' })).toBeDisabled();

    await fireEvent.press(screen.getByRole('button', { name: 'Ghi doanh thu' }));
    expect(screen.getByLabelText('Ngày bán').props.value).toBe('2026-11-29');
    expect(screen.getByRole('button', { name: 'Ghi vào sổ' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Số tiền (đồng)'), '20000000000');
    expect(screen.getByText('Một lần ghi tối đa 10 tỷ đồng.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Số tiền (đồng)'), '1.500.000');
    await fireEvent.press(screen.getByRole('tab', { name: 'Chuyển khoản' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi vào sổ' }));
    await waitFor(() => expect(add).toHaveBeenCalledWith({ date: '2026-11-29', amount: 1_500_000, channel: 'BANK_TRANSFER', note: null }));

    await fireEvent.press(await screen.findByRole('button', { name: /Huỷ khoản 200\.000/ }));
    await fireEvent.changeText(screen.getByLabelText('Lý do'), ' Trùng ');
    await fireEvent.press(screen.getByRole('button', { name: 'Huỷ khoản này' }));
    await waitFor(() => expect(voidEntry).toHaveBeenCalledWith(4, 'Trùng'));

    await fireEvent.press(screen.getByRole('button', { name: 'Tháng trước' }));
    await waitFor(() => expect(read).toHaveBeenLastCalledWith(2026, 10));
  });

  it('says when a month has no revenue', async () => {
    jest.spyOn(taxApi, 'ledger').mockResolvedValue({ ...ledger, days: [], totals: { online: 0, recorded: 0, total: 0 } });
    await renderWith(<RevenueLedgerScreen now={now} />);
    expect(await screen.findByText('Tháng này chưa có doanh thu')).toBeTruthy();
  });
});

describe('filings', () => {
  const declarations: TaxDeclarationsDto = {
    taxYear: 2026,
    today: '2026-11-29',
    group: 'G2',
    disclaimer: 'Tham khảo.',
    periods: [
      { periodType: 'QUARTER', periodNo: 3, label: 'Quý 3/2026', start: '2026-07-01', end: '2026-09-30', dueDate: '2026-10-31', status: 'OVERDUE', required: true, canFile: true, systemRevenue: 150_000_000, filing: null },
      {
        periodType: 'QUARTER',
        periodNo: 2,
        label: 'Quý 2/2026',
        start: '2026-04-01',
        end: '2026-06-30',
        dueDate: '2026-07-31',
        status: 'FILED',
        required: true,
        canFile: true,
        systemRevenue: 120_000_000,
        filing: { revenueDeclared: 118_000_000, revenueSystem: 120_000_000, filedOn: '2026-07-20', authorityReference: 'BN-77', receiptUrl: '/files/bn.pdf', note: null, createdAt: '', updatedAt: null },
      },
    ],
  };

  it('confirms a filing with its receipt, and retracts one after asking', async () => {
    jest.spyOn(taxApi, 'declarations').mockResolvedValue(declarations);
    const confirm = jest.spyOn(taxApi, 'confirmFiling').mockResolvedValue(declarations.periods[0]!);
    const retract = jest.spyOn(taxApi, 'retractFiling').mockResolvedValue(undefined);
    jest.spyOn(vendorRegistrationApi, 'uploadEvidenceFile').mockResolvedValue({ fileUrl: '/files/q3.pdf' } as never);
    mockPick.mockResolvedValue({ uri: 'file:///q3.pdf', name: 'q3.pdf', type: 'application/pdf', size: 2000 });
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === 'Gỡ xác nhận')?.onPress?.());
    await renderWith(<TaxFilingsScreen />);

    expect(await screen.findByText('Quá hạn')).toBeTruthy();
    expect(screen.getByText(/StreetBiz tính 120\.000\.000/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận đã nộp' }));
    expect(screen.getByLabelText('Doanh thu bạn đã khai (đồng)').props.value).toBe('150.000.000');
    await fireEvent.changeText(screen.getByLabelText('Mã biên nhận / số tham chiếu'), 'BN-88');
    await fireEvent.press(screen.getByRole('button', { name: 'Chọn tệp' }));
    expect(await screen.findByText('q3.pdf')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Xác nhận đã nộp' }).at(-1)!);
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(2026, 'QUARTER', 3, expect.objectContaining({ revenueDeclared: 150_000_000, authorityReference: 'BN-88', receiptUrl: '/files/q3.pdf' })));

    await fireEvent.press(screen.getByRole('button', { name: 'Gỡ xác nhận' }));
    await waitFor(() => expect(retract).toHaveBeenCalledWith(2026, 'QUARTER', 2));
    await fireEvent.press(screen.getByRole('button', { name: 'Mở biên nhận đã đính kèm' }));
    expect(shareProtectedFile).toHaveBeenCalledWith('/files/bn.pdf', 'bien-nhan-quarter-2');
  });
});

describe('estimate and settings', () => {
  const estimate = (over: Partial<TaxEstimateDto> = {}): TaxEstimateDto => ({
    taxYear: 2026,
    basis: 'ACTUAL',
    revenue: 800_000_000,
    industryCode: 'FOOD_SERVICE',
    industryName: 'Ăn uống',
    group: 'G2',
    groupDescription: 'Vượt ngưỡng',
    taxable: true,
    vatRate: 0.03,
    pitRate: 0.015,
    vat: 24_000_000,
    pitBase: 300_000_000,
    pitOnRevenue: 4_500_000,
    totalOnRevenue: 28_500_000,
    effectiveRate: 0.0356,
    costRatio: 0.6,
    profit: 320_000_000,
    pitProfitRate: 0.15,
    pitOnProfit: 48_000_000,
    totalOnProfit: 72_000_000,
    cheaper: 'REVENUE',
    pitDeductsThreshold: true,
    revenueThreshold: 500_000_000,
    legalBasis: 'Luật Thuế TNCN 2025',
    disclaimer: 'Tham khảo.',
    ...over,
  });

  it('shows both methods and says which owes less; a custom figure is asked for once typed', async () => {
    const ask = jest.spyOn(taxApi, 'estimate').mockResolvedValue(estimate());
    await renderWith(<TaxEstimateScreen />);
    expect(await screen.findByText('Tính theo tỷ lệ trên doanh thu')).toBeTruthy();
    expect(screen.getByText('Tính theo lợi nhuận')).toBeTruthy();
    expect(screen.getByText('tính theo doanh thu')).toBeTruthy();

    await fireEvent.press(screen.getByRole('tab', { name: 'Thử số khác' }));
    expect(screen.getByText('Nhập doanh thu cả năm muốn thử để xem số thuế tham khảo.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Doanh thu cả năm muốn thử (đồng)'), '1200000000');
    await waitFor(() => expect(ask).toHaveBeenLastCalledWith(expect.objectContaining({ revenue: 1_200_000_000, basis: 'ACTUAL' })), { timeout: 3000 });
  });

  it('says an under-threshold household owes nothing, and a too-short forecast', async () => {
    jest.spyOn(taxApi, 'estimate').mockResolvedValue(estimate({ taxable: false }));
    await renderWith(<TaxEstimateScreen />);
    expect(await screen.findByText(/chưa vượt ngưỡng 500\.000\.000/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Dự báo cả năm' }));
    expect(await screen.findByText(/Chưa đủ dữ liệu để dự báo cả năm/, {}, { timeout: 3000 })).toBeTruthy();
  });

  it('saves the tax code, industry, e-invoice and the ward consent', async () => {
    jest.spyOn(taxApi, 'profile').mockResolvedValue(profile);
    jest.spyOn(taxApi, 'overview').mockResolvedValue(overview());
    const save = jest.spyOn(taxApi, 'updateProfile').mockResolvedValue({ ...profile, shareRevenueWithWard: true });
    await renderWith(<TaxSettingsScreen />);

    const button = await screen.findByRole('button', { name: 'Lưu' });
    expect(button).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Mã số thuế'), '123');
    expect(screen.getByText(/Mã số thuế gồm 10 số/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Mã số thuế'), '0123456789');
    await fireEvent.press(screen.getByRole('radio', { name: /^Khác,/ }));
    const switches = screen.getAllByRole('switch');
    await fireEvent.press(switches[0]!);
    await fireEvent.press(switches[1]!);
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ taxCode: '0123456789', industryCode: 'OTHER', eInvoiceRegistered: true, shareRevenueWithWard: true }));
  });
});
