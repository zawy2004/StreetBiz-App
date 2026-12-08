import { router, Stack, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { CopyButton } from '@/components/common/CopyButton';
import { Icon } from '@/components/common/Icon';
import { ProtectedFileTile } from '@/components/common/ProtectedFile';
import { Sheet } from '@/components/common/Sheet';
import { Banner } from '@/components/feedback/Banner';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { showToast } from '@/components/feedback/Toast';
import { useFilePicker } from '@/components/forms/FileSourceSheet';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage, vendorRegistrationApi } from '@/core/api';
import { REFUND_REASON_LABEL, type OrderRefund } from '@/core/api/refund-api';
import { colors, fonts, radius, shadow, sign, statusTones, tabular, text, type StatusTone } from '@/theme';
import { formatVnd } from '@/utils/format';
import { formatOrderDate } from '../components/order-format';
import { useAnswerRefund, useCompleteRefund, useOrderRefund, useVendorRefunds } from '../hooks/useRefunds';

const card = { gap: 12, padding: 16, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card } as const;

/**
 * On the household's home: refunds it still owes customers (orders paid straight into its own
 * account). Nothing when there are none or the server cannot be asked; red once one is overdue,
 * because a stall with an overdue refund takes no new online order.
 */
export function RefundDueBanner() {
  const refunds = useVendorRefunds();
  const data = refunds.data;
  if (!data || data.pendingCount === 0) return null;
  const overdue = data.overdueCount > 0;
  const tone = statusTones[overdue ? 'danger' : 'pending'];
  const title = overdue
    ? `${data.overdueCount} khoản hoàn tiền quá hạn: quán đang tạm ngừng nhận đơn online`
    : `Có ${data.pendingCount} khoản cần hoàn tiền cho khách`;
  return (
    <Pressable
      onPress={() => router.push('/vendor/orders/refunds' as Href)}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: tone.wash, opacity: pressed ? 0.85 : 1 })}
    >
      <Icon sf={overdue ? 'exclamationmark.triangle.fill' : 'arrow.uturn.backward.circle.fill'} md={overdue ? 'warning' : 'currency_exchange'} size={26} color={tone.ink} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontFamily: fonts.heavy, fontSize: 15.5, lineHeight: 21, color: tone.ink }}>{title}</Text>
        <Text style={[text.footnote, { color: tone.ink }]}>Khách trả vào tài khoản của bạn nên bạn tự chuyển trả, hạn 3 ngày. Chạm để xử lý.</Text>
      </View>
      <Icon sf="chevron.right" md="chevron_right" size={14} color={tone.ink} />
    </Pressable>
  );
}

function refundState(r: OrderRefund): { label: string; tone: StatusTone } {
  if (r.customerConfirmedAt) return { label: 'Khách đã nhận', tone: 'ok' };
  if (r.status === 'SUCCESS') return { label: 'Đã chuyển, chờ khách xác nhận', tone: 'pending' };
  if (r.overdue) return { label: 'Quá hạn', tone: 'danger' };
  if (r.provider !== 'PAYOS') return { label: 'Ví nền tảng (thử nghiệm)', tone: 'neutral' };
  return { label: 'Cần chuyển trả', tone: 'pending' };
}

function Line({ label, value, copy }: { label: string; value: string; copy?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text style={[text.footnote, { width: 104, color: colors.muted }]}>{label}</Text>
      <Text selectable style={[text.subhead, { flex: 1, color: colors.ink }, tabular]}>{value}</Text>
      {copy ? <CopyButton value={copy} what={label.toLowerCase()} /> : null}
    </View>
  );
}

function RefundCard({ refund, onRecord }: { refund: OrderRefund; onRecord: (r: OrderRefund) => void }) {
  const state = refundState(refund);
  const payer = refund.payer;
  return (
    <View accessibilityLabel={`Hoàn tiền đơn #${refund.orderCode}`} style={card}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[text.headline, { color: colors.ink }]}>Đơn #{refund.orderCode}</Text>
          <Text style={[text.footnote, { color: colors.muted }]}>
            {refund.customerName} · {REFUND_REASON_LABEL[refund.reason] ?? refund.reason}
          </Text>
        </View>
        <StatusPill label={state.label} tone={state.tone} />
      </View>
      <Text style={[sign.price, { fontSize: 26, lineHeight: 32, color: colors.ink }, tabular]}>{formatVnd(refund.amount)}</Text>

      {refund.status === 'PENDING' ? (
        <View style={{ gap: 8 }}>
          {payer?.accountNumber ? (
            <>
              <Line label="Ngân hàng" value={payer.bankName ?? '—'} />
              <Line label="Số tài khoản" value={payer.accountNumber} copy={payer.accountNumber} />
              {payer.accountName ? <Line label="Chủ tài khoản" value={payer.accountName} /> : null}
            </>
          ) : refund.paymentCode ? (
            <Text style={[text.footnote, { color: colors.ink }]}>
              Xem trong sao kê ngân hàng: khoản nhận có nội dung <Text style={{ fontFamily: fonts.bold }}>{refund.paymentCode}</Text>.
            </Text>
          ) : null}
          <Line label="Hạn chuyển" value={formatOrderDate(refund.dueAt)} />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {refund.reference ? <Line label="Mã giao dịch" value={refund.reference} /> : null}
          {refund.completedAt ? <Line label="Ghi nhận lúc" value={formatOrderDate(refund.completedAt)} /> : null}
        </View>
      )}

      {refund.disputedAt && refund.status === 'PENDING' ? (
        <Banner tone="danger" title="Khách báo chưa nhận được tiền">
          {refund.disputeNote ? `“${refund.disputeNote}”. ` : ''}Kiểm tra lại giao dịch rồi chuyển lại.
        </Banner>
      ) : null}

      {refund.canComplete ? (
        <Button label="Ghi nhận đã chuyển trả" icon={{ sf: 'checkmark.circle.fill', md: 'task_alt' }} onPress={() => onRecord(refund)} />
      ) : null}
    </View>
  );
}

