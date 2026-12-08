import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { KeyValueList } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { Banner } from '@/components/feedback/Banner';
import { Skeleton } from '@/components/feedback/Skeleton';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { showToast } from '@/components/feedback/Toast';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import { statusLabel } from '@/core/constants/status-labels';
import { BankTransferPanel } from '@/components/payment/BankTransferPanel';
import { ApiError, errorMessage, financeApi, type BankTransferDto, type FinanceCheckoutDto, type PaymentProvider } from '@/core/api';
import { env, isDev } from '@/core/config/env';
import { uuid } from '@/core/utils/uuid';
import { isSandboxPaymentUrl, redirectToPayment } from '@/features/orders/payment-redirect';
import { colors, fonts, radius, shadow, sign, tabular, text } from '@/theme';
import { Pass, Plate } from '@/ui';
import { formatVietnamDate, formatVietnamDateTime, formatVnd } from '@/utils/format';
import { feeUrgency } from '../finance-view';
import { ReturnCheck, SafePaySteps, WalletPicker } from '../components/FinanceParts';
import { ReceiptForm, ReceiptStatus, TreasuryGuide } from '../components/TreasuryReceipt';
import { rememberFinancePayment, useFinancePaymentReturn } from '../payment-return';
import { formatDay, paidShare } from '../schedule-progress';
import { useFeeItemDetail } from '../useFeeSchedules';
import { useFinanceBankTransfer } from '../bank-transfer';
import { useFeePaymentOptions, usePayFeeCheckout, usePenaltyTreasury } from '../useFinance';

/** Only Development has the sandbox confirm endpoint; elsewhere the payOS webhook settles a transfer. */
const sandboxPayments = isDev && env.enablePaymentSandbox;

/**
 * The checkout both payment screens share. One idempotency key per attempt (BR-37), reused if
 * the same tap is retried after a lost response; a real MoMo page opens outside the app and the
 * backend checks it on return; with only the development sandbox, the backend confirms here.
 * Only the server's authenticated callback marks anything paid (BR-32).
 *
 * A new attempt gets a new key: after the wallet reports the payment FAILED (the screen stays
 * mounted, unlike the web's full-page redirect, so the old key would replay the failed
 * transaction), and when the vendor switches wallet (the server refuses a key reused for
 * another provider).
 */
