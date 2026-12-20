import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Card, SectionHeader } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { showToast } from '@/components/feedback/Toast';
import { DateField } from '@/components/forms/DateField';
import { TextField } from '@/components/forms/TextField';
import {
  errorMessage,
  OPEN_CHANGE_STATUSES,
  registrationChangeApi,
  WITH_WARD_STATUSES,
  type ApiChangeRequest,
  type ApiRegistration,
  type FileChangeBody,
} from '@/core/api';
import { colors, text } from '@/theme';
import { formatVietnamDate } from '@/utils/format';

type Mode = 'CHANGE' | 'SUSPEND' | 'RESUME' | 'TERMINATE' | 'REISSUE' | 'STOP_FILE' | { stop: ApiChangeRequest };

const TITLES: Record<string, string> = {
  CHANGE: 'Thay đổi thông tin (Mẫu số 2)',
  SUSPEND: 'Tạm ngừng kinh doanh (Mẫu số 3)',
  RESUME: 'Tiếp tục kinh doanh trước thời hạn (Mẫu số 3)',
  TERMINATE: 'Chấm dứt hoạt động (Mẫu số 4)',
  REISSUE: 'Cấp lại Giấy chứng nhận (Mẫu số 5)',
  STOP: 'Dừng thủ tục (Mẫu số 6)',
};

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Bước 9: change, suspend, resume, terminate, re-issue (Mẫu số 2–5) once the certificate is issued,
 * and "Dừng thủ tục" (Mẫu số 6) for a file or request the ward has not decided.
 */
