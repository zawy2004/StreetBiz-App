import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { Button } from '@/components/common/Button';
import { showToast } from '@/components/feedback/Toast';
import { DateField } from '@/components/forms/DateField';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { StatusHeader } from '@/components/native/StatusHeader';
import { errorMessage, registrationChangeApi } from '@/core/api';
import { colors, text } from '@/theme';
import {
  buildProcedureBody,
  isProcedureKind,
  PROCEDURE_NOTES,
  PROCEDURE_TITLES,
  procedureErrors,
  type ProcedureForm,
} from '../change-procedures';
import { changeRequestsKey } from '../components/ChangeProceduresCard';

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Bước 9: one procedure after the certificate (Mẫu số 2–6) in its own screen, the web's dialog.
 * The server checks the rules (HKD-14 rentals and debts, dates, what may change) and returns every
 * error at once; they are shown above the button.
 */
export function ChangeProcedureScreen() {
  const { id, kind: rawKind, target } = useLocalSearchParams<{ id: string; kind?: string; target?: string }>();
  const registrationId = Number(id);
  const kind = isProcedureKind(rawKind) ? rawKind : 'CHANGE';
  const client = useQueryClient();
  const [form, setForm] = useState<ProcedureForm>({
    reason: '',
    fromDate: todayIso(),
    toDate: '',
    name: '',
    address: '',
    businessLine: '',
    capital: '',
    targetId: target ? Number(target) : undefined,
  });
  const [shown, setShown] = useState(false);
  const errors = shown ? procedureErrors(kind, form) : {};
  const set = (key: keyof ProcedureForm) => (v: string) => setForm((f) => ({ ...f, [key]: v }));

  const file = useMutation({
    mutationFn: () => registrationChangeApi.file(registrationId, buildProcedureBody(kind, form, todayIso())),
    onSuccess: (data) => {
      void client.invalidateQueries({ queryKey: changeRequestsKey(registrationId) });
      void client.invalidateQueries({ queryKey: ['vendor-registrations'] });
      void client.invalidateQueries({ queryKey: ['vendor-level'] });
      showToast(data.status === 'RECORDED' ? `Đã ghi nhận: ${data.kindLabel}.` : `Đã gửi phường: ${data.kindLabel}.`);
      router.back();
    },
  });

  const send = () => {
    setShown(true);
    if (Object.keys(procedureErrors(kind, form)).length > 0) return;
    file.mutate();
  };

  const note = PROCEDURE_NOTES[kind];
  return (
    <Screen
      gap={16}
      footer={
        <Button label="Gửi" size={56} variant={kind === 'TERMINATE' ? 'danger' : 'primary'} loading={file.isPending} onPress={send} />
      }
    >
      <Stack.Screen options={{ title: PROCEDURE_TITLES[kind] }} />
      {note ? <StatusHeader tone={kind === 'TERMINATE' ? 'danger' : 'pending'} title={PROCEDURE_TITLES[kind]} detail={note} /> : null}
      {kind === 'CHANGE' ? (
        <>
          <TextField label="Tên hộ kinh doanh mới" value={form.name} onChangeText={set('name')} maxLength={150} optional error={errors.name} />
          <TextField label="Địa chỉ trụ sở mới" value={form.address} onChangeText={set('address')} maxLength={300} optional />
          <TextField label="Ngành, nghề kinh doanh" value={form.businessLine} onChangeText={set('businessLine')} maxLength={300} optional />
          <TextField label="Vốn kinh doanh (đồng)" value={form.capital} onChangeText={set('capital')} keyboardType="number-pad" optional />
        </>
      ) : null}
      {kind === 'SUSPEND' ? (
        <>
          <DateField label="Tạm ngừng từ ngày" value={form.fromDate} onChange={set('fromDate')} minimumDate={new Date()} error={errors.fromDate} />
          <DateField label="Đến hết ngày" value={form.toDate} onChange={set('toDate')} minimumDate={new Date()} error={errors.toDate} />
        </>
      ) : null}
      <TextField label="Lý do" value={form.reason} onChangeText={set('reason')} maxLength={500} multiline optional />
      {file.isError ? (
        <Text accessibilityRole="alert" style={[text.callout, { color: colors.danger }]}>
          {errorMessage(file.error)}
        </Text>
      ) : null}
    </Screen>
  );
}