function useCheckoutFlow(
  run: (key: string) => Promise<FinanceCheckoutDto>,
  onPaid: () => Promise<void>,
  provider: PaymentProvider | undefined,
  onBankTransfer: (result: FinanceCheckoutDto & { bankTransfer: BankTransferDto }) => void,
) {
  const queryClient = useQueryClient();
  const key = useRef<string | null>(null);
  const keyProvider = useRef<PaymentProvider | undefined>(provider);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const refreshAll = async () => {
    await queryClient.cancelQueries({ queryKey: ['finance'] });
    await queryClient.invalidateQueries({ queryKey: ['finance'] });
  };
  const momo = useFinancePaymentReturn(async () => {
    await refreshAll();
    showToast('Ví đã xác nhận thanh toán');
    await onPaid();
  }, () => {
    key.current = null;
  });

  const pay = async () => {
    if (busy || !provider) return;
    setBusy(true);
    setError(undefined);
    if (keyProvider.current !== provider) {
      key.current = null;
      keyProvider.current = provider;
    }
    key.current ??= uuid();
    try {
      const result = await run(key.current);
      // A bank transfer has no page to go to: its VietQR shows here until the money is in.
      if (result.bankTransfer) {
        onBankTransfer({ ...result, bankTransfer: result.bankTransfer });
        return;
      }
      if (!isSandboxPaymentUrl(result.paymentUrl)) {
        rememberFinancePayment(result.transactionId);
        showToast('Đang mở ví để thanh toán', 'info');
        redirectToPayment(result.paymentUrl);
        return;
      }
      try {
        await financeApi.sandboxConfirmPayment(result.transactionId);
        await refreshAll();
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showToast('Thanh toán thành công');
        key.current = null;
        await onPaid();
      } catch (err) {
        await refreshAll();
        setError(err instanceof ApiError && err.status === 404 ? 'Cổng thanh toán chưa sẵn sàng trên máy chủ này.' : errorMessage(err));
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  /** A new method is a new checkout: the old key belongs to the transfer just left. */
  const reset = () => {
    key.current = null;
  };
  return { pay, busy, error, momo, refreshAll, reset };
}

/** V26 Thanh toán phí thuê ô (FEE-01): the instalment as a torn-off slip, the contract's progress, the wallet, pay. */
export function FeePaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const feeItemId = Number(id);
  const detail = useFeeItemDetail(feeItemId);
  const checkout = usePayFeeCheckout();
  // The methods the server offers for this fee: the ward's own payOS account is one of them only
  // once the ward has connected it. Until the vendor picks, the first offered is selected.
  const options = useFeePaymentOptions(feeItemId);
  const offered = options.data?.providers ?? [];
  const [chosen, setChosen] = useState<PaymentProvider>();
  const provider = chosen && offered.includes(chosen) ? chosen : offered[0];
  const queryClient = useQueryClient();
  // payOS: the VietQR stays here until the server reports the money in, then the instalment
  // re-reads as PAID and this screen turns into its receipt, as after MoMo.
  const bank = useFinanceBankTransfer(`fee:${feeItemId}`, () => {
    void (async () => {
      await queryClient.invalidateQueries({ queryKey: ['finance'] });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast('Đã nhận chuyển khoản. Thanh toán thành công');
      await detail.refetch();
    })();
  });
  const flow = useCheckoutFlow(
    (idempotencyKey) => checkout.mutateAsync({ feeItemId, provider: provider!, idempotencyKey }),
    async () => {
      await detail.refetch();
    },
    provider,
    (result) => bank.start(result.transactionId, result.bankTransfer),
  );
  const [simulating, setSimulating] = useState(false);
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

  if (detail.isPending) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Thanh toán phí' }} />
        <Skeleton height={300} radius={radius.pass} />
        <ListSkeleton rows={2} height={68} />
      </Screen>
    );
  }
  if (detail.isError) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Thanh toán phí' }} />
        <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
      </Screen>
    );
  }
  const { item, contract } = detail.data;
  if (item.itemStatus === 'PAID') return <FeeReceipt detail={detail.data} />;
  const payable = item.itemStatus === 'PENDING' || item.itemStatus === 'OVERDUE';
  const urgency = feeUrgency(item);

  return (
    <Screen
      onRefresh={() => void detail.refetch()}
      refreshing={detail.isRefetching}
      gap={18}
      footer={
        payable && !bank.transfer && provider ? (
          <PayBar amount={item.amount}>
            <Button label={flow.busy ? 'Đang khởi tạo…' : 'Thanh toán'} size={56} icon={{ sf: 'lock.fill', md: 'lock' }} loading={flow.busy} onPress={() => void flow.pay()} style={{ flex: 1 }} />
          </PayBar>
        ) : undefined
      }
    >
      <Stack.Screen options={{ title: 'Thanh toán phí' }} />
      <ReturnCheck state={flow.momo.state} onRetry={flow.momo.retry} />
      <Slip
        caption="Phí thuê ô vỉa hè"
        title={item.periodLabel}
        amount={item.amount}
        rows={[
          { label: 'Ô vỉa hè', value: <Plate code={contract.slotCode} /> },
          { label: 'Tuyến', value: contract.zoneName ?? '—' },
          { label: 'Hạn nộp', value: formatDay(item.dueDate) },
          { label: 'Kỳ', value: `${item.ordinal}/${item.ofCount}` },
        ]}
        pill={urgency ? { label: urgency.text, tone: urgency.tone === 'danger' ? 'danger' : urgency.tone === 'pending' ? 'pending' : 'neutral' } : null}
      />
      <View style={{ padding: 16, gap: 10, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
          <Text style={[text.subhead, { color: colors.ink }, tabular]}>Đã nộp {contract.paidCount}/{contract.instalmentCount} kỳ</Text>
          <Text style={[text.subhead, { color: colors.primary, fontFamily: fonts.heavy }, tabular]}>Còn {formatVnd(contract.outstandingAmount)}</Text>
        </View>
        <View style={{ height: 10, borderRadius: 5, backgroundColor: colors.sunken, overflow: 'hidden' }}>
          <View style={{ width: `${Math.round(paidShare(contract) * 100)}%`, height: '100%', backgroundColor: colors.leaf }} />
        </View>
      </View>
      {bank.closedMessage ? <Banner tone="warning">{bank.closedMessage}</Banner> : null}
      {!payable ? (
        <Banner tone="neutral">Khoản phí này không còn cần thanh toán.</Banner>
      ) : bank.transfer ? (
        <BankTransferPanel transfer={bank.transfer.details} checking={bank.checking} onCheck={() => void bank.check()}>
          {sandboxPayments ? <Button label="Giả lập tiền đã về (môi trường dev)" variant="secondary" loading={simulating} onPress={() => void simulate()} /> : null}
          <Button
            label="Chọn phương thức khác"
            variant="secondary"
            onPress={() => {
              bank.cancel();
              flow.reset();
            }}
          />
        </BankTransferPanel>
      ) : options.isPending ? (
        <ListSkeleton rows={2} height={68} />
      ) : options.isError ? (
        <Banner tone="danger" action={{ label: 'Thử lại', onPress: () => void options.refetch() }}>{errorMessage(options.error)}</Banner>
      ) : offered.length === 0 ? (
        <Banner tone="warning" title="Chưa thanh toán trực tuyến được">{options.data?.message || 'Phường chưa mở phương thức thanh toán trực tuyến cho khoản phí này. Hãy nộp tại trụ sở phường.'}</Banner>
      ) : (
        <WalletPicker value={provider} onChange={setChosen} disabled={flow.busy} providers={offered} payeeName={options.data?.payee?.name} />
      )}
      {flow.error ? <Banner tone="danger">{flow.error}</Banner> : null}
      {payable && !bank.transfer && provider && provider !== 'PAYOS' ? <SafePaySteps /> : null}
    </Screen>
  );
}

/** After paying: the receipt and its invoice, not a bounce back to the list. */
function FeeReceipt({ detail }: { detail: NonNullable<ReturnType<typeof useFeeItemDetail>['data']> }) {
  const { item, contract } = detail;
  const next = contract.nextDue;
  const [downloading, setDownloading] = useState(false);
  return (
    <Screen footer={<Button label="Về Tài chính" variant="secondary" size={56} onPress={() => router.dismissTo('/vendor/finance' as Href)} />} gap={18}>
      <Stack.Screen options={{ title: 'Đã thanh toán' }} />
      <Pass
        accent={colors.leaf}
        head={
          <View style={{ alignItems: 'center', gap: 10 }}>
            <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.leaf, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: colors.leafTint }}>
              <Icon sf="checkmark" md="check" size={34} color={colors.white} weight="bold" />
            </View>
            <Text accessibilityRole="header" style={[text.title3, { color: colors.onLeaf, fontFamily: fonts.heavy }]}>Thanh toán thành công</Text>
            <Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1} style={[sign.figure, { color: colors.ink }, tabular]}>{formatVnd(item.amount)}</Text>
          </View>
        }
        stub={
          <View style={{ gap: 14 }}>
            <KeyValueList
              rows={[
                { label: 'Kỳ phí', value: item.periodLabel },
                { label: 'Ô vỉa hè', value: <Plate code={contract.slotCode} /> },
                item.paidAt ? { label: 'Thanh toán lúc', value: formatVietnamDateTime(item.paidAt) } : null,
                item.invoiceNumber ? { label: 'Hoá đơn', value: item.invoiceNumber, mono: true } : null,
              ]}
            />
            {item.invoiceId && item.invoiceNumber ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button label="Xem hoá đơn" icon={{ sf: 'doc.text', md: 'receipt_long' }} onPress={() => router.push(`/vendor/finance/invoices/${item.invoiceId}` as Href)} style={{ flex: 1 }} />
                <Button
                  label="PDF"
                  variant="secondary"
                  icon={{ sf: 'square.and.arrow.down', md: 'download' }}
                  loading={downloading}
                  onPress={async () => {
                    setDownloading(true);
                    await shareProtectedFile(`/vendor/finance/invoices/${item.invoiceId}/pdf`, `${item.invoiceNumber}.pdf`, 'application/pdf');
                    setDownloading(false);
                  }}
                />
              </View>
            ) : (
              <Text style={[text.footnote, { color: colors.muted, textAlign: 'center' }]}>Hoá đơn đang được phát hành…</Text>
            )}
          </View>
        }
      />
      {next ? (
        <Pressable onPress={() => router.push(`/vendor/finance/contracts/${contract.contractId}` as Href)} accessibilityRole="button">
          {({ pressed }) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, minHeight: 72, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: pressed ? colors.kerbPaint : colors.card, boxShadow: shadow.card }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandTint, alignItems: 'center', justifyContent: 'center' }}>
                <Icon sf="calendar" md="calendar_month" size={19} color={colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[text.caption, { color: colors.muted }]}>Kỳ tiếp theo</Text>
                <Text style={{ fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.ink }}>{next.periodLabel}</Text>
                <Text style={[text.footnote, { color: colors.muted }, tabular]}>Hạn {formatDay(next.dueDate)}</Text>
              </View>
              <Text maxFontSizeMultiplier={1.4} style={[sign.price, { color: colors.ink }, tabular]}>{formatVnd(next.amount)}</Text>
              <Icon sf="chevron.right" md="chevron_right" size={13} color={colors.muted} />
            </View>
          )}
        </Pressable>
      ) : null}
    </Screen>
  );
}

