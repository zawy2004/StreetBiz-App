import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import { Alert } from 'react-native';

import { notificationGroup, notificationTarget } from '@/features/notifications/notification-routing';
import type { NotificationItem } from '@/features/notifications/notifications-api';
import {
  vendorSanctionApi,
  type ComplaintTarget,
  type PenaltyRefund,
  type Revocation,
} from '@/features/sanction-complaints/sanction-api';
import { at, deadlineLine, isAccountNumber } from '@/features/sanction-complaints/sanction-view';
import {
  RefundCard,
  VendorComplaintFormScreen,
  VendorRevocationsScreen,
} from '@/features/sanction-complaints/screens/VendorSanctionScreens';
import { captureFields } from '@/features/ward-administration/evidence-photo';
import { basisProblem, recordHref } from '@/features/ward-administration/violation-basis';

const params: { current: Record<string, string> } = { current: {} };
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => params.current,
}));
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
jest.mock('@/components/forms/FileSourceSheet', () => ({ useFilePicker: () => ({ pick: jest.fn(), sheet: null }) }));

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

/** Presses the confirming button of the next native dialog. */
const confirmWith = (label: string) =>
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === label)?.onPress?.());

describe('helpers of the sanction flows', () => {
  it('reads a server instant as UTC with or without its "Z", and words a deadline', () => {
    expect(at('2026-10-09T01:12:00')).toBe('09/10/2026 08:12');
    expect(at('2026-10-09T01:12:00Z')).toBe('09/10/2026 08:12');
    expect(deadlineLine(3, '2026-12-15', false)).toBe('Còn 3 ngày (hạn 15/12/2026)');
    expect(deadlineLine(0, '2026-12-15', false)).toBe('Hạn hôm nay (15/12/2026)');
    expect(deadlineLine(null, '2026-12-15', true)).toBe('Quá hạn từ 15/12/2026');
    expect(isAccountNumber('0123456789')).toBe(true);
    expect(isAccountNumber('0123-456')).toBe(false);
  });

  it('treats a citizen report as a lead: a scan or a written verification is the basis', () => {
    expect(basisProblem({ sourceReportId: 31, scanId: undefined, verificationNote: '' })).toMatch(/chỉ là nguồn tin/);
    expect(basisProblem({ sourceReportId: 31, scanId: 77, verificationNote: '' })).toBeNull();
    expect(basisProblem({ sourceReportId: 31, scanId: undefined, verificationNote: 'ngắn' })).toBe('Biên bản xác minh từ 30 đến 2000 ký tự.');
    expect(basisProblem({ sourceReportId: undefined, scanId: undefined, verificationNote: '' })).toBeNull();
  });

  it('carries what the scan found, the scan and the report into the record form', () => {
    expect(recordHref({ contractId: 9, slotId: 4, vendorId: 11, scanId: 77 }, 31)).toBe(
      '/ward/patrol/violations/new?contractId=9&slotId=4&vendorId=11&scanId=77&sourceReportId=31',
    );
    expect(recordHref({ contractId: null, slotId: null, vendorId: null, scanId: null })).toBe('/ward/patrol/violations/new');
  });

  it('declares a camera shot and where it was taken with the upload', () => {
    expect(
      captureFields({ captureMethod: 'CAMERA', latitude: 16.0544, longitude: 108.2022, accuracyMeters: 7.84, capturedAt: '2026-12-12T02:00:00.000Z' }),
    ).toEqual([
      ['captureMethod', 'CAMERA'],
      ['latitude', '16.0544'],
      ['longitude', '108.2022'],
      ['accuracyMeters', '7.8'],
      ['capturedAt', '2026-12-12T02:00:00.000Z'],
    ]);
    // No fix: the shot still goes, without a position.
    expect(captureFields({ captureMethod: 'CAMERA', capturedAt: '2026-12-12T02:00:00.000Z' })).toEqual([
      ['captureMethod', 'CAMERA'],
      ['capturedAt', '2026-12-12T02:00:00.000Z'],
    ]);
  });
});

describe('notifications of the sanction flows open the household screens', () => {
  const notice = (type: string, entityType: string, entityId: number | null = 41) =>
    ({ id: 1, type, title: 't', body: 'b', entityType, entityId, read: false, sentAt: '2026-12-12T05:00:00Z' }) as NotificationItem;

  it('routes complaints, refunds and revocations', () => {
    expect(notificationTarget(notice('SANCTION_COMPLAINT', 'SanctionComplaint'), 'VENDOR')).toBe('/vendor/finance/complaints/41');
    expect(notificationTarget(notice('PENALTY_REFUND', 'PenaltyRefund'), 'VENDOR')).toBe('/vendor/finance/complaints');
    expect(notificationTarget(notice('PERMIT_REVOCATION', 'PermitRevocation'), 'VENDOR')).toBe('/vendor/slots/revocations');
    expect(notificationGroup('SANCTION_COMPLAINT')).toBe('violations');
  });
});

