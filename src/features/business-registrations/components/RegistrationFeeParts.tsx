import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Banner } from '@/components/feedback/Banner';
import { showToast } from '@/components/feedback/Toast';
import { BankTransferPanel } from '@/components/payment/BankTransferPanel';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage, financeApi, vendorRegistrationApi, WITH_WARD_STATUSES, type ApiRegistration } from '@/core/api';
import { env, isDev } from '@/core/config/env';
import { uuid } from '@/core/utils/uuid';
import { useFinanceBankTransfer } from '@/features/fee-schedules/bank-transfer';
import { colors, fonts, radius, shadow, tabular, text } from '@/theme';
import { formatVietnamDate, formatVietnamDateTime, formatVnd } from '@/utils/format';

/** Only Development has the sandbox confirm endpoint; elsewhere the payOS webhook settles the transfer. */
const sandboxPayments = isDev && env.enablePaymentSandbox;

/**
 * Bước 4: a draft whose ward charges the registration fee online. The household pays it by VietQR
 * into the ward's payOS account; the payment files the registration, then `onPaid` reloads it.
 */
export function RegistrationFeeCard({ registration, onPaid }: { registration: ApiRegistration; onPaid: () => void }) {
  const [opening, setOpening] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const key = useRef<string | null>(null);
  const bank = useFinanceBankTransfer(`regfee:${registration.registrationId}`, () => {
    showToast('Đã nhận lệ phí. Hồ sơ đã được gửi tới phường.');
    onPaid();
  });
  const due = registration.feeDue;
  if (!due) return null;

  const open = async () => {
    if (opening) return;
    setOpening(true);
    try {
      key.current ??= uuid();
      const checkout = await vendorRegistrationApi.payFee(registration.registrationId, key.current);
      if (checkout.bankTransfer) bank.start(checkout.transactionId, checkout.bankTransfer);
      else showToast('Không mở được mã QR thanh toán. Vui lòng thử lại.', 'error');
    } catch (err) {
      key.current = null;
      showToast(errorMessage(err), 'error');
    } finally {
      setOpening(false);
    }
  };
  const simulate = async () => {
    if (!bank.transfer) return;
    setSimulating(true);
    try {
      await financeApi.sandboxConfirmPayment(bank.transfer.transactionId);
      await bank.check();
    } catch (err) {
      showToast(errorMessage(err), 'error');
    } finally {
      setSimulating(false);
    }
  };

  return (
    <View style={{ gap: 12, padding: 18, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      <Text style={{ fontFamily: fonts.heavy, fontSize: 17, color: colors.ink }}>Nộp lệ phí đăng ký hộ kinh doanh</Text>
      <Text style={[text.body, { color: colors.ink }]}>
        Hồ sơ đã đủ để nộp. Phường thu lệ phí <Text style={{ fontFamily: fonts.bold }}>{formatVnd(due.amount)}</Text>; hồ sơ được gửi tới phường ngay khi nhận được tiền.
      </Text>
      <Text style={[text.footnote, { color: colors.muted }]}>
        Người nhận: {[due.payeeName, due.bankName, due.accountName].filter(Boolean).join(' · ')}
      </Text>
      {due.lastPaymentStatus === 'FAILED' && !bank.transfer ? <Banner tone="warning">Lần thanh toán trước chưa thành công. Bạn có thể thanh toán lại.</Banner> : null}
      {bank.closedMessage ? <Banner tone="warning">{bank.closedMessage}</Banner> : null}
      {bank.transfer ? (
        <BankTransferPanel transfer={bank.transfer.details} checking={bank.checking} onCheck={() => void bank.check()}>
          {sandboxPayments ? <Button label="Giả lập tiền đã về (môi trường dev)" variant="secondary" loading={simulating} onPress={() => void simulate()} /> : null}
          <Button
            label="Huỷ mã QR này"
            variant="secondary"
            onPress={() => {
              bank.cancel();
              key.current = null;
            }}
          />
        </BankTransferPanel>
      ) : (
        <Button label="Thanh toán lệ phí bằng mã QR" icon={{ sf: 'qrcode', md: 'qr_code' }} loading={opening} onPress={() => void open()} />
      )}
    </View>
  );
}

/**
 * Bước 4: where a filed registration stands at the desk: waiting to be received, or its receipt
 * number with the day the result is due and the working days left.
 */
export function ReceptionLine({ registration }: { registration: ApiRegistration }) {
  const p = registration.procedure;
  const status = registration.registrationStatus;
  if (!p || !WITH_WARD_STATUSES.includes(status)) return null;
  const received = Boolean(p.receivedAt) || status !== 'SUBMITTED';
  const left = p.workingDaysLeft;
  return (
    <View style={{ gap: 6, padding: 14, borderRadius: radius.photo, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      {received ? (
        <>
          <Text style={[text.footnote, tabular, { color: colors.ink, fontFamily: fonts.semibold }]}>
            Số biên nhận {p.receiptNumber} · {formatVietnamDateTime(p.receivedAt ?? p.submittedAt)}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {p.resultDueOn ? <Text style={[text.footnote, tabular, { color: colors.muted }]}>Hẹn trả kết quả {formatVietnamDate(p.resultDueOn)}</Text> : null}
            {left != null ? (
              <StatusPill
                label={left < 0 ? `Quá hạn ${-left} ngày làm việc` : left === 0 ? 'Hạn hôm nay' : `Còn ${left} ngày làm việc`}
                tone={left < 0 ? 'danger' : left <= 1 ? 'pending' : 'neutral'}
              />
            ) : null}
          </View>
        </>
      ) : (
        <Text style={[text.footnote, { color: colors.muted }]}>
          Đã gửi {formatVietnamDateTime(p.submittedAt)}, chờ phường tiếp nhận. Hạn trả kết quả được tính từ ngày phường tiếp nhận.
        </Text>
      )}
      {p.feeStatus === 'PAID' && p.feeAmount ? (
        <Text style={[text.caption, { color: colors.muted }]}>Lệ phí đã nộp {formatVnd(p.feeAmount)}{p.feePaidAt ? ' qua payOS' : ''}.</Text>
      ) : null}
    </View>
  );
}
