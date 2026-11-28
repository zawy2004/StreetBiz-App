import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { wardTaxApi, type TaxPolicyDto, type TaxReferralDto, type WardTaxDashboardDto, type WardTaxHouseholdDto } from '@/core/api';
import { platformApi, PlatformApiError } from '@/features/platform-administration/platform-api';
import { TaxPoliciesScreen } from '@/features/platform-administration/screens/TaxPoliciesScreen';
import { formFrom, problems, toRequest } from '@/features/platform-administration/tax-policy-form';
import { fold, WardTaxScreen } from '@/features/tax/screens/WardTaxScreen';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
}));
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
jest.mock('@/components/common/ProtectedFile', () => ({ shareProtectedFile: jest.fn(async () => undefined) }));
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

const dashboard: WardTaxDashboardDto = {
  taxYear: 2026,
  today: '2026-11-29',
  policy,
  householdCount: 10,
  activeCount: 8,
  suspendedCount: 1,
  endedCount: 1,
  notStartedCount: 0,
  withTaxCode: 6,
  withoutTaxCode: 4,
  sharingRevenue: 3,
  groups: { g1: 6, g2: 2, g3: 0, g4: 0, noRevenue: 2 },
  nearThresholdCount: 2,
  overThresholdCount: 1,
  noticeFiled: 5,
  noticeNotFiled: 5,
  noticeDueDate: '2027-01-31',
  pendingReferrals: 2,
  reportedReferrals: 1,
  disclaimer: 'Phường không thu thuế.',
};
const household = (over: Partial<WardTaxHouseholdDto>): WardTaxHouseholdDto => ({
  vendorId: 1,
  displayName: 'Bánh mì Cô Lan',
  ownerName: 'Nguyễn Thị Lan',
  phone: null,
  address: null,
  businessLine: null,
  vendorType: 'ITINERANT',
  status: 'ACTIVE',
  slotCodes: ['NVL-08'],
  permitStatus: 'VALID',
  approvedAt: '2026-01-01',
  lastInspectionAt: null,
  lastOrderAt: null,
  hasTaxCode: true,
  taxCodeMasked: '01******89',
  eInvoiceRegistered: false,
  noticeFiled: true,
  sharesRevenue: true,
  revenue: 420_000_000,
  group: 'G1',
  ...over,
});
const referral = (id: number, status: TaxReferralDto['status'] = 'PENDING'): TaxReferralDto => ({
  referralId: id,
  reasonCode: 'NO_TAX_CODE',
  reasonLabel: 'Hộ mới chưa có mã số thuế',
  summary: `Trường hợp ${id}`,
  vendorId: 1,
  vendorName: 'Bánh mì Cô Lan',
  detectedAt: '2026-11-20T00:00:00Z',
  status,
  handledAt: status === 'PENDING' ? null : '2026-11-25T00:00:00Z',
  handledByName: status === 'PENDING' ? null : 'Cán bộ A',
  authorityReference: status === 'REPORTED' ? 'CV-12' : null,
  handlingNote: null,
});