/**
 * V27 Nộp phạt (FEE-04). A fine is paid to the State Treasury, not through StreetBiz: the notice,
 * how to pay, then the receipt for the ward to check. Only the ward marks the fine as paid, after
 * matching the receipt with the Treasury; nothing on this screen does.
 */
export function PenaltyPaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const penaltyId = Number(id);
  const treasury = usePenaltyTreasury(penaltyId);

  if (treasury.isPending) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Nộp phạt' }} />
        <Skeleton height={300} radius={radius.pass} />
        <ListSkeleton rows={2} height={90} />
      </Screen>
    );
  }
  if (treasury.isError) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Nộp phạt' }} />
        <ErrorState error={treasury.error} onRetry={() => void treasury.refetch()} />
      </Screen>
    );
  }
  const fine = treasury.data;
  const paid = fine.penaltyStatus === 'PAID';
  const unpaid = fine.penaltyStatus === 'UNPAID';

  return (
    <Screen
      gap={18}
      onRefresh={() => void treasury.refetch()}
      refreshing={treasury.isRefetching}
      footer={<Button label="Về Tài chính" variant="secondary" size={56} onPress={() => router.dismissTo('/vendor/finance' as Href)} />}
    >
      <Stack.Screen options={{ title: 'Nộp phạt' }} />
      <Slip
        caption="Biên bản xử phạt"
        title={fine.violationLabel}
        amount={fine.amount}
        danger
        rows={[
          fine.slotCode ? { label: 'Ô vỉa hè', value: <Plate code={fine.slotCode} /> } : null,
          fine.decisionNumber ? { label: 'Quyết định', value: fine.decisionNumber, mono: true } : null,
          fine.amountBeforeRelief ? { label: 'Đã giảm từ', value: `${formatVnd(fine.amountBeforeRelief)}${fine.reliefDecisionNumber ? ` (QĐ ${fine.reliefDecisionNumber})` : ''}` } : null,
          unpaid && fine.dueDate ? { label: 'Hạn nộp', value: formatVietnamDate(fine.dueDate) } : null,
          fine.wardName ? { label: 'Phường', value: fine.wardName } : null,
          { label: 'Lập ngày', value: formatVietnamDate(fine.issuedAt) },
        ]}
        pill={paid ? { label: 'Đã nộp', tone: 'ok' } : unpaid ? { label: 'Chưa nộp', tone: 'danger' } : { label: statusLabel(fine.penaltyStatus).label, tone: 'neutral' }}
      />
      {unpaid && fine.daysLate ? (
        <Banner tone="warning" title={`Đã quá hạn ${fine.daysLate} ngày`}>
          {`Nộp chậm phải nộp thêm 0,05% tiền phạt cho mỗi ngày chậm (Điều 78 Luật XLVPHC)${fine.lateAmount ? `, tạm tính ${formatVnd(fine.lateAmount)}` : ''}.`}
        </Banner>
      ) : null}
      {fine.latestReceipt ? <ReceiptStatus receipt={fine.latestReceipt} /> : null}
      {paid ? <Banner tone="success">Phường đã ghi nhận khoản phạt này là đã nộp. Hoá đơn nằm trong mục Hoá đơn.</Banner> : null}
      {fine.canSubmit ? (
        <>
          <TreasuryGuide instructions={fine.instructions} account={fine.treasuryAccount} transferContent={fine.transferContent} />
          <ReceiptForm penaltyId={penaltyId} issuedAt={fine.issuedAt} />
        </>
      ) : null}
      <Banner tone="neutral" title="Về biên bản này">
        Mức phạt do cán bộ Phường quyết định theo khung quy định. Tiền phạt nộp vào Kho bạc Nhà nước, không nộp qua StreetBiz.
      </Banner>
    </Screen>
  );
}