/** The stall records the transfer it made: the bank reference, and a screenshot if it has one. */
function RecordRefundSheet({ refund, onClose }: { refund: OrderRefund | null; onClose: () => void }) {
  const complete = useCompleteRefund();
  const { pick, sheet } = useFilePicker();
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const close = () => {
    setReference('');
    setNote('');
    setProofUrl(null);
    complete.reset();
    onClose();
  };
  const attach = async () => {
    const file = await pick('Ảnh chụp giao dịch chuyển trả');
    if (!file) return;
    setUploading(true);
    try {
      setProofUrl((await vendorRegistrationApi.uploadEvidenceFile(file)).fileUrl);
    } catch (e) {
      showToast(errorMessage(e), 'error');
    } finally {
      setUploading(false);
    }
  };
  const submit = () => {
    if (!refund) return;
    complete.mutate(
      { refundId: refund.refundId, body: { reference: reference.trim(), proofUrl, note: note.trim() || null } },
      {
        onSuccess: () => {
          showToast('Đã ghi nhận. Khách sẽ được báo để kiểm tra tài khoản.');
          close();
        },
      },
    );
  };

  return (
    <>
      <Sheet
        visible={refund != null}
        onClose={close}
        title="Ghi nhận đã chuyển trả"
        subtitle={refund ? `Đơn #${refund.orderCode}, ${formatVnd(refund.amount)}` : undefined}
        footer={<Button label="Ghi nhận" size={56} loading={complete.isPending} disabled={!reference.trim() || uploading} onPress={submit} />}
      >
        <View style={{ gap: 14 }}>
          <TextField label="Mã giao dịch ngân hàng" value={reference} onChangeText={setReference} maxLength={100} placeholder="VD: FT24123456789" autoCapitalize="characters" />
          {proofUrl ? (
            <ProtectedFileTile fileUrl={proofUrl} label="Ảnh giao dịch" />
          ) : (
            <Button label={uploading ? 'Đang tải ảnh…' : 'Thêm ảnh giao dịch (không bắt buộc)'} variant="secondary" icon={{ sf: 'photo', md: 'add_photo_alternate' }} loading={uploading} onPress={() => void attach()} />
          )}
          <TextField label="Ghi chú" optional value={note} onChangeText={setNote} maxLength={500} multiline />
          {complete.isError ? <Text accessibilityRole="alert" style={[text.footnote, { color: colors.onDanger }]}>{errorMessage(complete.error)}</Text> : null}
        </View>
      </Sheet>
      {sheet}
    </>
  );
}

/** Hoàn tiền cho khách: payOS refunds the household owes, overdue first, with the payer's account. */
export function VendorRefundsScreen() {
  const refunds = useVendorRefunds();
  const [recording, setRecording] = useState<OrderRefund | null>(null);

  if (refunds.isPending) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Hoàn tiền cho khách' }} />
        <ListSkeleton />
      </Screen>
    );
  }
  if (refunds.isError || !refunds.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Hoàn tiền cho khách' }} />
        <ErrorState error={refunds.error ?? new Error('Không tải được khoản hoàn tiền.')} onRetry={() => void refunds.refetch()} />
      </Screen>
    );
  }
  const data = refunds.data;
  const items = [...data.items].sort((a, b) => Number(b.overdue) - Number(a.overdue) || Date.parse(a.dueAt) - Date.parse(b.dueAt));

  return (
    <Screen gap={16} onRefresh={() => void refunds.refetch()} refreshing={refunds.isRefetching}>
      <Stack.Screen options={{ title: 'Hoàn tiền cho khách' }} />
      <Banner tone="info">
        Đơn trả qua payOS vào thẳng tài khoản của bạn, nên khi đơn bị huỷ hoặc từ chối bạn tự chuyển trả cho khách trong 3 ngày rồi ghi nhận ở đây. Quá hạn, quán tạm ngừng nhận đơn online.
      </Banner>
      {data.overdueCount > 0 ? (
        <Banner tone="danger" title={`${data.overdueCount} khoản quá hạn`}>Chuyển trả và ghi nhận để quán nhận đơn online trở lại.</Banner>
      ) : null}
      {items.length === 0 ? (
        <View style={[card, { alignItems: 'center' }]}>
          <Icon sf="checkmark.circle.fill" md="check_circle" size={32} color={colors.leaf} />
          <Text style={[text.headline, { color: colors.ink }]}>Không có khoản nào cần hoàn</Text>
        </View>
      ) : (
        items.map((r) => <RefundCard key={r.refundId} refund={r} onRecord={setRecording} />)
      )}
      <RecordRefundSheet refund={recording} onClose={() => setRecording(null)} />
    </Screen>
  );
}