const target = (over: Partial<ComplaintTarget> = {}): ComplaintTarget => ({
  targetType: 'PENALTY',
  targetId: 7,
  title: 'Phạt lấn chiếm lòng đường',
  decisionNumber: '12/QĐ-XPHC',
  decisionDate: '2026-12-01',
  amount: 1_500_000,
  status: 'PAID',
  lastDayToComplain: '2027-03-01',
  canComplain: true,
  blockedReason: null,
  openComplaintId: null,
  ...over,
});

describe('a complaint against a fine', () => {
  it('asks for a lower fine with the reason and the declaration, then opens the complaint', async () => {
    params.current = { type: 'PENALTY', id: '7' };
    jest.spyOn(vendorSanctionApi, 'targets').mockResolvedValue([target()]);
    const file = jest.spyOn(vendorSanctionApi, 'file').mockResolvedValue({ message: 'Đã gửi đơn', id: 41 });
    await show(<VendorComplaintFormScreen />);

    const send = await screen.findByRole('button', { name: 'Gửi đơn khiếu nại' });
    expect(send).toBeDisabled();
    await fireEvent.press(screen.getByRole('tab', { name: 'Giảm tiền phạt' }));
    await fireEvent.changeText(screen.getByLabelText('Số tiền phạt bạn cho là đúng'), '1500000');
    expect(screen.getByText('Phải nhỏ hơn 1.500.000 đ.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Số tiền phạt bạn cho là đúng'), '750000');
    await fireEvent.changeText(screen.getByLabelText('Lý do và căn cứ khiếu nại'), ' Tôi dọn hàng trước giờ cấm ');
    expect(send).toBeDisabled();

    await fireEvent.press(screen.getByRole('checkbox'));
    await fireEvent.press(send);
    await waitFor(() =>
      expect(file).toHaveBeenCalledWith({
        targetType: 'PENALTY',
        targetId: 7,
        content: 'Tôi dọn hàng trước giờ cấm',
        requestedOutcome: 'AMEND',
        requestedAmount: 750000,
        attachmentUrls: [],
        declaration: true,
      }),
    );
    expect(router.replace).toHaveBeenCalledWith('/vendor/finance/complaints/41');
  });

  it('says why a decision can no longer be complained about', async () => {
    params.current = { type: 'PENALTY', id: '7' };
    jest.spyOn(vendorSanctionApi, 'targets').mockResolvedValue([target({ canComplain: false, blockedReason: 'Đã quá 90 ngày.' })]);
    await show(<VendorComplaintFormScreen />);
    expect(await screen.findByText('Đã quá 90 ngày.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Gửi đơn khiếu nại' })).toBeNull();
  });
});

const refund = (over: Partial<PenaltyRefund> = {}): PenaltyRefund => ({
  refundId: 5,
  penaltyId: 7,
  complaintId: 41,
  penaltyDecisionNumber: '12/QĐ-XPHC',
  basisDecisionNumber: '03/QĐ-GQKN',
  basisDecidedAt: '2026-12-10T03:00:00Z',
  fineAmount: 750_000,
  lateAmount: 0,
  total: 750_000,
  status: 'AWAITING_ACCOUNT',
  statusLabel: 'Chờ hộ gửi tài khoản',
  accountHolder: null,
  accountNumber: null,
  bankName: null,
  accountSubmittedAt: null,
  orderDueOn: null,
  orderNumber: null,
  orderIssuedOn: null,
  treasuryReference: null,
  treasuryRefundedOn: null,
  vendorConfirmedAt: null,
  disputedAt: null,
  disputeNote: null,
  createdAt: '2026-12-10T03:00:00Z',
  vendorName: 'Bánh mì Cô Lan',
  orderOverdue: false,
  nextStep: 'Gửi tài khoản ngân hàng đứng tên chủ hộ.',
  ...over,
});

