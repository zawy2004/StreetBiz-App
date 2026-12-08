import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Text } from 'react-native';

import { QrScanner, ScannerPanel } from '@/components/scan/QrScanner';
import { showToast } from '@/components/feedback/Toast';
import { orderApi } from '@/features/orders/api/orderApi';
import { VendorPickupScanScreen } from '@/features/orders/screens/PickupAndSalesScreens';
import type { Order } from '@/features/orders/types/order.types';

// The scanner is full screen like a banking app's: the camera, a QR from the photo library, the
// torch, and the typed code behind "Nhập mã".
let mockPermission: { granted: boolean; canAskAgain: boolean } | null = { granted: true, canAskAgain: true };
const mockScanFromUrl = jest.fn();
const mockLibrary = jest.fn();
jest.mock('expo-camera', () => {
  const { View } = jest.requireActual('react-native');
  return {
    CameraView: (props: { enableTorch?: boolean }) => <View testID="camera" accessibilityState={{ checked: !!props.enableTorch }} />,
    useCameraPermissions: () => [mockPermission, jest.fn()],
    scanFromURLAsync: (...args: unknown[]) => mockScanFromUrl(...args),
  };
});
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: (...args: unknown[]) => mockLibrary(...args) }));
jest.mock('@/components/feedback/Toast', () => ({ showToast: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({}),
}));
jest.mock('@react-native-community/netinfo', () => jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'));

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((c) => c.clear());
  jest.restoreAllMocks();
});
beforeEach(() => {
  mockPermission = { granted: true, canAskAgain: true };
  mockScanFromUrl.mockReset();
  mockLibrary.mockReset();
  (showToast as jest.Mock).mockReset();
});
function renderWith(node: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

function scanner(onScan = jest.fn(), extra: Partial<Parameters<typeof QrScanner>[0]> = {}) {
  return <QrScanner title="Quét thử" hint="Đưa mã vào khung" active onScan={onScan} permissionText="Cho phép camera để thử." {...extra} />;
}

describe('full-screen QR scanner', () => {
  it('draws the frame over the camera and switches the torch on and off', async () => {
    await renderWith(scanner());
    expect(screen.getByLabelText('Khung quét mã QR')).toBeTruthy();
    expect(screen.getByText('Đưa mã vào khung')).toBeTruthy();
    expect(screen.getByTestId('camera').props.accessibilityState).toEqual({ checked: false });

    await fireEvent.press(screen.getByRole('button', { name: 'Đèn pin' }));
    expect(screen.getByTestId('camera').props.accessibilityState).toEqual({ checked: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Tắt đèn' }));
    expect(screen.getByTestId('camera').props.accessibilityState).toEqual({ checked: false });
  });

  it('reads a QR out of a picture from the library', async () => {
    const onScan = jest.fn();
    mockLibrary.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///qr.png' }] });
    mockScanFromUrl.mockResolvedValue([{ data: 'SBP1.abc', type: 'qr' }]);
    await renderWith(scanner(onScan));

    await fireEvent.press(screen.getByRole('button', { name: 'Ảnh QR' }));
    await waitFor(() => expect(onScan).toHaveBeenCalledWith('SBP1.abc'));
    expect(mockScanFromUrl).toHaveBeenCalledWith('file:///qr.png', ['qr']);
  });

  it('says so when the picture holds no QR, and does nothing when the picker is closed', async () => {
    const onScan = jest.fn();
    mockLibrary.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cat.png' }] });
    mockScanFromUrl.mockResolvedValueOnce([]);
    await renderWith(scanner(onScan));

    await fireEvent.press(screen.getByRole('button', { name: 'Ảnh QR' }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('Không thấy mã QR trong ảnh này. Chọn ảnh rõ mã hơn.', 'error'));

    mockLibrary.mockResolvedValueOnce({ canceled: true, assets: null });
    await fireEvent.press(screen.getByRole('button', { name: 'Ảnh QR' }));
    await waitFor(() => expect(mockLibrary).toHaveBeenCalledTimes(2));
    expect(mockScanFromUrl).toHaveBeenCalledTimes(1);
    expect(onScan).not.toHaveBeenCalled();
  });

  it('without the camera asks for it, but the library and the typed code still work', async () => {
    mockPermission = { granted: false, canAskAgain: true };
    await renderWith(
      scanner(jest.fn(), {
        actions: [{ label: 'Nhập mã', icon: { sf: 'keyboard', md: 'keyboard' }, onPress: jest.fn() }],
      }),
    );
    expect(screen.getByText('Cho phép camera để thử.')).toBeTruthy();
    expect(screen.getByText('Cho phép camera')).toBeTruthy();
    expect(screen.queryByTestId('camera')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Đèn pin' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ảnh QR' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Nhập mã' })).toBeTruthy();
  });

  it('opens a panel over the camera and closes it again', async () => {
    const onClose = jest.fn();
    await renderWith(
      scanner(jest.fn(), {
        children: (
          <ScannerPanel visible title="Nhập mã thử" onClose={onClose}>
            <Text>Ô nhập mã</Text>
          </ScannerPanel>
        ),
      }),
    );
    expect(screen.getByText('Ô nhập mã')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Quay lại quét' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

const order = {
  orderId: 41,
  orderCode: 'SB-0041',
  customerName: 'Chị Mai',
  items: [{ orderItemId: 1, itemName: 'Bánh mì thịt', quantity: 2 }],
  subtotalAmount: 50_000,
  totalAmount: 50_000,
  completedAt: '2026-12-06T03:00:00Z',
} as unknown as Order;

describe('vendor pickup scan on the full-screen scanner (ORD-06)', () => {
  it('hands the order over from a QR in a picture', async () => {
    const scan = jest.spyOn(orderApi, 'scanPickup').mockResolvedValue(order);
    mockLibrary.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///khach.png' }] });
    mockScanFromUrl.mockResolvedValue([{ data: 'PICKUP-TOKEN', type: 'qr' }]);
    await renderWith(<VendorPickupScanScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'Ảnh QR' }));
    expect(await screen.findByText('#SB-0041', {}, { timeout: 15000 })).toBeTruthy();
    expect(scan).toHaveBeenCalledWith('PICKUP-TOKEN');
  });

  it('takes the code the buyer reads out behind "Nhập mã"', async () => {
    const byCode = jest.spyOn(orderApi, 'confirmPickupByCode').mockResolvedValue(order);
    await renderWith(<VendorPickupScanScreen />);

    expect(screen.queryByLabelText('Mã nhận hàng')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Nhập mã' }));
    await fireEvent.changeText(screen.getByLabelText('Mã nhận hàng'), '7k2m9qxp');
    await fireEvent.press(screen.getByText('Xác nhận giao đơn'));

    expect(await screen.findByText('#SB-0041', {}, { timeout: 15000 })).toBeTruthy();
    expect(byCode).toHaveBeenCalledWith('7K2M9QXP');
  });
});