/**
 * The refund of a payOS order as the customer follows it: the stall transfers it back and records
 * the transfer; the customer says whether it arrived. "Chưa nhận được" gives the stall three more days.
 */
export function CustomerRefundCard({ orderId }: { orderId: number }) {
  const refund = useOrderRefund(orderId, true);
  const answer = useAnswerRefund(orderId);
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState('');

  const data = refund.data;
  if (!data || data.provider !== 'PAYOS') return null;

  const state: { label: string; tone: StatusTone } = data.customerConfirmedAt
    ? { label: 'Bạn đã nhận lại tiền', tone: 'ok' }
    : data.status === 'SUCCESS'
      ? { label: 'Quán đã chuyển trả', tone: 'pending' }
      : data.disputedAt
        ? { label: 'Đang chờ quán chuyển lại', tone: 'danger' }
        : { label: 'Chờ quán chuyển trả', tone: 'pending' };

  const confirm = () =>
    answer.mutate({ received: true, note: null }, { onSuccess: () => showToast('Đã xác nhận nhận lại tiền. Cảm ơn bạn!'), onError: (e) => showToast(errorMessage(e), 'error') });
  const dispute = () =>
    answer.mutate(
      { received: false, note: note.trim() },
      {
        onSuccess: () => {
          setDisputing(false);
          setNote('');
          showToast('Đã báo cho quán.');
        },
      },
    );

  return (
    <View accessibilityLabel="Tiền hoàn cho đơn" style={card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icon sf="arrow.uturn.backward.circle.fill" md="currency_exchange" size={20} color={colors.primary} />
        <Text accessibilityRole="header" style={[text.headline, { flex: 1, color: colors.ink }]}>Tiền hoàn</Text>
        <StatusPill label={state.label} tone={state.tone} />
      </View>
      <Text style={[sign.price, { fontSize: 26, lineHeight: 32, color: colors.ink }, tabular]}>{formatVnd(data.amount)}</Text>
      {data.status === 'PENDING' ? (
        <Text style={[text.footnote, { color: colors.ink }]}>
          Đơn được trả thẳng vào tài khoản của quán nên quán sẽ tự chuyển trả cho bạn, hạn trước {formatOrderDate(data.dueAt)}. Quá hạn, quán bị tạm ngừng nhận đơn online cho đến khi hoàn xong.
        </Text>
      ) : (
        <View style={{ gap: 8 }}>
          {data.reference ? <Line label="Mã giao dịch" value={data.reference} /> : null}
          {data.completedAt ? <Line label="Quán ghi nhận" value={formatOrderDate(data.completedAt)} /> : null}
          {data.proofUrl ? <ProtectedFileTile fileUrl={data.proofUrl} label="Chứng từ" /> : null}
        </View>
      )}
      {data.disputedAt && data.status === 'PENDING' ? (
        <Text style={[text.footnote, { color: colors.muted }]}>
          Bạn đã báo chưa nhận được tiền lúc {formatOrderDate(data.disputedAt)}{data.disputeNote ? `: “${data.disputeNote}”` : ''}. Quán đã được thông báo.
        </Text>
      ) : null}
      {data.canAnswer ? (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Đã nhận lại tiền" loading={answer.isPending && !disputing} onPress={confirm} style={{ flex: 1 }} />
            <Button label="Chưa nhận được" variant="secondary" onPress={() => setDisputing(true)} style={{ flex: 1 }} />
          </View>
          {data.answerDeadline ? (
            <Text style={[text.caption, { color: colors.muted }]}>Kiểm tra tài khoản đã dùng để thanh toán. Bạn có đến {formatOrderDate(data.answerDeadline)} để báo nếu chưa nhận được.</Text>
          ) : null}
        </>
      ) : null}
      <Sheet
        visible={disputing}
        onClose={() => setDisputing(false)}
        title="Báo chưa nhận được tiền hoàn"
        subtitle="Quán sẽ được báo để kiểm tra lại và có 3 ngày để chuyển lại. Nếu vẫn không được, bạn có thể gửi khiếu nại đơn hàng."
        footer={<Button label="Gửi" size={56} loading={answer.isPending} disabled={!note.trim()} onPress={dispute} />}
      >
        <View style={{ gap: 10 }}>
          <TextField label="Bạn đã kiểm tra tài khoản nào?" value={note} onChangeText={setNote} maxLength={500} multiline placeholder="VD: tài khoản MB …1234, chưa thấy khoản hoàn nào." />
          {answer.isError ? <Text accessibilityRole="alert" style={[text.footnote, { color: colors.onDanger }]}>{errorMessage(answer.error)}</Text> : null}
        </View>
      </Sheet>
    </View>
  );
}
