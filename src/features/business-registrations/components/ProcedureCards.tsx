import { useRef, useState } from 'react';
import { Linking, Text, View } from 'react-native';

import { Card, KeyValueList, SectionHeader } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { showToast } from '@/components/feedback/Toast';
import { BankTransferPanel, safeCheckoutUrl, useBankTransferPolling } from '@/components/payment/BankTransferPanel';
import { errorMessage, vendorRegistrationApi, type ApiRegistration, type FinanceCheckoutDto } from '@/core/api';
import { colors, fonts, radius, statusTones, text } from '@/theme';
import { formatDate, formatVietnamDate, formatVnd } from '@/utils/format';
import { workingDaysLabel } from '../procedure-format';

/**
 * Bước 4: the receipt of the filing -- the number the ward issued, when it was received, the day
 * the result is due and the working days left. Before reception it says the file waits for an
 * officer. Same wording as the web client.
 */
export function ReceptionCard({ registration: r }: { registration: ApiRegistration }) {
  const procedure = r.procedure;
  const status = r.registrationStatus;
  if (!procedure) return null;
  // The number is provisional until an officer receives the file.
  if (!procedure.receivedAt) {
    if (status !== 'SUBMITTED') return null;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.photo, borderCurve: 'continuous', backgroundColor: statusTones.pending.wash }}>
        <Icon sf="tray.and.arrow.down.fill" md="move_to_inbox" size={18} color={statusTones.pending.ink} />
        <Text style={[text.footnote, { flex: 1, color: statusTones.pending.ink }]}>
          Hồ sơ đã gửi, đang chờ cán bộ phường tiếp nhận. Thời hạn 03 ngày làm việc được tính từ khi tiếp nhận.
        </Text>
      </View>
    );
  }

  const left = workingDaysLabel(procedure.workingDaysLeft);
  const tone = left?.urgent ? (procedure.workingDaysLeft != null && procedure.workingDaysLeft < 0 ? statusTones.danger : statusTones.pending) : statusTones.ok;
  return (
    <Card style={{ gap: 6, padding: 18 }}>
      <SectionHeader title="Giấy tiếp nhận hồ sơ" />
      <KeyValueList
        rows={[
          { label: 'Số biên nhận', value: procedure.receiptNumber },
          { label: 'Ngày tiếp nhận', value: procedure.receivedAt ? formatVietnamDate(procedure.receivedAt) : '—' },
          { label: 'Hẹn trả kết quả', value: procedure.resultDueOn ? formatDate(procedure.resultDueOn) : '—' },
        ]}
      />
      {left ? (
        <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28, paddingHorizontal: 10, borderRadius: radius.full, backgroundColor: tone.wash }}>
          <Icon sf="timer" md="timer" size={14} color={tone.ink} />
          <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: tone.ink }}>{left.text}</Text>
        </View>
      ) : null}
    </Card>
  );
}

/**
 * Bước 4: a draft whose ward charges the registration fee online. The household pays it by VietQR
 * into the ward's payOS (test) account; the payment files the registration. Same as the web client.
 */
export function RegistrationFeeCard({ registration: r, onChanged }: { registration: ApiRegistration; onChanged: () => void }) {
  const [checkout, setCheckout] = useState<FinanceCheckoutDto | null>(null);
  const [opening, setOpening] = useState(false);
  const key = useRef<string | null>(null);
  const waiting = Boolean(checkout?.bankTransfer);
  useBankTransferPolling(waiting, onChanged);
  const due = r.feeDue;
  if (r.registrationStatus !== 'DRAFT' || !due) return null;

  const open = async () => {
    setOpening(true);
    try {
      // The same key shows the same QR again instead of opening a second payment.
      key.current ??= `regfee-${r.registrationId}-${Date.now().toString(36)}`;
      const next = await vendorRegistrationApi.payFee(r.registrationId, key.current);
      setCheckout(next);
      const link = next.bankTransfer ? null : safeCheckoutUrl(next.paymentUrl);
      if (link) void Linking.openURL(link);
      else if (!next.bankTransfer) showToast('Không mở được mã QR thanh toán. Vui lòng thử lại.', 'error');
    } catch (err) {
      key.current = null;
      showToast(errorMessage(err), 'error');
    } finally {
      setOpening(false);
    }
  };

  return (
    <Card style={{ gap: 12, padding: 18 }}>
      <SectionHeader title="Nộp lệ phí đăng ký hộ kinh doanh" />
      <Text style={[text.body, { color: colors.ink }]}>
        Hồ sơ đã đủ để nộp. Phường thu lệ phí <Text style={{ fontFamily: fonts.bold }}>{formatVnd(due.amount)}</Text>; hồ sơ được gửi tới phường ngay khi nhận được tiền.
      </Text>
      <Text style={[text.footnote, { color: colors.muted }]}>
        Người nhận: {due.payeeName}
        {due.bankName ? ` · ${due.bankName}` : ''}
        {due.accountName ? ` · ${due.accountName}` : ''}
      </Text>
      {due.lastPaymentStatus === 'FAILED' && !checkout ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: radius.photo, borderCurve: 'continuous', backgroundColor: colors.mangoTint }}>
          <Icon sf="exclamationmark.circle.fill" md="error" size={16} color={colors.onMango} />
          <Text style={[text.footnote, { flex: 1, color: colors.onMango }]}>Lần thanh toán trước chưa thành công. Bạn có thể thanh toán lại.</Text>
        </View>
      ) : null}
      {checkout?.bankTransfer ? (
        <BankTransferPanel transfer={checkout.bankTransfer} onCheck={onChanged} />
      ) : (
        <Button
          label="Thanh toán lệ phí bằng mã QR"
          size={56}
          icon={{ sf: 'qrcode', md: 'qr_code_2' }}
          loading={opening}
          onPress={() => void open()}
        />
      )}
    </Card>
  );
}
