import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement, ReactNode } from 'react';

import { accountEmailApi, ApiError, commerceApi, refundApi, vendorRegistrationApi, type AccountEmail, type OrderRefund, type ReviewSummary } from '@/core/api';
import { EmailNotificationsScreen } from '@/features/account-management/EmailNotificationsScreen';
import { ReviewSummaryCard } from '@/features/buyer-discovery/components/ReviewSummaryCard';
import { CustomerRefundCard, RefundDueBanner, VendorRefundsScreen } from '@/features/orders/screens/RefundScreens';
import { ContentReportScreen } from '@/features/vendor-reports/screens/ContentReportScreen';
import { useAuthStore, type AppUser } from '@/store/auth-store';

let mockParams: Record<string, string> = {};
const mockPick = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@react-native-community/netinfo', () => jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('@/components/forms/FileSourceSheet', () => ({ useFilePicker: () => ({ pick: mockPick, sheet: null }) }));
// The native sheet does not pass presses through in tests: a plain view, shown only while open.
jest.mock('@/components/common/Sheet', () => ({
  Sheet: ({ visible, title, children, footer }: { visible: boolean; title: string; children: ReactNode; footer?: ReactNode }) => {
    const { Text, View } = jest.requireActual('react-native');
    return visible ? (
      <View>
        <Text>{title}</Text>
        {children}
        {footer}
      </View>
    ) : null;
  },
}));
jest.mock('@/components/common/ProtectedFile', () => {
  const { Text } = jest.requireActual('react-native');
  return { ProtectedFileTile: ({ label }: { label: string }) => <Text>{label}</Text>, shareProtectedFile: jest.fn() };
});

const buyer: AppUser = { id: '201', fullName: 'Lê Văn Khách', phone: '0905000201', role_code: 'CUSTOMER', account_status: 'ACTIVE' };

const refund: OrderRefund = {
  refundId: 7,
  orderId: 55,
  orderCode: 'SB0055',
  storefrontId: 1,
  storefrontName: 'Xôi Cô Lan',
  customerName: 'Lê Văn Khách',
  amount: 45_000,
  reason: 'ORDER_REJECTED',
  provider: 'PAYOS',
  status: 'PENDING',
  requestedAt: '2026-12-01T02:00:00Z',
  dueAt: '2026-12-04T02:00:00Z',
  overdue: true,
  completedAt: null,
  reference: null,
  proofUrl: null,
  customerConfirmedAt: null,
  disputedAt: null,
  disputeNote: null,
  paymentCode: 'SB0055',
  payer: { bankName: 'MB Bank', accountNumber: '0123456789', accountName: 'LE VAN KHACH' },
  canComplete: true,
  canAnswer: false,
  answerDeadline: null,
};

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
beforeEach(() => {
  mockParams = {};
  (router.back as jest.Mock).mockReset();
  (router.push as jest.Mock).mockReset();
  useAuthStore.setState({ user: buyer });
});

