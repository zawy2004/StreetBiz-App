import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { Banner } from '@/components/feedback/Banner';
import { Skeleton } from '@/components/feedback/Skeleton';
import { ErrorState } from '@/components/feedback/States';
import { showToast } from '@/components/feedback/Toast';
import { PasswordField, TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage, type PayoutAccountDto, type PendingPayoutChangeDto } from '@/core/api';
import { colors, fonts, radius, shadow, tabular, text } from '@/theme';
import { formatVietnamDateTime } from '@/utils/format';
import { GUIDE_STEPS, keyErrors, OWNER_COPY, summarizeAccount, webhookNote } from './payout-account-view';
import { usePayoutAccount, type PayoutOwner } from './usePayoutAccount';

const card = { padding: 16, gap: 12, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card } as const;

/**
 * Tài khoản nhận tiền: the payOS channel a household (its orders) or a ward (its rental fees)
 * connects, so payers pay straight into it and StreetBiz never holds the money. The three keys are
 * sent once and never returned, so the form is always blank and the account is shown masked.
 */
export function PayoutAccountScreen({ owner }: { owner: PayoutOwner }) {
  const { query, connect, check, disconnect, approve, reject } = usePayoutAccount(owner);
  const copy = OWNER_COPY[owner];

  return (
    <Screen gap={16} onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      <Stack.Screen options={{ title: copy.title }} />
      {query.isPending ? (
        <View accessibilityLabel="Đang tải tài khoản nhận tiền" style={{ gap: 12 }}>
          <Skeleton height={120} radius={radius.card} />
          <Skeleton height={260} radius={radius.card} />
        </View>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <Text style={[text.callout, { color: colors.ink }]}>{copy.intro}</Text>
          <AccountCard
            account={query.data}
            owner={owner}
            checking={check.isPending}
            disconnecting={disconnect.isPending}
            error={check.isError ? errorMessage(check.error) : disconnect.isError ? errorMessage(disconnect.error) : undefined}
            onCheck={() => check.mutate(undefined, { onSuccess: (next) => showToast(next.status === 'ACTIVE' ? 'Kết nối vẫn hoạt động' : 'payOS không chấp nhận khoá này', next.status === 'ACTIVE' ? 'success' : 'error') })}
            onDisconnect={() => disconnect.mutate(undefined, { onSuccess: () => showToast('Đã ngắt kết nối') })}
          />
          {owner === 'ward' && query.data.pendingChange ? (
            <PendingChangeCard
              change={query.data.pendingChange}
              deciding={approve.isPending || reject.isPending}
              error={approve.isError ? errorMessage(approve.error) : reject.isError ? errorMessage(reject.error) : undefined}
              onApprove={() => approve.mutate(query.data.pendingChange!.requestId, { onSuccess: () => showToast('Đã duyệt tài khoản nhận phí mới', 'success') })}
              onReject={(reason) => reject.mutate({ requestId: query.data.pendingChange!.requestId, reason }, { onSuccess: () => showToast('Đã từ chối đề nghị') })}
            />
          ) : null}
          <KeyForm
            replacing={query.data.connected}
            pending={connect.isPending}
            error={connect.isError ? errorMessage(connect.error) : undefined}
            onSubmit={(values, done) =>
              connect.mutate(values, {
                onSuccess: (next) => {
                  // A ward officer only proposes: the Chairman / Vice-Chairman approves first.
                  showToast(owner === 'ward' && next.pendingChange ? 'Đã gửi đề nghị. Chủ tịch hoặc Phó Chủ tịch phường sẽ duyệt trước khi áp dụng.' : 'Đã kết nối tài khoản nhận tiền', 'success');
                  done();
                },
              })
            }
          />
          <GuideCard />
        </>
      )}
    </Screen>
  );
}