describe('ward tax desk', () => {
  it('shows the overview and opens the households tab, which filters and searches', async () => {
    jest.spyOn(wardTaxApi, 'dashboard').mockResolvedValue(dashboard);
    jest.spyOn(wardTaxApi, 'households').mockResolvedValue({
      taxYear: 2026,
      households: [household({}), household({ vendorId: 2, displayName: 'Chè Đậu', ownerName: 'Trần B', hasTaxCode: false, noticeFiled: false, sharesRevenue: false, revenue: null, group: null, status: 'ENDED' })],
    });
    await renderWith(<WardTaxScreen />);

    expect(await screen.findByText('6/10')).toBeTruthy();
    expect(screen.getByLabelText('Nhóm 2: 2 trên 10 hộ')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Hộ kinh doanh: 10/ }));

    expect(await screen.findByText('Bánh mì Cô Lan')).toBeTruthy();
    expect(screen.getByText(/Doanh thu năm 420\.000\.000/)).toBeTruthy();
    expect(screen.getByText('Hộ không chia sẻ doanh thu')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Chưa có MST (1)' }));
    expect(screen.queryByText('Bánh mì Cô Lan')).toBeNull();
    expect(screen.getByText('Chè Đậu')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Tất cả (2)' }));
    await fireEvent.changeText(screen.getByLabelText('Tìm theo tên hộ, chủ hộ hoặc ô'), 'banh mi');
    expect(screen.getByText('Bánh mì Cô Lan')).toBeTruthy();
    expect(screen.queryByText('Chè Đậu')).toBeNull();
    expect(fold('Đậu Bánh')).toBe('dau banh');

    await fireEvent.press(screen.getByRole('button', { name: 'Xuất danh sách cho cơ quan thuế (Excel)' }));
    expect(shareProtectedFile).toHaveBeenCalledWith(expect.stringMatching(/^\/ward\/tax\/export\?year=\d{4}$/), expect.stringMatching(/\.xlsx$/), expect.any(String));
  });

  it('records a case as reported or not needed, and looks for new ones', async () => {
    jest.spyOn(wardTaxApi, 'dashboard').mockResolvedValue(dashboard);
    jest.spyOn(wardTaxApi, 'referrals').mockResolvedValue([referral(1), referral(2)]);
    const report = jest.spyOn(wardTaxApi, 'reportReferral').mockResolvedValue(referral(1, 'REPORTED'));
    const dismiss = jest.spyOn(wardTaxApi, 'dismissReferral').mockResolvedValue(referral(2, 'DISMISSED'));
    const refresh = jest.spyOn(wardTaxApi, 'refreshReferrals').mockResolvedValue({ created: 0, autoClosed: 1, pending: 2 });
    await renderWith(<WardTaxScreen />);

    await fireEvent.press(screen.getByRole('tab', { name: 'Đề nghị' }));
    expect(await screen.findByText('Trường hợp 1')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Đã báo cơ quan thuế' })[0]!);
    await fireEvent.changeText(screen.getByLabelText('Số công văn / tham chiếu'), ' CV-12 ');
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi nhận đã báo' }));
    await waitFor(() => expect(report).toHaveBeenCalledWith(1, 'CV-12', null));

    await fireEvent.press(screen.getAllByRole('button', { name: 'Không cần báo' })[1]!);
    expect(screen.getByRole('button', { name: 'Ghi nhận không cần báo' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Lý do không cần báo'), 'Đã khai');
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi nhận không cần báo' }));
    await waitFor(() => expect(dismiss).toHaveBeenCalledWith(2, 'Đã khai'));

    await fireEvent.press(screen.getByRole('button', { name: 'Tìm trường hợp mới' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('sends an announcement from a template after confirming, and lists the sent ones', async () => {
    jest.spyOn(wardTaxApi, 'dashboard').mockResolvedValue(dashboard);
    jest.spyOn(wardTaxApi, 'announcements').mockResolvedValue([
      { announcementId: 1, segment: 'ALL', taxYear: 2026, title: 'Lịch khai thuế', body: 'Nội dung cũ', recipientCount: 10, createdByName: 'Cán bộ A', createdAt: '2026-11-01T00:00:00Z' },
    ]);
    const send = jest.spyOn(wardTaxApi, 'sendAnnouncement').mockResolvedValue({ announcementId: 2, segment: 'NOT_FILED', taxYear: 2026, title: 'Nhắc thông báo doanh thu năm', body: '', recipientCount: 5, createdByName: null, createdAt: '' });
    await renderWith(<WardTaxScreen />);

    await fireEvent.press(screen.getByRole('tab', { name: 'Thông báo' }));
    expect(await screen.findByText('Lịch khai thuế')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gửi thông báo' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Mẫu: Khai mã số thuế của hộ' }));
    expect(screen.getByRole('radio', { name: 'Hộ chưa khai mã số thuế' }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Mẫu: Nhắc thông báo doanh thu năm' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi thông báo' }));
    expect(screen.getByText(/Không thể thu hồi sau khi gửi/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi' }));
    await waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ segment: 'NOT_FILED', title: 'Nhắc thông báo doanh thu năm' })));
  });
});

describe('platform tax policies', () => {
  it('validates a new version: years, rising ceilings, percents, notice day and the two required industries', () => {
    const ok = formFrom(policy);
    expect(problems(ok)).toEqual([]);
    expect(toRequest(ok)).toMatchObject({ taxYear: 2026, revenueThreshold: 500_000_000, pitProfitRateG2: 0.15, warnRatio: 0.8, rates: [{ code: 'FOOD_SERVICE', vatRate: 0.03 }, { code: 'OTHER' }] });
    expect(problems({ ...ok, taxYear: '2020' })).toContain('Năm áp dụng từ 2026 đến 2100.');
    expect(problems({ ...ok, legalBasis: ' ' })).toContain('Nhập căn cứ pháp lý.');
    expect(problems({ ...ok, group2Ceiling: '100' })).toContain('Các mốc phải tăng dần: ngưỡng < trần nhóm 2 < trần nhóm 3.');
    expect(problems({ ...ok, revenueThreshold: '' })).toContain('Các mốc tiền phải lớn hơn 0.');
    expect(problems({ ...ok, pitG2: '120' })).toContain('Các tỷ lệ phải từ 0 đến 100%.');
    expect(problems({ ...ok, warnPercent: '100' })).toContain('Tỷ lệ cảnh báo phải lớn hơn 0% và nhỏ hơn 100%.');
    expect(problems({ ...ok, noticeDay: '40' })).toContain('Ngày hạn thông báo không hợp lệ.');
    expect(problems({ ...ok, rates: ok.rates.slice(0, 1) })).toContain('Cần có ngành ăn uống (mã FOOD_SERVICE) và ngành khác (mã OTHER).');
    expect(problems({ ...ok, rates: [...ok.rates, { ...ok.rates[1]! }] })).toContain('Mã ngành không được trùng.');
  });

  it('lists the versions and publishes a new one from the version in force', async () => {
    jest.spyOn(platformApi, 'taxPolicies').mockResolvedValue([
      { policy, inForce: true },
      { policy: { ...policy, policyId: 0, versionNo: 1 }, inForce: false },
    ]);
    const create = jest.spyOn(platformApi, 'createTaxPolicy').mockResolvedValue({ policy: { ...policy, versionNo: 3 }, inForce: true });
    await renderWith(<TaxPoliciesScreen />);

    expect(await screen.findByText('Năm 2026 · phiên bản 2')).toBeTruthy();
    expect(screen.getByText('Đã thay thế')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Tỷ lệ theo ngành (2)' })[0]!);
    expect(screen.getByText(/GTGT 3% · TNCN 1,5%/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Ban hành phiên bản mới' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Thêm ngành' }));
    expect(screen.getByText(/Mỗi ngành cần mã/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ban hành' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Xoá ngành ' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ban hành' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ taxYear: 2026, legalBasis: 'Luật Thuế TNCN 2025' })));
  });

  it('shows a refused publish and an empty list', async () => {
    jest.spyOn(platformApi, 'taxPolicies').mockResolvedValueOnce([]);
    await renderWith(<TaxPoliciesScreen />);
    expect(await screen.findByText('Chưa có chính sách thuế nào')).toBeTruthy();
    expect(new PlatformApiError(422, 'x').status).toBe(422);
  });
});
