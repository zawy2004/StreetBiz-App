import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import { KeyValueList, type KeyValue } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { Chip } from '@/components/common/Chip';
import { Icon } from '@/components/common/Icon';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { colors, fonts, radius, shadow, text } from '@/theme';
import { formatVnd } from '@/utils/format';
import type { RevocationSettlement } from '../sanction-api';
import { DOCX, day } from '../sanction-view';

// The parts the household's and the ward's sanction screens share.

/** A heading inside a screen (heavy, with an optional one-line note). */
export function Heading({ title, note }: { title: string; note?: string }) {
  return (
    <View style={{ gap: 2, marginTop: 6 }}>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 19, lineHeight: 25, color: colors.ink }}>{title}</Text>
      {note ? <Text style={[text.footnote, { color: colors.muted }]}>{note}</Text> : null}
    </View>
  );
}

/** A white surface for one part of a file. */
export function Panel({ title, aside, children }: { title?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ padding: 16, gap: 12, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text accessibilityRole="header" style={{ flex: 1, fontFamily: fonts.heavy, fontSize: 16.5, lineHeight: 22, color: colors.ink }}>{title}</Text>
          {aside}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** The rows of a file; a row whose value is empty is left out. */
export const facts = (rows: [string, string | null | undefined][]): KeyValue[] =>
  rows.filter(([, v]) => v != null && v !== '').map(([label, value]) => ({ label, value: value! }));

/** What happens next, in the server's own words. */
export function NextStep({ words }: { words: string }) {
  if (!words) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 8, padding: 12, borderRadius: radius.card - 6, backgroundColor: colors.kerbPaint }}>
      <Icon sf="arrow.right.circle.fill" md="arrow_circle_right" size={18} color={colors.primary} />
      <Text style={[text.footnote, { flex: 1, color: colors.ink }]}>{words}</Text>
    </View>
  );
}

/** A .docx the server drafts (đơn, thông báo, quyết định), opened in the phone's own viewer. */
export function DocumentButton({ label, path, fileName }: { label: string; path: string; fileName: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      label={label}
      variant="secondary"
      icon={{ sf: 'doc.text.fill', md: 'description' }}
      loading={busy}
      onPress={async () => {
        setBusy(true);
        await shareProtectedFile(path, fileName, DOCX);
        setBusy(false);
      }}
    />
  );
}

/** The money of a revocation, as frozen in the decision or as it would be if decided today. */
export function SettlementCard({ settlement: s, title = 'Tiền thuê và tiền đặt cọc' }: { settlement: RevocationSettlement; title?: string }) {
  return (
    <Panel title={title}>
      <Text style={[text.footnote, { color: colors.muted }]}>
        {s.frozen ? 'Đã chốt theo quyết định thu hồi.' : 'Tính như thể quyết định hôm nay; con số chốt khi có quyết định.'}
      </Text>
      <KeyValueList
        rows={[
          { label: 'Số ngày chưa dùng của kỳ hiện tại', value: `${s.unusedDays} ngày` },
          { label: 'Tiền thuê hoàn lại', value: formatVnd(s.rentRefund), emphasis: true },
          { label: 'Tiền đặt cọc đã nộp', value: formatVnd(s.depositPaid) },
          { label: 'Phí thuê còn nợ (trừ vào cọc)', value: formatVnd(s.outstandingFees) },
          { label: 'Tiền cọc dự kiến hoàn', value: formatVnd(s.depositRefundEstimate), emphasis: true },
        ]}
      />
      {s.depositRefundDueOn ? (
        <Text style={[text.footnote, { color: colors.muted }]}>{`Hoàn cọc chậm nhất ngày ${day(s.depositRefundDueOn)} (15 ngày sau hạn bàn giao ô).`}</Text>
      ) : null}
      {s.notes.map((n) => (
        <Text key={n} style={[text.caption, { color: colors.ink }]}>{`• ${n}`}</Text>
      ))}
    </Panel>
  );
}

export const counter = (value: string, max: number) => `${value.trim().length}/${max} ký tự`;

/** A form for one step: its fields, then the confirming button. */
export function StepForm({
  title,
  confirmLabel,
  danger,
  disabled,
  pending,
  onConfirm,
  children,
}: {
  title: string;
  confirmLabel: string;
  danger?: boolean;
  disabled: boolean;
  pending: boolean;
  onConfirm: () => void;
  children: ReactNode;
}) {
  return (
    <Panel title={title}>
      {children}
      <Button label={confirmLabel} variant={danger ? 'danger' : 'sign'} loading={pending} disabled={disabled || pending} onPress={onConfirm} />
    </Panel>
  );
}

/** Choices shown as chips, one selected (role radio). */
export function Choice<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} accessibilityRole="radio" selected={value === o.value} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}
