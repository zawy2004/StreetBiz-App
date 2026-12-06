import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { showToast } from '@/components/feedback/Toast';
import { OtpField } from '@/components/forms/OtpField';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { ApiError, errorMessage } from '@/core/api';
import { ACCOUNT_EMAIL_KEY, accountEmailApi, type AccountEmail } from '@/core/api/account-email-api';
import { formatOrderTime } from '@/features/orders/components/order-format';
import { colors, fonts, radius, shadow, statusTones, text } from '@/theme';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** A refusal in words; a cooldown says how long to wait. */
function problemOf(error: unknown): string {
  if (error instanceof ApiError && error.status === 429 && error.retryAfterSeconds) {
    const s = error.retryAfterSeconds;
    return `Bạn thao tác quá nhanh. Thử lại sau ${s >= 60 ? `${Math.ceil(s / 60)} phút` : `${s} giây`}.`;
  }
  return errorMessage(error);
}

const card = { gap: 14, padding: 16, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card } as const;

/**
 * Email nhận thông báo: registration results, fee and fine receipts, permit-expiry reminders by
 * email. Sign-in stays phone-based; an address is kept only once the 6-digit code mailed to it
 * comes back.
 */
export function EmailNotificationsScreen() {
  const cache = useQueryClient();
  const query = useQuery({ queryKey: ACCOUNT_EMAIL_KEY, queryFn: accountEmailApi.get });
  const [draft, setDraft] = useState('');
  const [code, setCode] = useState('');
  // Typing a new address while one is verified or a code is pending.
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const settle = (next: AccountEmail) => {
    cache.setQueryData(ACCOUNT_EMAIL_KEY, next);
    setProblem(null);
  };
  const fail = (e: unknown) => setProblem(problemOf(e));

  const requestCode = useMutation({
    mutationFn: (email: string) => accountEmailApi.requestCode(email),
    onSuccess: (next) => {
      settle(next);
      setCode('');
      setEditing(false);
      showToast(`Đã gửi mã xác thực tới ${next.pendingEmail ?? 'email của bạn'}`);
    },
    onError: fail,
  });
  const verify = useMutation({
    mutationFn: (value: string) => accountEmailApi.verify(value),
    onSuccess: (next) => {
      settle(next);
      setCode('');
      showToast('Đã xác thực email.');
    },
    onError: fail,
  });
  const toggle = useMutation({ mutationFn: (enabled: boolean) => accountEmailApi.setNotifications(enabled), onSuccess: settle, onError: fail });
  const remove = useMutation({
    mutationFn: () => accountEmailApi.remove(),
    onSuccess: (next) => {
      settle(next);
      setDraft('');
      showToast('Đã gỡ email khỏi tài khoản');
    },
    onError: fail,
  });
  const busy = requestCode.isPending || verify.isPending || toggle.isPending || remove.isPending;

  const sendCode = () => {
    const email = draft.trim().toLowerCase();
    if (!EMAIL_SHAPE.test(email)) return setProblem('Email không hợp lệ.');
    requestCode.mutate(email);
  };
  const checkCode = (value = code) => {
    if (!/^\d{6}$/.test(value)) return setProblem('Nhập đủ 6 chữ số của mã xác thực.');
    verify.mutate(value);
  };

  const data = query.data;
  let body;
  if (query.isPending) {
    body = <ListSkeleton rows={2} />;
  } else if (query.isError || !data) {
    body = <ErrorState error={query.error ?? new Error('Không tải được thông tin email.')} onRetry={() => void query.refetch()} />;
  } else if (data.pendingEmail && !editing) {
    body = (
      <View style={card}>
        <Text style={[text.callout, { color: colors.ink }]}>
          Đã gửi mã 6 số tới <Text style={{ fontFamily: fonts.bold }}>{data.pendingEmail}</Text>
          {data.codeExpiresAtUtc ? `, hiệu lực tới ${formatOrderTime(data.codeExpiresAtUtc)}` : ''}. Kiểm tra cả mục Spam nếu chưa thấy.
        </Text>
        <OtpField value={code} onChange={setCode} onComplete={checkCode} error={Boolean(problem)} />
        <Button label="Xác nhận email" loading={verify.isPending} disabled={busy} onPress={() => checkCode()} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="Gửi lại mã" variant="secondary" disabled={busy} onPress={() => requestCode.mutate(data.pendingEmail!)} style={{ flex: 1 }} />
          <Button
            label="Đổi địa chỉ"
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setDraft(data.pendingEmail ?? '');
              setEditing(true);
              setProblem(null);
            }}
            style={{ flex: 1 }}
          />
        </View>
      </View>
    );
  } else if (data.verified && !editing) {
    body = (
      <View style={card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <Text selectable style={[text.headline, { color: colors.ink }]}>{data.email}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full, backgroundColor: statusTones.ok.wash }}>
            <Icon sf="checkmark.seal.fill" md="verified" size={12} color={statusTones.ok.ink} />
            <Text style={[text.caption, { color: statusTones.ok.ink }]}>Đã xác thực</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[text.subhead, { color: colors.ink }]}>Nhận thông báo qua email</Text>
            <Text style={[text.footnote, { color: colors.muted }]}>Kết quả duyệt hồ sơ, biên lai thanh toán, nhắc giấy phép sắp hết hạn.</Text>
          </View>
          <Switch
            accessibilityLabel="Nhận thông báo qua email"
            value={data.notificationsEnabled}
            disabled={busy}
            onValueChange={(v) => toggle.mutate(v)}
            trackColor={{ true: colors.cta, false: colors.line }}
            thumbColor={colors.white}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            label="Đổi email"
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setDraft('');
              setEditing(true);
              setProblem(null);
            }}
            style={{ flex: 1 }}
          />
          <Button label="Gỡ email" variant="secondary" loading={remove.isPending} disabled={busy} onPress={() => remove.mutate()} style={{ flex: 1 }} />
        </View>
      </View>
    );
  } else {
    body = (
      <View style={card}>
        {data.verified && data.email ? (
          <Text style={[text.footnote, { color: colors.muted }]}>
            Email hiện tại <Text style={{ fontFamily: fonts.bold, color: colors.ink }}>{data.email}</Text> vẫn nhận thông báo cho tới khi địa chỉ mới được xác thực.
          </Text>
        ) : null}
        <TextField label="Địa chỉ email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={draft} onChangeText={setDraft} placeholder="ten@gmail.com" maxLength={254} onSubmitEditing={sendCode} />
        <Button label="Gửi mã xác thực" loading={requestCode.isPending} disabled={busy || !draft.trim()} onPress={sendCode} />
        {editing ? (
          <Button
            label="Huỷ"
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setEditing(false);
              setProblem(null);
            }}
          />
        ) : null}
      </View>
    );
  }

  return (
    <Screen gap={18}>
      <Stack.Screen options={{ title: 'Email nhận thông báo' }} />
      <Text style={[text.callout, { color: colors.muted }]}>
        Nhận kết quả duyệt hồ sơ, biên lai phí và tiền phạt, nhắc giấy phép sắp hết hạn qua email. Đăng nhập vẫn bằng số điện thoại.
      </Text>
      {body}
      {problem ? <Text accessibilityRole="alert" style={[text.subhead, { color: colors.onDanger }]}>{problem}</Text> : null}
    </Screen>
  );
}
