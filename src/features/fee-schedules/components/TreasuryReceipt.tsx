import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { CopyButton } from '@/components/common/CopyButton';
import { Icon } from '@/components/common/Icon';
import { ProtectedFileTile } from '@/components/common/ProtectedFile';
import { Banner } from '@/components/feedback/Banner';
import { showToast } from '@/components/feedback/Toast';
import { DateField } from '@/components/forms/DateField';
import { useFilePicker } from '@/components/forms/FileSourceSheet';
import { TextField } from '@/components/forms/TextField';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage, type PenaltyReceiptDto, type SubmitPenaltyReceiptBody, type TreasuryAccountDto } from '@/core/api';
import type { PickedFile } from '@/core/api/upload';
import { vendorRegistrationApi } from '@/core/api/vendor-registration-api';
import { colors, fonts, radius, shadow, tabular, text } from '@/theme';
import { formatVietnamDate, formatVietnamDateTime } from '@/utils/format';
import { hcmDay } from '../finance-view';
import { useSubmitPenaltyReceipt } from '../useFinance';

/** Evidence uploads are capped by the server at 5 MB (JPG, PNG, WEBP, PDF). */
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

const RECEIPT_STATE = {
  SUBMITTED: { label: 'Chờ phường kiểm tra', tone: 'pending' },
  ACCEPTED: { label: 'Phường đã ghi nhận', tone: 'ok' },
  REJECTED: { label: 'Chưa được chấp nhận', tone: 'danger' },
} as const;

/** "YYYY-MM-DD" → that day at local midnight (the date picker's bounds). */
const localDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1);
};

const card = { padding: 16, gap: 12, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card } as const;

/**
 * "Cách nộp": the Treasury account the ward's decision names and the transfer description that
 * tells the Treasury which decision the money is for (each with a copy button), then the
 * instructions from the server, in order.
 */
export function TreasuryGuide({ instructions, account, transferContent }: { instructions: string[]; account?: TreasuryAccountDto | null; transferContent?: string }) {
  return (
    <View style={card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon sf="building.columns.fill" md="account_balance" size={20} color={colors.primary} />
        <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 17, color: colors.ink }}>
          Nộp tiền phạt vào Kho bạc
        </Text>
      </View>
      {account?.accountNumber ? (
        <View style={{ gap: 8, padding: 12, borderRadius: radius.control, backgroundColor: colors.sunken }}>
          <CopyLine label="Số tài khoản Kho bạc" value={account.accountNumber} what="số tài khoản" mono />
          {account.accountName ? <CopyLine label="Đơn vị nhận" value={account.accountName} /> : null}
          {account.bankName ? <CopyLine label="Ngân hàng" value={account.bankName} /> : null}
          {transferContent ? <CopyLine label="Nội dung nộp" value={transferContent} what="nội dung nộp" mono /> : null}
        </View>
      ) : null}
      {instructions.map((line, index) => (
        <View key={line} style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.brandTint, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={[{ fontFamily: fonts.code, fontSize: 15, color: colors.primary }, tabular]}>{index + 1}</Text>
          </View>
          <Text style={[text.callout, { flex: 1, paddingTop: 4, color: colors.ink }]}>{line}</Text>
        </View>
      ))}
    </View>
  );
}

function CopyLine({ label, value, what, mono }: { label: string; value: string; what?: string; mono?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={[text.caption, { color: colors.muted }]}>{label}</Text>
        <Text selectable style={[mono ? { fontFamily: fonts.code, fontSize: 16.5 } : text.subhead, tabular, { color: colors.ink }]}>{value}</Text>
      </View>
      {what ? <CopyButton value={value} what={what} /> : null}
    </View>
  );
}

/** The household's latest receipt: where it stands with the ward, and the ward's reason if it was turned down. */
export function ReceiptStatus({ receipt }: { receipt: PenaltyReceiptDto }) {
  const state = RECEIPT_STATE[receipt.status];
  return (
    <View style={card} accessibilityLabel="Biên lai đã gửi">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 17, color: colors.ink }}>
          Biên lai đã gửi
        </Text>
        <StatusPill label={state.label} tone={state.tone} />
      </View>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <ProtectedFileTile fileUrl={receipt.receiptUrl} label="Biên lai" />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[text.footnote, { color: colors.muted }]}>Ngày nộp</Text>
          <Text style={[text.subhead, tabular, { color: colors.ink }]}>{formatVietnamDate(receipt.paidOn)}</Text>
          {receipt.reference ? (
            <>
              <Text style={[text.footnote, { color: colors.muted }]}>Số chứng từ</Text>
              <Text style={[text.subhead, { color: colors.ink }]}>{receipt.reference}</Text>
            </>
          ) : null}
          <Text style={[text.footnote, tabular, { color: colors.muted }]}>Gửi lúc {formatVietnamDateTime(receipt.submittedAt)}</Text>
        </View>
      </View>
      {receipt.status === 'SUBMITTED' ? (
        <Text style={[text.footnote, { color: colors.ink }]}>
          Phường sẽ đối chiếu biên lai với Kho bạc rồi ghi nhận khoản phạt là đã nộp. Bạn sẽ nhận thông báo khi có kết quả.
        </Text>
      ) : null}
      {receipt.status === 'REJECTED' ? (
        <Banner tone="danger">
          {`Phường chưa chấp nhận biên lai này${receipt.reviewNote ? `: ${receipt.reviewNote}` : '.'} Bạn có thể gửi lại biên lai khác.`}
        </Banner>
      ) : null}
    </View>
  );
}

