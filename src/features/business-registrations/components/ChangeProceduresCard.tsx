import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Card, SectionHeader } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { registrationChangeApi, type ApiChangeRequest, type ApiRegistration } from '@/core/api';
import { colors, fonts, radius, text } from '@/theme';
import { formatDate } from '@/utils/format';
import { canStop, proceduresFor, type ProcedureKind } from '../change-procedures';

export const changeRequestsKey = (registrationId: number) => ['vendor-registrations', registrationId, 'change-requests'] as const;

const procedureHref = (registrationId: number, kind: ProcedureKind, target?: number) =>
  `/vendor/home/registrations/${registrationId}/procedure?kind=${kind}${target ? `&target=${target}` : ''}` as Href;

/**
 * Bước 9 "Thủ tục sau đăng ký": change, suspend, resume, terminate, re-issue, and "Dừng thủ tục"
 * (Mẫu số 6) for anything undecided; each opens its own form screen. Then the requests filed so far,
 * with the PDF of their form. Same rules and words as the web client.
 */
export function ChangeProceduresCard({ registration }: { registration: ApiRegistration }) {
  const id = registration.registrationId;
  const status = registration.registrationStatus;
  const requests = useQuery({ queryKey: changeRequestsKey(id), queryFn: () => registrationChangeApi.list(id) });
  const history = useQuery({
    queryKey: ['vendor-registrations', id, 'history'],
    queryFn: () => registrationChangeApi.history(id),
    enabled: status === 'APPROVED' || status === 'SUSPENDED' || status === 'TERMINATED',
  });
  const [opening, setOpening] = useState<number | null>(null);

  const actions = proceduresFor(status);
  const list = requests.data ?? [];
  if (actions.length === 0 && list.length === 0) return null;
  const suspension = list.find((r) => r.kind === 'SUSPEND' && r.status === 'RECORDED');

  const openForm = async (r: ApiChangeRequest) => {
    setOpening(r.id);
    await shareProtectedFile(registrationChangeApi.formPath(id, r.id), `${r.form.replace(/\s+/g, '-')}-${r.id}.pdf`, 'application/pdf');
    setOpening(null);
  };

  return (
    <Card style={{ gap: 12, padding: 18 }}>
      <SectionHeader title="Thủ tục sau đăng ký" />
      {status === 'SUSPENDED' && suspension?.toDate ? (
        <Text accessibilityRole="text" style={[text.callout, { padding: 12, borderRadius: radius.photo, backgroundColor: colors.mangoTint, color: colors.onMango }]}>
          Đang tạm ngừng kinh doanh đến hết ngày {formatDate(suspension.toDate)}.
        </Text>
      ) : null}
      {actions.some((a) => a.kind === 'STOP_FILE') ? (
        <Text style={[text.callout, { color: colors.ink }]}>Hồ sơ đang được phường xử lý.</Text>
      ) : null}
      {actions.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {actions.map((a) => (
            <Button
              key={a.kind}
              label={a.label}
              variant={a.danger ? 'danger' : 'secondary'}
              onPress={() => router.push(procedureHref(id, a.kind))}
              style={{ flexGrow: 1, flexBasis: '45%' }}
            />
          ))}
        </View>
      ) : null}

      {list.map((r) => (
        <View key={r.id} style={{ gap: 4, padding: 12, borderRadius: radius.photo, borderCurve: 'continuous', backgroundColor: colors.kerbPaint }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <Text style={[text.callout, { flexShrink: 1, fontFamily: fonts.bold, color: colors.ink }]}>
              {r.kindLabel} <Text style={{ fontFamily: fonts.regular, color: colors.muted }}>({r.form})</Text>
            </Text>
            <Text style={[text.footnote, { fontFamily: fonts.bold, color: colors.primary }]}>{r.statusLabel}</Text>
          </View>
          <Text style={[text.footnote, { color: colors.muted }]}>
            Nộp ngày {formatDate(r.createdAt)}
            {r.receiptNumber ? ` · Số tiếp nhận ${r.receiptNumber}` : ''}
            {r.dueDate ? ` · Hẹn trả ${formatDate(r.dueDate)}` : ''}
          </Text>
          {r.changes.map((c) => (
            <Text key={c.field} style={[text.footnote, { color: colors.ink }]}>
              {c.label}: {c.oldValue || '(trống)'} → {c.newValue}
            </Text>
          ))}
          {r.decisionReason ? <Text style={[text.footnote, { color: colors.ink }]}>Phường: {r.decisionReason}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 16, marginTop: 2 }}>
            <Pressable accessibilityRole="button" hitSlop={8} disabled={opening !== null} onPress={() => void openForm(r)}>
              <Text style={{ fontFamily: fonts.heavy, fontSize: 14, color: colors.primary }}>{opening === r.id ? 'Đang tải…' : 'Tải mẫu (PDF)'}</Text>
            </Pressable>
            {canStop(r) ? (
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push(procedureHref(id, 'STOP_REQUEST', r.id))}>
                <Text style={{ fontFamily: fonts.heavy, fontSize: 14, color: colors.primary }}>Dừng thủ tục</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ))}

      {(history.data ?? []).length > 0 ? (
        <Text style={[text.footnote, { color: colors.muted }]}>
          Đã đăng ký thay đổi {history.data!.length} lần; phường lưu lại nội dung trước mỗi lần thay đổi.
        </Text>
      ) : null}
    </Card>
  );
}
