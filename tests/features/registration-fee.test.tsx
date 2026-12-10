import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { financeApi, vendorRegistrationApi, type ApiRegistration } from '@/core/api';
import { ReceptionLine, RegistrationFeeCard } from '@/features/business-registrations/components/RegistrationFeeParts';
import { workingDaysLabel, workingDaysTone } from '@/features/ward-administration/ward-api';

jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
jest.mock('react-native-qrcode-svg', () => {
  const { Text } = jest.requireActual('react-native');
  return function MockQr({ value }: { value: string }) {
    return <Text>{`QR:${value}`}</Text>;
  };
});

afterEach(() => jest.restoreAllMocks());

const registration = (over: Partial<ApiRegistration>) =>
  ({ registrationId: 5, registrationStatus: 'DRAFT', ...over }) as ApiRegistration;

describe('Bước 4: the registration fee paid online', () => {
  it('shows what the draft owes and opens the VietQR into the ward account', async () => {
    jest.spyOn(financeApi, 'syncPayment').mockResolvedValue({ transactionId: 9, status: 'PENDING' });
    const pay = jest.spyOn(vendorRegistrationApi, 'payFee').mockResolvedValue({
      transactionId: 9,
      purpose: 'REGISTRATION_FEE',
      referenceId: 5,
      provider: 'PAYOS',
      amount: 100_000,
      paymentUrl: 'https://pay.payos.vn/web/abc',
      bankTransfer: {
        bankName: 'Vietcombank',
        accountNumber: '0011001234567',
        accountName: 'UBND PHUONG HAI CHAU',
        amount: 100_000,
        transferContent: 'LPHKD5',
        qrContent: '0002010102',
      },
    });
    await render(
      <RegistrationFeeCard
        registration={registration({
          feeDue: { amount: 100_000, payeeName: 'UBND Phường Hải Châu', bankName: 'Vietcombank', accountName: null, lastTransactionId: null, lastPaymentStatus: null },
        })}
        onPaid={jest.fn()}
      />,
    );

    expect(screen.getByText('Nộp lệ phí đăng ký hộ kinh doanh')).toBeTruthy();
    expect(screen.getByText(/UBND Phường Hải Châu · Vietcombank/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Thanh toán lệ phí bằng mã QR' }));

    await waitFor(() => expect(pay).toHaveBeenCalledWith(5, expect.any(String)));
    expect(await screen.findByText('QR:0002010102')).toBeTruthy();
  });

  it('shows nothing once no fee is due', async () => {
    await render(<RegistrationFeeCard registration={registration({ registrationStatus: 'SUBMITTED', feeDue: null })} onPaid={jest.fn()} />);
    expect(screen.queryByText('Nộp lệ phí đăng ký hộ kinh doanh')).toBeNull();
  });
});

describe('Bước 4: reception and the days left', () => {
  const procedure = {
    receiptNumber: '00010-261211-0001',
    submittedAt: '2026-12-11T02:00:00Z',
    resultDueOn: '2026-12-16',
    isOverdue: false,
    feeStatus: 'PAID' as const,
    feeAmount: 100_000,
    receivedAt: '2026-12-11T03:00:00Z',
    workingDaysLeft: 1,
    feePaidAt: '2026-12-11T01:00:00Z',
  };

  it('shows the receipt, the due day and the working days left once received', async () => {
    await render(<ReceptionLine registration={registration({ registrationStatus: 'RECEIVED', procedure })} />);
    expect(screen.getByText(/Số biên nhận 00010-261211-0001/)).toBeTruthy();
    expect(screen.getByText('Hẹn trả kết quả 16/12/2026')).toBeTruthy();
    expect(screen.getByText('Còn 1 ngày làm việc')).toBeTruthy();
    expect(screen.getByText(/qua payOS/)).toBeTruthy();
  });

  it('waits for the desk before giving a receipt number', async () => {
    await render(
      <ReceptionLine registration={registration({ registrationStatus: 'SUBMITTED', procedure: { ...procedure, receivedAt: null, workingDaysLeft: null } })} />,
    );
    expect(screen.getByText(/chờ phường tiếp nhận/)).toBeTruthy();
    expect(screen.queryByText(/Số biên nhận/)).toBeNull();
  });

  it('words and colours the days left for the ward inbox', () => {
    expect(workingDaysLabel(2)).toBe('Còn 2 ngày làm việc');
    expect(workingDaysLabel(0)).toBe('Hạn hôm nay');
    expect(workingDaysLabel(-1)).toBe('Quá hạn 1 ngày làm việc');
    expect([workingDaysTone(3), workingDaysTone(1), workingDaysTone(-1)]).toEqual(['neutral', 'pending', 'danger']);
  });
});