/**
 * A paper slip (v5 `Pass`): what it is for and the amount in sign figures above the tear, the
 * facts below it. Orange band for a fee, red for a fine.
 */
function Slip({
  caption,
  title,
  amount,
  rows,
  pill,
  danger,
}: {
  caption: string;
  title: string;
  amount: number;
  rows: Parameters<typeof KeyValueList>[0]['rows'];
  pill: { label: string; tone: 'ok' | 'pending' | 'danger' | 'neutral' } | null;
  danger?: boolean;
}) {
  return (
    <Pass
      accent={danger ? colors.danger : colors.brand}
      head={
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <Text style={{ fontFamily: fonts.heavy, fontSize: 14, color: danger ? colors.onDanger : colors.primary }}>{caption}</Text>
            {pill ? <StatusPill label={pill.label} tone={pill.tone} /> : null}
          </View>
          <Text style={{ fontFamily: fonts.bold, fontSize: 16.5, lineHeight: 22, color: colors.ink }}>{title}</Text>
          <Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1} style={[sign.figure, { color: colors.ink }, tabular]}>
            {formatVnd(amount)}
          </Text>
        </View>
      }
      stub={<KeyValueList rows={rows} />}
    />
  );
}

/** The amount being paid, in sign figures, beside the pay button in the pinned footer. */
function PayBar({ amount, children }: { amount: number; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ flexShrink: 1 }}>
        <Text style={[text.caption, { color: colors.muted }]}>Số tiền</Text>
        <Text maxFontSizeMultiplier={1.4} style={[sign.price, { fontSize: 21, lineHeight: 26, color: colors.ink }, tabular]}>{formatVnd(amount)}</Text>
      </View>
      {children}
    </View>
  );
}