function AccountCard({
  account,
  owner,
  checking,
  disconnecting,
  error,
  onCheck,
  onDisconnect,
}: {
  account: PayoutAccountDto;
  owner: PayoutOwner;
  checking: boolean;
  disconnecting: boolean;
  error?: string;
  onCheck: () => void;
  onDisconnect: () => void;
}) {
  const summary = summarizeAccount(account, owner);
  const live = account.connected && account.status !== 'DISABLED';
  const rows = [
    { label: 'Ngân hàng', value: account.bankName },
    { label: 'Số tài khoản', value: account.accountNumberMasked },
    { label: 'Chủ tài khoản', value: account.accountName },
    { label: 'Client ID', value: account.clientIdMasked },
    ...(account.lastCheckedAt ? [{ label: 'Kiểm tra gần nhất', value: formatVietnamDateTime(account.lastCheckedAt) }] : []),
  ];
  const confirmDisconnect = () =>
    Alert.alert(
      'Ngắt kết nối tài khoản nhận tiền?',
      `${owner === 'vendor' ? 'Khách sẽ không đặt và trả trước được cho quán' : 'Hộ sẽ không trả phí thuê ô online được'} cho đến khi bạn kết nối lại. Các khoản đã tạo trước đó vẫn được ghi nhận khi tiền về.`,
      [
        { text: 'Quay lại', style: 'cancel' },
        { text: 'Ngắt kết nối', style: 'destructive', onPress: onDisconnect },
      ],
    );

  return (
    <View style={card} accessibilityLabel="Tình trạng kết nối">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon sf="building.columns.fill" md="account_balance" size={20} color={colors.primary} />
        <Text accessibilityRole="header" style={{ flex: 1, fontFamily: fonts.heavy, fontSize: 17, color: colors.ink }}>
          Kênh payOS
        </Text>
        <StatusPill label={summary.label} tone={summary.tone} />
      </View>
      <Text style={[text.footnote, { color: colors.ink }]}>{summary.note}</Text>
      {account.connected ? (
        <View style={{ borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.sunken, paddingHorizontal: 14 }}>
          {rows.map((row, i) => (
            <View key={row.label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.separator }}>
              <Text style={[text.footnote, { color: colors.muted }]}>{row.label}</Text>
              <Text style={[{ flexShrink: 1, textAlign: 'right', fontFamily: fonts.semibold, fontSize: 15, color: colors.ink }, tabular]}>{row.value ?? '—'}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {live ? <Text style={[text.footnote, { color: colors.muted }]}>{webhookNote(account)}</Text> : null}
      {account.status === 'ERROR' && account.lastError ? <Banner tone="danger">{account.lastError}</Banner> : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {live ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Kiểm tra kết nối" variant="secondary" loading={checking} disabled={disconnecting} onPress={onCheck} style={{ flex: 1.2 }} />
          <Button label="Ngắt kết nối" variant="secondary" disabled={checking || disconnecting} onPress={confirmDisconnect} style={{ flex: 1 }} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * A proposal to change the ward's receiving account. Households pay State money into it, so an
 * officer without sanction authority only proposes keys; the Chairman / Vice-Chairman (never the
 * proposer) compares the bank account with the ward's own and approves or rejects.
 */
function PendingChangeCard({
  change,
  deciding,
  error,
  onApprove,
  onReject,
}: {
  change: PendingPayoutChangeDto;
  deciding: boolean;
  error?: string;
  onApprove: () => void;
  onReject: (reason: string) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const rows = [
    { label: 'Ngân hàng', value: change.bankName },
    { label: 'Số tài khoản', value: change.accountNumberMasked },
    { label: 'Chủ tài khoản', value: change.accountName },
  ];
  const confirmApprove = () =>
    Alert.alert('Duyệt tài khoản nhận phí mới?', `Từ nay hộ trả phí thuê ô vào ${change.bankName ?? 'tài khoản'} ${change.accountNumberMasked ?? ''} (${change.accountName ?? 'chưa rõ chủ tài khoản'}).`, [
      { text: 'Quay lại', style: 'cancel' },
      { text: 'Duyệt', onPress: onApprove },
    ]);
  return (
    <View accessibilityLabel="Đề nghị đổi tài khoản nhận phí" style={[card, { backgroundColor: colors.mangoTint, boxShadow: undefined, borderWidth: 1.5, borderColor: colors.sticker }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon sf="clock.fill" md="schedule" size={20} color={colors.onMango} />
        <Text accessibilityRole="header" style={{ flex: 1, fontFamily: fonts.heavy, fontSize: 17, color: colors.onMango }}>
          Đề nghị đổi tài khoản đang chờ duyệt
        </Text>
      </View>
      <Text style={[text.footnote, { color: colors.ink }]}>{`${change.requestedByName ?? 'Một cán bộ'} đề nghị đổi sang tài khoản dưới đây (${formatVietnamDateTime(change.requestedAt)}). Tài khoản hiện tại vẫn dùng cho đến khi được duyệt.`}</Text>
      <View style={{ borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.card, paddingHorizontal: 14 }}>
        {rows.map((row, i) => (
          <View key={row.label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.separator }}>
            <Text style={[text.footnote, { color: colors.muted }]}>{row.label}</Text>
            <Text style={[{ flexShrink: 1, textAlign: 'right', fontFamily: fonts.semibold, fontSize: 15, color: colors.ink }, tabular]}>{row.value ?? '—'}</Text>
          </View>
        ))}
      </View>
      <Text style={[text.footnote, { color: colors.ink }]}>Chỉ duyệt khi chủ tài khoản là UBND phường hoặc đơn vị thu phí đã được giao.</Text>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {change.canDecide ? (
        rejecting ? (
          <View style={{ gap: 10 }}>
            <TextField label="Lý do từ chối" value={reason} onChangeText={setReason} multiline maxLength={500} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label="Huỷ" variant="secondary" onPress={() => setRejecting(false)} style={{ flex: 1 }} />
              <Button label="Từ chối đề nghị" variant="danger" loading={deciding} disabled={!reason.trim()} onPress={() => onReject(reason.trim())} style={{ flex: 1.4 }} />
            </View>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Duyệt tài khoản này" variant="sign" loading={deciding} onPress={confirmApprove} style={{ flex: 1.4 }} />
            <Button label="Từ chối" variant="secondary" disabled={deciding} onPress={() => setRejecting(true)} style={{ flex: 1 }} />
          </View>
        )
      ) : (
        <Text style={[text.footnote, { color: colors.muted }]}>Chờ Chủ tịch hoặc Phó Chủ tịch UBND phường (hoặc người được giao) duyệt. Người đề nghị không tự duyệt.</Text>
      )}
    </View>
  );
}

function KeyForm({
  replacing,
  pending,
  error,
  onSubmit,
}: {
  replacing: boolean;
  pending: boolean;
  error?: string;
  onSubmit: (values: { clientId: string; apiKey: string; checksumKey: string }, done: () => void) => void;
}) {
  const [clientId, setClientId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [checksumKey, setChecksumKey] = useState('');
  const [touched, setTouched] = useState(false);
  const errors = keyErrors({ clientId, apiKey, checksumKey });
  const invalid = Boolean(errors.clientId || errors.apiKey || errors.checksumKey);
  const shown: Partial<typeof errors> = touched ? errors : {};
  const submit = () => {
    setTouched(true);
    if (invalid || pending) return;
    onSubmit({ clientId: clientId.trim(), apiKey: apiKey.trim(), checksumKey: checksumKey.trim() }, () => {
      setClientId('');
      setApiKey('');
      setChecksumKey('');
      setTouched(false);
    });
  };

  return (
    <View style={[card, { gap: 14 }]} accessibilityLabel={replacing ? 'Đổi khoá payOS' : 'Kết nối payOS'}>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 17, color: colors.ink }}>
        {replacing ? 'Đổi khoá payOS' : 'Kết nối payOS'}
      </Text>
      <Text style={[text.footnote, { color: colors.muted }]}>Khoá chỉ gửi lên máy chủ một lần và không bao giờ hiện lại. StreetBiz kiểm tra với payOS trước khi lưu.</Text>
      <TextField label="Client ID" value={clientId} onChangeText={setClientId} error={shown.clientId} autoCapitalize="none" autoCorrect={false} editable={!pending} />
      <PasswordField label="API Key" value={apiKey} onChangeText={setApiKey} error={shown.apiKey} autoCapitalize="none" autoCorrect={false} editable={!pending} />
      <PasswordField label="Checksum Key" value={checksumKey} onChangeText={setChecksumKey} error={shown.checksumKey} autoCapitalize="none" autoCorrect={false} editable={!pending} />
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Button label={pending ? 'Đang kiểm tra với payOS…' : replacing ? 'Lưu khoá mới' : 'Kết nối tài khoản'} size={56} loading={pending} onPress={submit} />
    </View>
  );
}

function GuideCard() {
  return (
    <View style={card}>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 16, color: colors.ink }}>
        Lấy khoá ở đâu?
      </Text>
      {GUIDE_STEPS.map((step, index) => (
        <View key={step} style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.brandTint, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={[{ fontFamily: fonts.code, fontSize: 14, color: colors.primary }, tabular]}>{index + 1}</Text>
          </View>
          <Text style={[text.footnote, { flex: 1, paddingTop: 4, color: colors.ink }]}>{step}</Text>
        </View>
      ))}
    </View>
  );
}
