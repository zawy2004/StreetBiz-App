import { useEffect, useRef, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Button } from '@/components/common/Button';
import { CopyButton } from '@/components/common/CopyButton';
import { Icon } from '@/components/common/Icon';
import type { BankTransferDto } from '@/core/api';
import { colors, fonts, radius, shadow, tabular, text } from '@/theme';
import { formatVnd } from '@/utils/format';

/** How often a waiting transfer is checked with the server. */
export const BANK_TRANSFER_POLL_MS = 5_000;

/** Only an https page from the payment provider is ever opened. */
export function safeCheckoutUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** Calls `poll` every few seconds while `active`, and not while the app is in the background. */
export function useBankTransferPolling(active: boolean, poll: () => void, intervalMs = BANK_TRANSFER_POLL_MS) {
  const pollRef = useRef(poll);
  useEffect(() => {
    pollRef.current = poll;
  });
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'background') pollRef.current();
    }, intervalMs);
    // Back from the banking app: check at once rather than waiting for the next tick.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') pollRef.current();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [active, intervalMs]);
}

/**
 * "Chuyển khoản qua VietQR": the QR for the payer's banking app and the same details to type by
 * hand, each with a copy button. The transfer content is the payment code and is marked as required:
 * without it the money cannot be matched. Nothing here says the payment worked; the screen moves
 * on only when the server reports it.
 */
export function BankTransferPanel({
  transfer,
  checking = false,
  onCheck,
  children,
}: {
  transfer: BankTransferDto;
  checking?: boolean;
  onCheck: () => void;
  children?: ReactNode;
}) {
  const checkoutUrl = safeCheckoutUrl(transfer.checkoutUrl);
  const qrLabel = `Mã VietQR chuyển ${formatVnd(transfer.amount)} tới ${transfer.bankName} ${transfer.accountNumber}, nội dung ${transfer.transferContent}`;
  // `copy` is what lands on the clipboard: the amount as bare digits, ready to paste into a bank app.
  const rows: { label: string; value: string; strong?: boolean; copy?: string }[] = [
    { label: 'Ngân hàng', value: transfer.bankName },
    { label: 'Số tài khoản', value: transfer.accountNumber, copy: transfer.accountNumber },
    ...(transfer.accountName ? [{ label: 'Chủ tài khoản', value: transfer.accountName }] : []),
    { label: 'Số tiền', value: formatVnd(transfer.amount), copy: String(transfer.amount) },
    { label: 'Nội dung chuyển khoản', value: transfer.transferContent, strong: true, copy: transfer.transferContent },
  ];

  return (
    <View style={{ padding: 16, gap: 14, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ width: 42, height: 42, borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.brandTint, alignItems: 'center', justifyContent: 'center' }}>
          <Icon sf="qrcode" md="qr_code_2" size={22} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 17, color: colors.ink }}>
            Chuyển khoản qua VietQR
          </Text>
          <Text style={[text.footnote, { color: colors.muted }]}>Mở ứng dụng ngân hàng và quét mã. Hệ thống tự xác nhận khi tiền về tài khoản.</Text>
        </View>
      </View>

      {transfer.qrContent ? (
        <View accessible accessibilityRole="image" accessibilityLabel={qrLabel} style={{ alignSelf: 'center', padding: 12, borderRadius: radius.control, backgroundColor: colors.white }}>
          <QRCode value={transfer.qrContent} size={220} color={colors.ink} backgroundColor={colors.white} ecl="M" quietZone={0} />
        </View>
      ) : (
        <Text style={[text.footnote, { padding: 12, borderRadius: radius.control, backgroundColor: colors.sunken, color: colors.muted }]}>
          Không hiển thị được mã QR. Hãy chuyển khoản theo thông tin dưới đây{checkoutUrl ? ' hoặc mở trang thanh toán' : ''}.
        </Text>
      )}

      <View style={{ borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.sunken, paddingHorizontal: 14 }}>
        {rows.map((row, i) => (
          <View key={row.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.separator }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[text.caption, { color: colors.muted }]}>{row.label}</Text>
              <Text selectable style={[{ fontFamily: row.strong ? fonts.heavy : fonts.semibold, fontSize: row.strong ? 17 : 15.5, color: row.strong ? colors.primary : colors.ink }, tabular]}>
                {row.value}
              </Text>
            </View>
            {row.copy ? <CopyButton value={row.copy} what={row.label.toLowerCase()} /> : null}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Icon sf="info.circle.fill" md="info" size={16} color={colors.onMango} style={{ marginTop: 2 }} />
        <Text style={[text.footnote, { flex: 1, color: colors.onMango }]}>
          Giữ nguyên nội dung {transfer.transferContent} và đúng số tiền. Thiếu hoặc sai nội dung, hệ thống không nhận ra khoản của bạn.
        </Text>
      </View>

      {checkoutUrl ? (
        <Pressable onPress={() => void Linking.openURL(checkoutUrl)} accessibilityRole="link" style={{ alignSelf: 'center', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12 }}>
          <Icon sf="arrow.up.right.square" md="open_in_new" size={16} color={colors.primary} />
          <Text style={{ fontFamily: fonts.bold, fontSize: 14.5, color: colors.primary }}>Mở trang thanh toán</Text>
        </Pressable>
      ) : null}

      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <ActivityIndicator size="small" color={colors.cta} />
        <Text style={[text.footnote, { flex: 1, color: colors.ink }]}>{checking ? 'Đang kiểm tra với ngân hàng…' : 'Đang chờ tiền về. Ứng dụng tự kiểm tra mỗi 5 giây.'}</Text>
      </View>
      <Button label="Tôi đã chuyển khoản, kiểm tra ngay" variant="secondary" loading={checking} onPress={onCheck} />
      {children}
    </View>
  );
}