describe('payOS refunds the stall owes', () => {
  it('warns on the home when a refund is overdue and opens the refunds page', async () => {
    jest.spyOn(refundApi, 'listForVendor').mockResolvedValue({ pendingCount: 2, overdueCount: 1, items: [refund] });
    await renderWith(<RefundDueBanner />);
    await fireEvent.press(await screen.findByText(/1 khoản hoàn tiền quá hạn/, {}, { timeout: 15000 }));
    expect(router.push).toHaveBeenCalledWith('/vendor/orders/refunds');
  });

  it('shows nothing when the stall owes no refund', async () => {
    const list = jest.spyOn(refundApi, 'listForVendor').mockResolvedValue({ pendingCount: 0, overdueCount: 0, items: [] });
    await renderWith(<RefundDueBanner />);
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(screen.queryByText(/hoàn tiền/)).toBeNull();
  });

  it('lists the payer account and records the transfer with its bank reference and proof', async () => {
    jest.spyOn(refundApi, 'listForVendor').mockResolvedValue({ pendingCount: 1, overdueCount: 1, items: [refund] });
    const complete = jest.spyOn(refundApi, 'complete').mockResolvedValue({ ...refund, status: 'SUCCESS' });
    jest.spyOn(vendorRegistrationApi, 'uploadEvidenceFile').mockResolvedValue({ fileUrl: '/api/uploads/evidence/1/ck.jpg' } as never);
    mockPick.mockResolvedValue({ uri: 'file:///ck.jpg', name: 'ck.jpg', type: 'image/jpeg', size: 1000 });
    await renderWith(<VendorRefundsScreen />);

    expect(await screen.findByText('0123456789', {}, { timeout: 15000 })).toBeTruthy();
    expect(screen.getByText('1 khoản quá hạn')).toBeTruthy();
    expect(screen.getByText('Quá hạn')).toBeTruthy();

    await fireEvent.press(screen.getByText('Ghi nhận đã chuyển trả'));
    await fireEvent.press(screen.getByText('Thêm ảnh giao dịch (không bắt buộc)'));
    expect(await screen.findByText('Ảnh giao dịch')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Mã giao dịch ngân hàng'), ' FT2412 ');
    await fireEvent.press(screen.getByText('Ghi nhận'));
    await waitFor(() =>
      expect(complete).toHaveBeenCalledWith(7, { reference: 'FT2412', proofUrl: '/api/uploads/evidence/1/ck.jpg', note: null }),
    );
  });
});

describe('the buyer follows a payOS refund', () => {
  const sent: OrderRefund = { ...refund, status: 'SUCCESS', overdue: false, reference: 'FT2412', completedAt: '2026-12-02T03:00:00Z', canComplete: false, canAnswer: true, answerDeadline: '2026-12-09T03:00:00Z' };

  it('confirms the money arrived', async () => {
    jest.spyOn(refundApi, 'forOrder').mockResolvedValue(sent);
    const answer = jest.spyOn(refundApi, 'answer').mockResolvedValue({ ...sent, customerConfirmedAt: '2026-12-02T04:00:00Z', canAnswer: false });
    await renderWith(<CustomerRefundCard orderId={55} />);
    expect(await screen.findByText('FT2412', {}, { timeout: 15000 })).toBeTruthy();
    await fireEvent.press(screen.getByText('Đã nhận lại tiền'));
    await waitFor(() => expect(answer).toHaveBeenCalledWith(55, true, null));
    expect(await screen.findByText('Bạn đã nhận lại tiền')).toBeTruthy();
  });

  it('says it did not arrive only with a note of what was checked', async () => {
    jest.spyOn(refundApi, 'forOrder').mockResolvedValue(sent);
    const answer = jest.spyOn(refundApi, 'answer').mockResolvedValue({ ...sent, status: 'PENDING', disputedAt: '2026-12-02T04:00:00Z', disputeNote: 'MB …1234', canAnswer: false });
    await renderWith(<CustomerRefundCard orderId={55} />);
    await fireEvent.press(await screen.findByText('Chưa nhận được', {}, { timeout: 15000 }));
    await fireEvent.press(screen.getByText('Gửi'));
    expect(answer).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Bạn đã kiểm tra tài khoản nào?'), ' MB …1234 ');
    await fireEvent.press(screen.getByText('Gửi'));
    await waitFor(() => expect(answer).toHaveBeenCalledWith(55, false, 'MB …1234'));
  });

  it('leaves wallet refunds to the order status', async () => {
    const forOrder = jest.spyOn(refundApi, 'forOrder').mockResolvedValue({ ...refund, provider: 'MOMO' });
    await renderWith(<CustomerRefundCard orderId={55} />);
    await waitFor(() => expect(forOrder).toHaveBeenCalled());
    expect(screen.queryByText('Tiền hoàn')).toBeNull();
  });
});

describe('reporting a stall or dish to the moderators', () => {
  it('asks a reason, needs words for "other", and sends the report', async () => {
    mockParams = { contentType: 'MENU_ITEM', targetId: '3', name: 'Xôi gà' };
    const report = jest.spyOn(commerceApi, 'reportMenuItem').mockResolvedValue({ reportId: 1, status: 'PENDING' });
    await renderWith(<ContentReportScreen />);

    expect(screen.getByText('Xôi gà')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Lý do khác' }));
    expect(screen.getByText('Hãy mô tả lý do, tối thiểu 10 ký tự.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Mô tả lý do (bắt buộc)'), 'Ảnh không đúng món đang bán');
    await fireEvent.press(screen.getByText('Gửi báo cáo'));
    await waitFor(() => expect(report).toHaveBeenCalledWith(3, { reasonCode: 'OTHER', detail: 'Ảnh không đúng món đang bán' }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });

  it('explains a repeated report', async () => {
    mockParams = { contentType: 'STOREFRONT', targetId: '1', name: 'Xôi Cô Lan' };
    jest.spyOn(commerceApi, 'reportStorefront').mockRejectedValue(new ApiError('conflict', 409, 'dup'));
    await renderWith(<ContentReportScreen />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Hàng giả, gian lận' }));
    await fireEvent.press(screen.getByText('Gửi báo cáo'));
    expect(await screen.findByText('Bạn đã báo cáo nội dung này, báo cáo đang được xem xét.')).toBeTruthy();
  });

  it('asks a guest to sign in first', async () => {
    useAuthStore.setState({ user: null });
    mockParams = { contentType: 'STOREFRONT', targetId: '1', name: 'Xôi Cô Lan' };
    await renderWith(<ContentReportScreen />);
    expect(screen.getByText('Đăng nhập để báo cáo')).toBeTruthy();
  });
});

describe('AI review summary on the stall', () => {
  const summary: ReviewSummary = {
    available: true,
    reason: null,
    reviewCount: 12,
    requiredCount: 5,
    summary: 'Xôi dẻo, gà nhiều.',
    positives: ['Phần ăn đầy đặn'],
    negatives: ['Giờ trưa phải chờ'],
    generatedAt: '2026-12-01T00:00:00Z',
    disclaimer: '',
  };

  it('shows what reviewers say when there is a summary', async () => {
    jest.spyOn(commerceApi, 'reviewSummary').mockResolvedValue(summary);
    await renderWith(<ReviewSummaryCard storefrontId={1} />);
    expect(await screen.findByText('Xôi dẻo, gà nhiều.', {}, { timeout: 15000 })).toBeTruthy();
    expect(screen.getByText('Phần ăn đầy đặn')).toBeTruthy();
    expect(screen.getByText(/AI tóm tắt từ 12 đánh giá/)).toBeTruthy();
  });

  it('takes no room without enough reviews', async () => {
    const get = jest.spyOn(commerceApi, 'reviewSummary').mockResolvedValue({ ...summary, available: false, reason: 'NOT_ENOUGH_REVIEWS', summary: null });
    await renderWith(<ReviewSummaryCard storefrontId={1} />);
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.queryByText('Khách nói gì về quán')).toBeNull();
  });
});

describe('email for notifications', () => {
  const empty: AccountEmail = { email: null, verified: false, pendingEmail: null, codeExpiresAtUtc: null, notificationsEnabled: true };

  it('sends a code to the address, then verifies it', async () => {
    jest.spyOn(accountEmailApi, 'get').mockResolvedValue(empty);
    const requestCode = jest.spyOn(accountEmailApi, 'requestCode').mockResolvedValue({ ...empty, pendingEmail: 'lan@gmail.com', codeExpiresAtUtc: '2026-12-06T05:00:00Z' });
    const verify = jest.spyOn(accountEmailApi, 'verify').mockResolvedValue({ ...empty, email: 'lan@gmail.com', verified: true });
    await renderWith(<EmailNotificationsScreen />);

    await fireEvent.changeText(await screen.findByLabelText('Địa chỉ email', {}, { timeout: 15000 }), 'lan@');
    await fireEvent.press(screen.getByText('Gửi mã xác thực'));
    expect(screen.getByText('Email không hợp lệ.')).toBeTruthy();
    expect(requestCode).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Địa chỉ email'), ' Lan@Gmail.com ');
    await fireEvent.press(screen.getByText('Gửi mã xác thực'));
    await waitFor(() => expect(requestCode).toHaveBeenCalledWith('lan@gmail.com'));

    await fireEvent.changeText(await screen.findByLabelText('Mã xác thực 6 số'), '123456');
    await waitFor(() => expect(verify).toHaveBeenCalledWith('123456'));
    expect(await screen.findByText('Đã xác thực')).toBeTruthy();
    expect(screen.getByLabelText('Nhận thông báo qua email')).toBeTruthy();
  });

  it('turns the notifications off', async () => {
    const verified = { ...empty, email: 'lan@gmail.com', verified: true };
    jest.spyOn(accountEmailApi, 'get').mockResolvedValue(verified);
    const toggle = jest.spyOn(accountEmailApi, 'setNotifications').mockResolvedValue({ ...verified, notificationsEnabled: false });
    await renderWith(<EmailNotificationsScreen />);
    await fireEvent(await screen.findByLabelText('Nhận thông báo qua email', {}, { timeout: 15000 }), 'valueChange', false);
    await waitFor(() => expect(toggle).toHaveBeenCalledWith(false));
  });
});
