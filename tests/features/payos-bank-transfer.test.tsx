import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Linking } from 'react-native';

import { BankTransferPanel, safeCheckoutUrl } from '@/components/payment/BankTransferPanel';
import { financeApi, type BankTransferDto, type FeeItemDetailDto } from '@/core/api';
import { FeePaymentScreen } from '@/features/fee-schedules/screens/PaymentScreens';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: '21' }),
}));
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
jest.mock('react-native-qrcode-svg', () => {
  const { Text } = jest.requireActual('react-native');
  return function MockQr({ value }: { value: string }) {
    return <Text>{`QR:${value}`}</Text>;
  };
});

const transfer: BankTransferDto = {
  bankName: 'Vietcombank',
  accountNumber: '0123456789',
  accountName: 'UBND PHUONG HAI CHAU',
  amount: 300_000,
  transferContent: 'SBF21',
  qrContent: '000201010212...',
  checkoutUrl: 'https://pay.payos.vn/web/abc',
};

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((c) => c.clear());
  jest.restoreAllMocks();
  jest.useRealTimers();
});
function renderWith(node: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

describe('VietQR panel', () => {
  it('draws the QR and the details, and opens only an https payment page', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockImplementation(async () => undefined);
    const onCheck = jest.fn();
    await render(<BankTransferPanel transfer={transfer} onCheck={onCheck} />);

    expect(screen.getByText('QR:000201010212...')).toBeTruthy();
    expect(screen.getByLabelText(/Mã VietQR chuyển 300\.000/)).toBeTruthy();
    expect(screen.getAllByText('SBF21').length).toBeGreaterThan(0);
    expect(screen.getByText('UBND PHUONG HAI CHAU')).toBeTruthy();
    await fireEvent.press(screen.getByRole('link', { name: 'Mở trang thanh toán' }));
    expect(open).toHaveBeenCalledWith('https://pay.payos.vn/web/abc');
    await fireEvent.press(screen.getByRole('button', { name: 'Tôi đã chuyển khoản, kiểm tra ngay' }));
    expect(onCheck).toHaveBeenCalled();

    expect(safeCheckoutUrl('javascript:alert(1)')).toBeNull();
    expect(safeCheckoutUrl('http://pay.example')).toBeNull();
    expect(safeCheckoutUrl('not a url')).toBeNull();
    expect(safeCheckoutUrl(null)).toBeNull();
  });

  it('falls back to the details when there is no QR', async () => {
    await render(<BankTransferPanel transfer={{ ...transfer, qrContent: null, checkoutUrl: null }} onCheck={jest.fn()} />);
    expect(screen.getByText(/Không hiển thị được mã QR/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Mở trang thanh toán' })).toBeNull();
  });
});

describe('paying a rental fee by bank transfer', () => {
  // A transfer left waiting by an earlier case is "settled" when the screen asks again.
  beforeEach(() => jest.spyOn(financeApi, 'bankTransfer').mockRejectedValue(new Error('settled')));
  const detail = (status = 'PENDING'): FeeItemDetailDto => ({
    item: { feeItemId: 21, ordinal: 2, ofCount: 3, periodLabel: 'Tháng 12/2026', dueDate: '2026-12-05', amount: 300_000, itemStatus: status, paidAt: null, invoiceId: null, invoiceNumber: null, daysOverdue: null, daysUntilDue: 6 },
    contract: { contractId: 4, slotCode: 'NVL-08', zoneName: 'Nguyễn Văn Linh', wardName: 'Hải Châu', address: null, startDate: '2026-10-01', endDate: '2026-12-31', contractStatus: 'ACTIVE', totalAmount: 900_000, paidAmount: 300_000, outstandingAmount: 600_000, instalmentCount: 3, paidCount: 1, overdueCount: 0, nextDue: null },
  });

  it('offers the ward’s own account, shows its VietQR, and turns into the receipt once the money is in', async () => {
    jest.useFakeTimers();
    const feeItem = jest.spyOn(financeApi, 'feeItem').mockResolvedValue(detail());
    jest.spyOn(financeApi, 'feePaymentOptions').mockResolvedValue({
      mode: 'LIVE',
      providers: ['PAYOS', 'MOMO'],
      message: '',
      payee: { name: 'UBND phường Hải Châu', bankName: 'Vietcombank', accountNumberMasked: '****6789', accountName: null },
    });
    const checkout = jest.spyOn(financeApi, 'payFeeCheckout').mockResolvedValue({ transactionId: 88, purpose: 'RENTAL_FEE', referenceId: 21, provider: 'PAYOS', amount: 300_000, paymentUrl: 'https://pay.payos.vn/web/abc', bankTransfer: transfer });
    const sync = jest.spyOn(financeApi, 'syncPayment').mockResolvedValueOnce({ transactionId: 88, status: 'PENDING' }).mockResolvedValueOnce({ transactionId: 88, status: 'SUCCESS' });
    await renderWith(<FeePaymentScreen />);

    expect(await screen.findByText('Chuyển thẳng vào tài khoản của UBND phường Hải Châu')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Thanh toán' }));
    expect(await screen.findByText('Chuyển khoản qua VietQR')).toBeTruthy();
    expect(checkout.mock.calls[0]![1]).toBe('PAYOS');
    expect(screen.queryByRole('button', { name: 'Thanh toán' })).toBeNull();

    // First check: still waiting. The next tick finds the money in.
    feeItem.mockResolvedValue({ ...detail('PAID'), item: { ...detail('PAID').item, paidAt: '2026-11-29T03:00:00Z', invoiceId: 5, invoiceNumber: 'HD-5' } });
    await act(async () => {
      jest.advanceTimersByTime(5_000);
    });
    await act(async () => {
      jest.advanceTimersByTime(5_000);
    });
    await waitFor(() => expect(sync).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Thanh toán thành công')).toBeTruthy();
  });

  it('closes a transfer that expired, and lets the vendor pick another method', async () => {
    jest.spyOn(financeApi, 'feeItem').mockResolvedValue(detail());
    jest.spyOn(financeApi, 'feePaymentOptions').mockResolvedValue({ mode: 'LIVE', providers: ['PAYOS', 'MOMO'], message: '', payee: null });
    jest.spyOn(financeApi, 'payFeeCheckout').mockResolvedValue({ transactionId: 89, purpose: 'RENTAL_FEE', referenceId: 21, provider: 'PAYOS', amount: 300_000, paymentUrl: 'x', bankTransfer: transfer });
    jest.spyOn(financeApi, 'syncPayment').mockResolvedValue({ transactionId: 89, status: 'FAILED' });
    await renderWith(<FeePaymentScreen />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Thanh toán' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Tôi đã chuyển khoản, kiểm tra ngay' }));
    expect(await screen.findByText(/Khoản chuyển khoản này đã bị đóng/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thanh toán' })).toBeTruthy();
  });

  it('says when the ward takes no online payment for this fee', async () => {
    jest.spyOn(financeApi, 'feeItem').mockResolvedValue(detail());
    jest.spyOn(financeApi, 'feePaymentOptions').mockResolvedValue({ mode: 'UNAVAILABLE', providers: [], message: 'Phường chưa kết nối tài khoản nhận tiền.', payee: null });
    await renderWith(<FeePaymentScreen />);
    expect(await screen.findByText('Phường chưa kết nối tài khoản nhận tiền.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thanh toán' })).toBeNull();
  });
});
