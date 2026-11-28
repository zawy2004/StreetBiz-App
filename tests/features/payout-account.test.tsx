import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { ApiError, vendorPayoutApi, wardPayoutApi, type PayoutAccountDto } from '@/core/api';
import { summarizeAccount, webhookNote } from '@/features/payout-accounts/payout-account-view';
import { PayoutAccountScreen } from '@/features/payout-accounts/PayoutAccountScreen';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
}));
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);

const none: PayoutAccountDto = {
  connected: false,
  status: null,
  provider: 'PAYOS',
  bankName: null,
  accountNumberMasked: null,
  accountName: null,
  clientIdMasked: null,
  webhookConfirmed: false,
  webhookConfigured: true,
  lastCheckedAt: null,
  lastError: null,
  connectedAt: null,
  updatedAt: null,
};
const active: PayoutAccountDto = {
  ...none,
  connected: true,
  status: 'ACTIVE',
  bankName: 'Vietcombank',
  accountNumberMasked: '****6789',
  accountName: 'NGUYEN THI LAN',
  clientIdMasked: 'abcd****',
  webhookConfirmed: true,
  lastCheckedAt: '2026-11-29T03:00:00Z',
};

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((c) => c.clear());
  jest.restoreAllMocks();
});
function renderWith(owner: 'vendor' | 'ward') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <PayoutAccountScreen owner={owner} />
    </QueryClientProvider>,
  );
}

describe('payout account words', () => {
  it('says what the connection means for the payer', () => {
    expect(summarizeAccount(none, 'vendor').label).toBe('Chưa kết nối');
    expect(summarizeAccount(active, 'ward')).toMatchObject({ label: 'Đang hoạt động', tone: 'ok' });
    expect(summarizeAccount({ ...active, status: 'ERROR' }, 'vendor').tone).toBe('danger');
    expect(summarizeAccount({ ...active, status: 'DISABLED' }, 'vendor').label).toBe('Đã ngắt kết nối');
    expect(webhookNote(active)).toMatch(/báo ngay/);
    expect(webhookNote({ ...active, webhookConfirmed: false, webhookConfigured: false })).toMatch(/tự hỏi payOS định kỳ/);
    expect(webhookNote({ ...active, webhookConfirmed: false })).toMatch(/Kiểm tra kết nối/);
  });
});

describe('connecting a payout account', () => {
  it('asks for all three keys, then connects and clears the form', async () => {
    jest.spyOn(vendorPayoutApi, 'get').mockResolvedValue(none);
    const connect = jest.spyOn(vendorPayoutApi, 'connect').mockResolvedValue(active);
    await renderWith('vendor');

    expect(await screen.findByText('Chưa kết nối')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Kết nối tài khoản' }));
    expect(screen.getAllByText('Cần nhập trường này.')).toHaveLength(3);
    expect(connect).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Client ID'), ' cid ');
    await fireEvent.changeText(screen.getByLabelText('API Key'), 'key');
    await fireEvent.changeText(screen.getByLabelText('Checksum Key'), 'sum');
    await fireEvent.press(screen.getByRole('button', { name: 'Kết nối tài khoản' }));
    await waitFor(() => expect(connect).toHaveBeenCalledWith({ clientId: 'cid', apiKey: 'key', checksumKey: 'sum' }, expect.anything()));
    expect(await screen.findByText('****6789')).toBeTruthy();
    expect(screen.getByLabelText('Client ID').props.value).toBe('');
  });

  it('shows payOS refusing the keys', async () => {
    jest.spyOn(wardPayoutApi, 'get').mockResolvedValue(none);
    jest.spyOn(wardPayoutApi, 'connect').mockRejectedValue(new ApiError('domain_rule', 422, 'payOS không chấp nhận khoá này.'));
    await renderWith('ward');
    expect(await screen.findByText(/Hộ kinh doanh trả phí thuê ô thẳng vào tài khoản ngân hàng của phường/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Client ID'), 'a');
    await fireEvent.changeText(screen.getByLabelText('API Key'), 'b');
    await fireEvent.changeText(screen.getByLabelText('Checksum Key'), 'c');
    await fireEvent.press(screen.getByRole('button', { name: 'Kết nối tài khoản' }));
    expect(await screen.findByText('payOS không chấp nhận khoá này.')).toBeTruthy();
  });

  it('checks a connected account and disconnects it after confirming', async () => {
    jest.spyOn(vendorPayoutApi, 'get').mockResolvedValue(active);
    const check = jest.spyOn(vendorPayoutApi, 'check').mockResolvedValue({ ...active, status: 'ERROR', lastError: 'Khoá đã bị thu hồi' });
    const disconnect = jest.spyOn(vendorPayoutApi, 'disconnect').mockResolvedValue({ ...active, status: 'DISABLED' });
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === 'Ngắt kết nối')?.onPress?.());
    await renderWith('vendor');

    expect(await screen.findByText('Đang hoạt động')).toBeTruthy();
    expect(screen.getByText('NGUYEN THI LAN')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lưu khoá mới' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Kiểm tra kết nối' }));
    await waitFor(() => expect(check).toHaveBeenCalled());
    expect(await screen.findByText('Khoá đã bị thu hồi')).toBeTruthy();
    expect(screen.getByText('Cần kết nối lại')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Ngắt kết nối' }));
    await waitFor(() => expect(disconnect).toHaveBeenCalled());
    expect(await screen.findByText('Đã ngắt kết nối')).toBeTruthy();
  });

  it('offers a retry when the account cannot be loaded', async () => {
    jest.spyOn(vendorPayoutApi, 'get').mockRejectedValueOnce(new ApiError('server_error', 500, 'Lỗi')).mockResolvedValueOnce(none);
    await renderWith('vendor');
    await fireEvent.press(await screen.findByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Chưa kết nối')).toBeTruthy();
  });
});
