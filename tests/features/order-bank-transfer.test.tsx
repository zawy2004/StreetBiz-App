import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { commerceApi } from '@/core/api';
import { OrderPaymentScreen } from '@/features/cart/screens/CheckoutScreens';
import { orderApi } from '@/features/orders/api/orderApi';
import type { Order } from '@/features/orders/types/order.types';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ orderId: '31' }),
}));
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
// No live order channel under Jest: the screen falls back to polling and its own checks.
jest.mock('@/features/orders/realtime/useOrderRealtime', () => ({ useOrderRealtime: () => false }));
jest.mock('react-native-qrcode-svg', () => {
  const { Text } = jest.requireActual('react-native');
  return function MockQr({ value }: { value: string }) {
    return <Text>{`QR:${value}`}</Text>;
  };
});

const order = (status: Order['orderStatus']): Order => ({
  orderId: 31,
  orderCode: 'DH0031',
  orderStatus: status,
  storefront: { storefrontId: 2, storefrontName: 'Bánh mì Cô Lan' },
  items: [],
  subtotalAmount: 50_000,
  totalAmount: 50_000,
  paymentProvider: 'PAYOS',
  paymentStatus: status === 'PLACED' ? 'SUCCESS' : 'PENDING',
  createdAt: '2026-11-29T02:00:00Z',
  statusHistory: [],
});

afterEach(() => jest.restoreAllMocks());

it('shows the order’s VietQR while the transfer is awaited, and the success once the money is in', async () => {
  jest.spyOn(commerceApi, 'paymentOptions').mockResolvedValue({ mode: 'LIVE', providers: ['PAYOS'], message: '', payee: null });
  jest.spyOn(orderApi, 'customerOrder').mockResolvedValue(order('PENDING_PAYMENT'));
  const qr = jest.spyOn(orderApi, 'bankTransfer').mockResolvedValue({ bankName: 'ACB', accountNumber: '999', accountName: 'CO LAN', amount: 50_000, transferContent: 'SBO31', qrContent: 'vietqr-31', checkoutUrl: null });
  const sync = jest.spyOn(orderApi, 'syncPayment').mockResolvedValueOnce(order('PENDING_PAYMENT')).mockResolvedValueOnce(order('PLACED'));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  await render(
    <QueryClientProvider client={client}>
      <OrderPaymentScreen />
    </QueryClientProvider>,
  );

  expect(await screen.findByText('QR:vietqr-31')).toBeTruthy();
  expect(qr).toHaveBeenCalledWith(31);
  expect(screen.getByText('Chuyển khoản')).toBeTruthy();

  await waitFor(() => expect(sync).toHaveBeenCalledTimes(1));
  await fireEvent.press(screen.getByRole('button', { name: 'Tôi đã chuyển khoản, kiểm tra ngay' }));
  await waitFor(() => expect(sync).toHaveBeenCalledTimes(2));
  expect(await screen.findByText('Máy chủ đã xác nhận thanh toán và chuyển đơn cho quán.')).toBeTruthy();
  expect(screen.queryByText('QR:vietqr-31')).toBeNull();
  client.clear();
});