describe('the Treasury refund of a fine', () => {
  it('takes the household account once, digits only, after a confirmation', async () => {
    confirmWith('Gửi');
    const submit = jest.spyOn(vendorSanctionApi, 'submitRefundAccount').mockResolvedValue({ message: 'Đã gửi tài khoản' });
    await show(<RefundCard refund={refund()} />);

    expect(screen.getByText(/StreetBiz không giữ tiền phạt/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Chủ tài khoản (đứng tên chủ hộ)'), 'NGUYEN THI LAN');
    await fireEvent.changeText(screen.getByLabelText('Số tài khoản'), '0123abc');
    await fireEvent.changeText(screen.getByLabelText('Ngân hàng'), 'Vietcombank');
    expect(screen.getByText('Chỉ gồm chữ số, 6–30 số.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gửi tài khoản' })).toBeDisabled();

    await fireEvent.changeText(screen.getByLabelText('Số tài khoản'), '0123 4567 89');
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi tài khoản' }));
    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith(5, { accountHolder: 'NGUYEN THI LAN', accountNumber: '0123456789', bankName: 'Vietcombank' }),
    );
  });

  it('lets the household say the transfer has not arrived, with what it checked', async () => {
    const dispute = jest.spyOn(vendorSanctionApi, 'disputeRefund').mockResolvedValue({ message: 'Đã báo phường' });
    await show(<RefundCard refund={refund({ status: 'REFUNDED', treasuryReference: 'KB-889', treasuryRefundedOn: '2026-12-12' })} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Chưa nhận được' }));
    expect(screen.getByRole('button', { name: 'Gửi cho phường' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Bạn đã kiểm tra tài khoản ngày nào, thấy gì?'), 'Sao kê 13/12 chưa có');
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi cho phường' }));
    await waitFor(() => expect(dispute).toHaveBeenCalledWith(5, 'Sao kê 13/12 chưa có'));
  });
});

const revocation = (over: Partial<Revocation> = {}): Revocation => ({
  revocationId: 55,
  contractId: 9,
  permitId: 128,
  slotCode: 'A-01',
  vendorName: 'Bánh mì Cô Lan',
  kind: 'VIOLATION',
  kindLabel: 'Do vi phạm điều kiện sử dụng ô',
  grounds: 'Tái phạm lấn chiếm lần 3',
  legalBasis: 'Điều 8 hợp đồng thuê',
  basedOnThreshold: true,
  status: 'NOTICED',
  noticedAt: '2026-12-10T02:00:00Z',
  explanationMethod: 'WRITTEN',
  explanationDueOn: '2026-12-17',
  explanationText: null,
  explainedAt: null,
  decisionNumber: null,
  decidedAt: null,
  signerName: null,
  signerTitle: null,
  decisionReasoning: null,
  effectiveOn: null,
  handoverDueOn: null,
  urgentReason: null,
  settlement: {
    unusedDays: 0,
    rentRefund: 0,
    depositPaid: 2_000_000,
    outstandingFees: 300_000,
    depositRefundEstimate: 1_700_000,
    depositRefundDueOn: null,
    frozen: false,
    notes: ['Tiền thuê kỳ đang dùng không hoàn khi thu hồi do vi phạm.'],
  },
  rentRefundedAt: null,
  rentRefundReference: null,
  closedAt: null,
  closeReason: null,
  restored: null,
  depositRefunded: false,
  decideBlockedReason: null,
  openComplaintId: null,
  nextStep: 'Gửi giải trình trước hạn.',
  ...over,
});

describe('a revocation notice', () => {
  it('shows the deadline and the money, and sends one explanation after a confirmation', async () => {
    confirmWith('Gửi');
    jest.spyOn(vendorSanctionApi, 'revocations').mockResolvedValue([revocation()]);
    const explain = jest.spyOn(vendorSanctionApi, 'explain').mockResolvedValue({ message: 'Đã gửi giải trình' });
    await show(<VendorRevocationsScreen />);

    expect(await screen.findByText(/đến hết ngày 17\/12\/2026/)).toBeTruthy();
    expect(screen.getByText('1.700.000 đ')).toBeTruthy();
    expect(screen.getByText('• Tiền thuê kỳ đang dùng không hoàn khi thu hồi do vi phạm.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gửi giải trình' })).toBeDisabled();

    await fireEvent.changeText(screen.getByLabelText('Ý kiến của bạn về việc thu hồi'), ' Tôi đã thu gọn quầy từ 11/12 ');
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi giải trình' }));
    await waitFor(() => expect(explain).toHaveBeenCalledWith(55, 'Tôi đã thu gọn quầy từ 11/12'));
  });

  it('offers the complaint once the revocation is decided', async () => {
    jest.spyOn(vendorSanctionApi, 'revocations').mockResolvedValue([
      revocation({ status: 'DECIDED', decisionNumber: '15/QĐ-TH', decidedAt: '2026-12-12T03:00:00Z', explainedAt: '2026-12-11T02:00:00Z', explanationText: 'Xin xem xét' }),
    ]);
    await show(<VendorRevocationsScreen />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Khiếu nại quyết định thu hồi (trong 90 ngày)' }));
    expect(router.push).toHaveBeenCalledWith('/vendor/finance/complaints/new?type=REVOCATION&id=55');
    expect(screen.queryByLabelText('Ý kiến của bạn về việc thu hồi')).toBeNull();
  });
});