/**
 * Sends the Treasury receipt: the file (uploaded first, once), the day paid and an optional
 * voucher number. The ward checks it against the Treasury; nothing here marks the fine as paid.
 */
export function ReceiptForm({ penaltyId, issuedAt, now = new Date() }: { penaltyId: number; issuedAt: string; now?: Date }) {
  const submit = useSubmitPenaltyReceipt(penaltyId);
  const picker = useFilePicker();
  const today = hcmDay(now);
  const earliest = hcmDay(issuedAt);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // The upload survives a failed submit, so retrying does not store the same file twice.
  const uploaded = useRef<{ file: PickedFile; url: string } | null>(null);

  const dateError = paidOn < earliest || paidOn > today ? 'Ngày nộp phải từ ngày lập biên bản đến hôm nay.' : undefined;

  const choose = async () => {
    const picked = await picker.pick('Biên lai nộp Kho bạc', true);
    if (!picked) return;
    if (picked.size != null && picked.size > MAX_RECEIPT_BYTES) {
      setProblem('Tệp tối đa 5 MB.');
      return;
    }
    setProblem(null);
    setFile(picked);
  };

  const send = async () => {
    if (!file) {
      setProblem('Chọn ảnh hoặc PDF biên lai nộp Kho bạc.');
      return;
    }
    if (dateError || sending) return;
    setSending(true);
    setProblem(null);
    try {
      if (uploaded.current?.file !== file) {
        const stored = await vendorRegistrationApi.uploadEvidenceFile(file);
        uploaded.current = { file, url: stored.fileUrl };
      }
      const body: SubmitPenaltyReceiptBody = {
        receiptUrl: uploaded.current.url,
        reference: reference.trim() || null,
        paidOn,
        note: note.trim() || null,
      };
      await submit.mutateAsync(body);
      showToast('Đã gửi biên lai cho phường');
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={[card, { gap: 16 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon sf="arrow.up.doc.fill" md="upload_file" size={20} color={colors.primary} />
        <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 17, color: colors.ink }}>
          Gửi biên lai
        </Text>
      </View>
      <Pressable
        onPress={() => void choose()}
        accessibilityRole="button"
        accessibilityLabel={file ? `Biên lai: ${file.name}. Đổi tệp` : 'Chọn ảnh hoặc PDF biên lai'}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          minHeight: 64,
          padding: 14,
          borderRadius: radius.control,
          borderCurve: 'continuous',
          backgroundColor: pressed ? colors.pressed : colors.kerbPaint,
          borderWidth: 2,
          borderStyle: file ? 'solid' : 'dashed',
          borderColor: problem && !file ? colors.danger : colors.brandLight,
        })}
      >
        <Icon sf={file ? 'doc.fill' : 'camera.fill'} md={file ? 'description' : 'photo_camera'} size={22} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.ink }}>
            {file ? file.name : 'Chụp hoặc chọn biên lai'}
          </Text>
          <Text style={[text.footnote, { color: colors.muted }]}>{file ? 'Bấm để đổi tệp' : 'Ảnh hoặc PDF, tối đa 5 MB'}</Text>
        </View>
      </Pressable>
      <DateField
        label="Ngày nộp"
        value={paidOn}
        onChange={setPaidOn}
        minimumDate={localDay(earliest)}
        maximumDate={localDay(today)}
        error={dateError}
      />
      <TextField label="Số chứng từ" optional value={reference} onChangeText={setReference} maxLength={100} editable={!sending} />
      <TextField label="Ghi chú cho phường" optional value={note} onChangeText={setNote} maxLength={500} multiline editable={!sending} />
      {problem ? <Banner tone="danger">{problem}</Banner> : null}
      <Button label={sending ? 'Đang gửi biên lai…' : 'Gửi biên lai cho phường'} size={56} loading={sending} onPress={() => void send()} />
      {picker.sheet}
    </View>
  );
}
