import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { BankTransferPanel } from '@/components/payment/BankTransferPanel';
import type { BankTransferDto } from '@/core/api';

const mockSetString = jest.fn(async (_value: string) => true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (value: string) => mockSetString(value) }));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(async () => undefined) }));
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
  checkoutUrl: null,
};

beforeEach(() => mockSetString.mockClear());

/** Typing a 10-digit account number and a payment code by hand is where transfers go wrong. */
describe('copy buttons on the VietQR panel', () => {
  it('copy the account number, the transfer content, and the amount as bare digits', async () => {
    await render(<BankTransferPanel transfer={transfer} onCheck={jest.fn()} />);

    fireEvent.press(screen.getByRole('button', { name: 'Sao chép số tài khoản' }));
    fireEvent.press(screen.getByRole('button', { name: 'Sao chép nội dung chuyển khoản' }));
    fireEvent.press(screen.getByRole('button', { name: 'Sao chép số tiền' }));

    await waitFor(() => expect(mockSetString).toHaveBeenCalledTimes(3));
    expect(mockSetString.mock.calls.map(([v]) => v)).toEqual(['0123456789', 'SBF21', '300000']);
  });

  it('offers no copy button for the bank name', async () => {
    await render(<BankTransferPanel transfer={transfer} onCheck={jest.fn()} />);

    expect(screen.queryByRole('button', { name: 'Sao chép ngân hàng' })).toBeNull();
  });
});