export function ChangeProcedures({ registration, onChanged }: { registration: ApiRegistration; onChanged: () => void }) {
  const client = useQueryClient();
  const id = registration.registrationId;
  const status = registration.registrationStatus;
  const key = ['vendor-registrations', id, 'change-requests'];
  const requests = useQuery({ queryKey: key, queryFn: () => registrationChangeApi.list(id) });
  const [mode, setMode] = useState<Mode | null>(null);
  const [reason, setReason] = useState('');
  const [fromDate, setFromDate] = useState(today());
  const [toDate, setToDate] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [businessLine, setBusinessLine] = useState('');
  const [capital, setCapital] = useState('');

  const file = useMutation({
    mutationFn: (body: FileChangeBody) => registrationChangeApi.file(id, body),
    onSuccess: (data) => {
      void client.invalidateQueries({ queryKey: key });
      onChanged();
      setMode(null);
      setReason('');
      showToast(data.status === 'RECORDED' ? `Đã ghi nhận: ${data.kindLabel}` : `Đã gửi phường: ${data.kindLabel}`);
    },
    onError: (err) => showToast(errorMessage(err)),
  });

  const active = status === 'APPROVED' || status === 'SUSPENDED';
  const undecided = WITH_WARD_STATUSES.includes(status) || status === 'MORE_INFORMATION_REQUIRED';
  const list = requests.data ?? [];
  if (!active && !undecided && list.length === 0) return null;
  const suspension = list.find((r) => r.kind === 'SUSPEND' && r.status === 'RECORDED');

  const submit = () => {
    if (mode === null) return;
    const why = reason.trim() || undefined;
    let body: FileChangeBody;
    if (mode === 'STOP_FILE') body = { kind: 'WITHDRAW_PROCEDURE', reason: why };
    else if (typeof mode === 'object') body = { kind: 'WITHDRAW_PROCEDURE', targetChangeRequestId: mode.stop.id, reason: why };
    else if (mode === 'CHANGE')
      body = {
        kind: 'CHANGE',
        reason: why,
        change: {
          name: name.trim() || undefined,
          address: address.trim() || undefined,
          businessLine: businessLine.trim() || undefined,
          capitalAmount: capital.trim() ? Number(capital.replace(/\D/g, '')) : undefined,
        },
      };
    else if (mode === 'SUSPEND') body = { kind: 'SUSPEND', fromDate, toDate, reason: why };
    else if (mode === 'RESUME') body = { kind: 'RESUME', fromDate: today(), reason: why };
    else body = { kind: mode, reason: why };
    file.mutate(body);
  };

  const title = mode === null ? '' : typeof mode === 'object' || mode === 'STOP_FILE' ? TITLES.STOP : TITLES[mode];

  return (
    <Card style={{ gap: 12, padding: 18 }}>
      <SectionHeader title="Thủ tục sau đăng ký" />
      {status === 'SUSPENDED' && suspension?.toDate ? (
        <Text style={[text.callout, { color: colors.ink }]}>
          Đang tạm ngừng kinh doanh đến hết ngày {formatVietnamDate(suspension.toDate)}.
        </Text>
      ) : null}

      {mode === null ? (
        <View style={{ gap: 8 }}>
          {status === 'APPROVED' ? (
            <>
              <Button label="Thay đổi thông tin" variant="secondary" onPress={() => setMode('CHANGE')} />
              <Button label="Tạm ngừng" variant="secondary" onPress={() => setMode('SUSPEND')} />
            </>
          ) : null}
          {status === 'SUSPENDED' ? (
            <Button label="Tiếp tục kinh doanh" variant="secondary" onPress={() => setMode('RESUME')} />
          ) : null}
          {active ? (
            <>
              <Button label="Cấp lại Giấy chứng nhận" variant="secondary" onPress={() => setMode('REISSUE')} />
              <Button label="Chấm dứt" variant="danger" onPress={() => setMode('TERMINATE')} />
            </>
          ) : null}
          {undecided ? <Button label="Dừng thủ tục" variant="secondary" onPress={() => setMode('STOP_FILE')} /> : null}
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <Text accessibilityRole="header" style={[text.headline, { color: colors.ink }]}>
            {title}
          </Text>
          {mode === 'TERMINATE' ? (
            <Text style={[text.footnote, { color: colors.muted }]}>
              Quầy sẽ bị ẩn khỏi bản đồ và không nhận đơn mới. Không thực hiện được khi còn hợp đồng thuê ô hoặc nợ phí thuê ô (HKD-14).
            </Text>
          ) : null}
          {mode === 'CHANGE' ? (
            <>
              <Text style={[text.footnote, { color: colors.muted }]}>Chỉ điền nội dung muốn thay đổi.</Text>
              <TextField label="Tên hộ kinh doanh mới" value={name} onChangeText={setName} maxLength={150} optional />
              <TextField label="Địa chỉ trụ sở mới" value={address} onChangeText={setAddress} maxLength={300} optional />
              <TextField label="Ngành, nghề kinh doanh" value={businessLine} onChangeText={setBusinessLine} maxLength={300} optional />
              <TextField label="Vốn kinh doanh (đồng)" value={capital} onChangeText={setCapital} keyboardType="number-pad" optional />
            </>
          ) : null}
          {mode === 'SUSPEND' ? (
            <>
              <DateField label="Tạm ngừng từ ngày" value={fromDate} onChange={setFromDate} minimumDate={new Date()} />
              <DateField label="Đến hết ngày" value={toDate} onChange={setToDate} minimumDate={new Date()} />
            </>
          ) : null}
          <TextField label="Lý do" value={reason} onChangeText={setReason} maxLength={500} multiline />
          <Button label="Gửi" variant={mode === 'TERMINATE' ? 'danger' : 'primary'} loading={file.isPending} onPress={submit} />
          <Button label="Huỷ" variant="secondary" onPress={() => setMode(null)} />
        </View>
      )}

      {list.map((r) => (
        <View key={r.id} style={{ gap: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.separator }}>
          <Text style={[text.callout, { color: colors.ink, fontWeight: '600' }]}>
            {r.kindLabel} ({r.form}) · {r.statusLabel}
          </Text>
          <Text style={[text.footnote, { color: colors.muted }]}>
            Nộp ngày {formatVietnamDate(r.createdAt)}
            {r.receiptNumber ? ` · Số tiếp nhận ${r.receiptNumber}` : ''}
          </Text>
          {r.changes.map((c) => (
            <Text key={c.field} style={[text.footnote, { color: colors.ink }]}>
              {c.label}: {c.oldValue || '(trống)'} → {c.newValue}
            </Text>
          ))}
          {r.decisionReason ? <Text style={[text.footnote, { color: colors.ink }]}>Phường: {r.decisionReason}</Text> : null}
          <Button
            label="Tải mẫu (PDF)"
            variant="secondary"
            icon={{ sf: 'arrow.down.doc', md: 'download' }}
            onPress={() => void shareProtectedFile(registrationChangeApi.formPath(id, r.id), `mau-${r.id}.pdf`, 'application/pdf')}
          />
          {OPEN_CHANGE_STATUSES.includes(r.status) && r.kind !== 'WITHDRAW_PROCEDURE' ? (
            <Button label="Dừng thủ tục" variant="secondary" onPress={() => setMode({ stop: r })} />
          ) : null}
        </View>
      ))}
    </Card>
  );
}
