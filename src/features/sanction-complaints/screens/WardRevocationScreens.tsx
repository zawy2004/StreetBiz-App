import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { KeyValueList } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { Chip } from '@/components/common/Chip';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { StateView } from '@/components/feedback/StateView';
import { showToast } from '@/components/feedback/Toast';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage } from '@/core/api';
import { colors, fonts, text } from '@/theme';
import { formatVnd } from '@/utils/format';
import { Choice, DocumentButton, NextStep, Panel, SettlementCard, StepForm, counter, facts } from '../components/SanctionParts';
import {
  SANCTION_LIMITS,
  wardRevocationDocumentPath,
  wardSanctionApi,
  wardSanctionKeys,
  type ExplanationMethod,
  type Revocation,
  type RevocationKind,
  type RevocationStatus,
} from '../sanction-api';
import { REVOCATION_KIND_LABEL, REVOCATION_STATUS, at, day, revocationDocName } from '../sanction-view';
import { useSanctionAuthority } from '../useSanctionAuthority';

const KIND_HELP: Record<RevocationKind, string> = {
  VIOLATION:
    'Tiền thuê của kỳ đang dùng không hoàn (theo hợp đồng). Kỳ chưa bắt đầu bị huỷ; kỳ đã trả trước mà chưa bắt đầu được hoàn đủ. Tiền cọc hoàn sau khi trừ phí còn nợ.',
  PUBLIC_INTEREST: 'Phải thông báo trước 30 ngày, trừ trường hợp cấp bách. Hoàn tiền thuê của những ngày chưa dùng và hoàn đủ tiền cọc (trừ phí còn nợ).',
  FORCE_MAJEURE: 'Hoàn tiền thuê của những ngày chưa dùng và hoàn tiền cọc (trừ phí còn nợ).',
};

/** Today in Vietnam as "yyyy-MM-dd". */
const todayVn = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

function AuthorityNeeded({ words }: { words: string }) {
  return (
    <Panel title="Cần người có thẩm quyền">
      <Text style={[text.footnote, { color: colors.ink }]}>{words}</Text>
    </Panel>
  );
}

const STATUS_FILTERS: { value: RevocationStatus | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'NOTICED', label: REVOCATION_STATUS.NOTICED.label },
  { value: 'DECIDED', label: REVOCATION_STATUS.DECIDED.label },
  { value: 'WITHDRAWN', label: REVOCATION_STATUS.WITHDRAWN.label },
];

/** Thu hồi ô: notices and decisions to take a slot back, with the way to start a new notice. */
export function WardRevocationsScreen() {
  const [filter, setFilter] = useState<RevocationStatus | 'ALL'>('ALL');
  const status = filter === 'ALL' ? undefined : filter;
  const list = useQuery({ queryKey: wardSanctionKeys.revocations(status), queryFn: () => wardSanctionApi.revocations(status) });
  return (
    <Screen gap={14} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      <Stack.Screen options={{ title: 'Thu hồi ô' }} />
      <Text style={[text.footnote, { color: colors.muted }]}>
        Thu hồi hai bước: thông báo dự kiến để hộ giải trình, rồi người có thẩm quyền ra quyết định.
      </Text>
      <Button label="Thông báo dự kiến thu hồi mới" variant="secondary" onPress={() => router.push('/ward/more/revocations/new' as Href)} />
      <Choice value={filter} options={STATUS_FILTERS} onChange={setFilter} />
      {list.isPending ? (
        <ListSkeleton rows={3} height={90} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <StateView icon={{ sf: 'checkmark.shield', md: 'verified_user' }} tone="neutral" title="Không có hồ sơ thu hồi" body="Chưa có hồ sơ nào ở mục này." />
      ) : (
        list.data.map((r) => {
          const s = REVOCATION_STATUS[r.status];
          return (
            <Pressable key={r.revocationId} onPress={() => router.push(`/ward/more/revocations/${r.revocationId}` as Href)} accessibilityRole="button">
              <Panel title={`Ô ${r.slotCode ?? ''} · ${r.vendorName ?? 'Hộ kinh doanh'}`} aside={<StatusPill label={s.label} tone={s.tone} />}>
                <Text style={[text.footnote, { color: colors.muted }]}>{`${r.kindLabel} · thông báo ${at(r.noticedAt)}`}</Text>
                <Text style={[text.footnote, { color: colors.ink }]}>{r.nextStep}</Text>
              </Panel>
            </Pressable>
          );
        })
      )}
    </Screen>
  );
}

/**
 * Step one: the notice of the intended revocation. The officer sees what it would settle if decided
 * today, names the grounds and the legal basis, and chooses how the household explains (in person:
 * 2 working days; in writing: 5). Nothing is revoked here.
 */
export function WardRevocationNoticeScreen() {
  const params = useLocalSearchParams<{ permitId?: string }>();
  const fromParam = Number(params.permitId);
  const [permitText, setPermitText] = useState(Number.isInteger(fromParam) && fromParam > 0 ? String(fromParam) : '');
  const permitId = Number(permitText);
  const validPermit = Number.isInteger(permitId) && permitId > 0;
  const [kind, setKind] = useState<RevocationKind>('VIOLATION');
  return (
    <Screen gap={14}>
      <Stack.Screen options={{ title: 'Thông báo dự kiến thu hồi' }} />
      <Text style={[text.footnote, { color: colors.muted }]}>Bước 1/2. Hộ kinh doanh được giải trình trước khi người có thẩm quyền quyết định.</Text>
      <Panel title="Giấy phép và loại thu hồi">
        <TextField
          label="Mã giấy phép (số trên kết quả quét mã)"
          value={permitText}
          onChangeText={(v) => setPermitText(v.replace(/\D/g, '').slice(0, 12))}
          keyboardType="number-pad"
          hint="Mở từ Tuần tra → quét giấy phép → Thu hồi ô thì mã đã điền sẵn."
        />
        <View style={{ gap: 8 }}>
          {(Object.keys(REVOCATION_KIND_LABEL) as RevocationKind[]).map((k) => (
            <Chip key={k} label={REVOCATION_KIND_LABEL[k]} accessibilityRole="radio" selected={kind === k} onPress={() => setKind(k)} />
          ))}
        </View>
        <Text style={[text.footnote, { color: colors.muted }]}>{KIND_HELP[kind]}</Text>
      </Panel>
      {validPermit ? <Preview permitId={permitId} kind={kind} /> : null}
      {validPermit ? <NoticeForm permitId={permitId} kind={kind} /> : null}
    </Screen>
  );
}

function Preview({ permitId, kind }: { permitId: number; kind: RevocationKind }) {
  const preview = useQuery({ queryKey: ['ward', 'revocation-preview', permitId, kind], queryFn: () => wardSanctionApi.preview(permitId, kind), retry: false });
  if (preview.isPending) return <ListSkeleton rows={1} height={200} />;
  if (preview.isError) return <ErrorState error={preview.error} onRetry={() => void preview.refetch()} />;
  return <SettlementCard settlement={preview.data} title="Nếu quyết định hôm nay" />;
}

function NoticeForm({ permitId, kind }: { permitId: number; kind: RevocationKind }) {
  const cache = useQueryClient();
  const { canDecide } = useSanctionAuthority();
  const [grounds, setGrounds] = useState('');
  const [legalBasis, setLegalBasis] = useState('');
  const [method, setMethod] = useState<ExplanationMethod>('WRITTEN');
  const [threshold, setThreshold] = useState(false);
  const notice = useMutation({
    mutationFn: () =>
      wardSanctionApi.notice({
        permitId,
        kind,
        grounds: grounds.trim(),
        legalBasis: legalBasis.trim(),
        explanationMethod: method,
        basedOnThreshold: kind === 'VIOLATION' && threshold,
      }),
    onSuccess: (result) => {
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: ['ward', 'revocations'] });
      router.replace((result.id ? `/ward/more/revocations/${result.id}` : '/ward/more/revocations') as Href);
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
  });
  if (canDecide === false) {
    return (
      <AuthorityNeeded words="Thông báo và quyết định thu hồi do Chủ tịch, Phó Chủ tịch UBND phường hoặc người được giao ký. Cán bộ chuẩn bị hồ sơ (biên bản, quyết định xử phạt liên quan) rồi chuyển người có thẩm quyền." />
    );
  }
  const ready = Boolean(grounds.trim() && legalBasis.trim());
  return (
    <StepForm title="Nội dung thông báo" confirmLabel="Gửi thông báo dự kiến thu hồi" danger disabled={!ready} pending={notice.isPending} onConfirm={() => notice.mutate()}>
      <TextField
        label="Hành vi / sự việc dẫn đến thu hồi *"
        value={grounds}
        onChangeText={(v) => setGrounds(v.slice(0, SANCTION_LIMITS.grounds))}
        multiline
        hint={`Nêu số biên bản, số quyết định xử phạt liên quan. ${counter(grounds, SANCTION_LIMITS.grounds)}`}
      />
      <TextField
        label="Căn cứ (điều khoản hợp đồng, giấy phép, văn bản pháp luật) *"
        value={legalBasis}
        onChangeText={(v) => setLegalBasis(v.slice(0, SANCTION_LIMITS.legalBasis))}
        multiline
        hint={counter(legalBasis, SANCTION_LIMITS.legalBasis)}
      />
      <Text style={{ fontFamily: fonts.semibold, fontSize: 15, color: colors.ink }}>Hình thức giải trình</Text>
      <Choice
        value={method}
        options={[
          { value: 'WRITTEN', label: 'Bằng văn bản (5 ngày làm việc)' },
          { value: 'DIRECT', label: 'Trực tiếp (2 ngày làm việc)' },
        ]}
        onChange={setMethod}
      />
      {kind === 'VIOLATION' ? (
        <Chip
          label="Dựa trên số lần vi phạm đã bị xử phạt đạt ngưỡng của phường"
          accessibilityRole="checkbox"
          selected={threshold}
          onPress={() => setThreshold(!threshold)}
        />
      ) : null}
      <Text style={[text.footnote, { color: colors.muted }]}>Hộ kinh doanh nhận thông báo kèm hạn giải trình. Giấy phép vẫn có hiệu lực cho đến khi có quyết định thu hồi.</Text>
    </StepForm>
  );
}

/**
 * One revocation as the ward works it: the notice and the household's explanation, then the decision
 * (blocked while the time to explain is open, or before the 30-day notice of a public-interest one ends
 * unless urgent), or withdrawing the notice. Once decided: the money frozen and the rent refund.
 */
export function WardRevocationDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const revocationId = Number(id);
  const detail = useQuery({
    queryKey: wardSanctionKeys.revocation(revocationId),
    queryFn: () => wardSanctionApi.revocation(revocationId),
    enabled: Number.isSafeInteger(revocationId) && revocationId > 0,
  });
  const { canDecide } = useSanctionAuthority();
  if (detail.isPending || detail.isError) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Hồ sơ thu hồi' }} />
        {detail.isPending ? <ListSkeleton rows={3} height={110} /> : <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />}
      </Screen>
    );
  }
  const r = detail.data;
  const s = REVOCATION_STATUS[r.status];
  const owesRent = (r.status === 'DECIDED' || (r.status === 'ANNULLED' && r.restored === false)) && r.settlement.rentRefund > 0 && !r.rentRefundedAt;
  return (
    <Screen gap={14} onRefresh={() => void detail.refetch()} refreshing={detail.isRefetching}>
      <Stack.Screen options={{ title: `Thu hồi ô ${r.slotCode ?? ''}`.trim() }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ flex: 1, fontFamily: fonts.heavy, fontSize: 18, lineHeight: 24, color: colors.ink }}>
          {`${r.vendorName ?? 'Hộ kinh doanh'} · Giấy phép #${r.permitId}`}
        </Text>
        <StatusPill label={s.label} tone={s.tone} />
      </View>
      <NextStep words={r.nextStep} />
      <Panel title="Thông báo dự kiến thu hồi">
        <KeyValueList
          rows={facts([
            ['Loại thu hồi', r.kindLabel],
            ['Hành vi / sự việc', r.grounds],
            ['Căn cứ', r.legalBasis],
            ['Dựa trên ngưỡng vi phạm', r.basedOnThreshold ? 'Có' : null],
            ['Thông báo lúc', at(r.noticedAt)],
            ['Hình thức giải trình', r.explanationMethod === 'DIRECT' ? 'Trực tiếp (2 ngày làm việc)' : 'Bằng văn bản (5 ngày làm việc)'],
            ['Hạn giải trình', day(r.explanationDueOn)],
          ])}
        />
      </Panel>
      <Panel title="Giải trình của hộ kinh doanh">
        {r.explainedAt ? (
          <KeyValueList
            rows={facts([
              ['Gửi lúc', at(r.explainedAt)],
              ['Nội dung', r.explanationText],
            ])}
          />
        ) : (
          <Text style={[text.footnote, { color: colors.ink }]}>
            {r.status === 'NOTICED' ? `Chưa có giải trình. Hộ kinh doanh còn hạn đến hết ngày ${day(r.explanationDueOn)}.` : 'Hộ kinh doanh không gửi giải trình.'}
          </Text>
        )}
      </Panel>
      {r.decisionNumber || r.closedAt ? (
        <Panel title="Quyết định">
          <KeyValueList
            rows={facts([
              ['Số quyết định', r.decisionNumber],
              ['Ngày quyết định', at(r.decidedAt)],
              ['Người ký', r.signerName ? `${r.signerName}${r.signerTitle ? ` (${r.signerTitle})` : ''}` : null],
              ['Ý kiến về giải trình, lý do', r.decisionReasoning],
              ['Lý do cấp bách', r.urgentReason],
              ['Có hiệu lực từ', day(r.effectiveOn)],
              ['Hạn bàn giao ô', day(r.handoverDueOn)],
              ['Hoàn tiền thuê', r.rentRefundedAt ? `${at(r.rentRefundedAt)} · chứng từ ${r.rentRefundReference ?? ''}` : null],
              ['Tiền cọc', r.depositRefunded ? 'Đã hoàn (xem Thu phí → hợp đồng)' : null],
              ['Đóng hồ sơ', r.closedAt ? `${at(r.closedAt)}${r.closeReason ? `: ${r.closeReason}` : ''}` : null],
              ['Sau khi huỷ quyết định', r.restored === true ? 'Đã trả lại ô cho hộ' : r.restored === false ? 'Ô đã giao cho hộ khác, hoàn tiền thuê thời gian còn lại' : null],
            ])}
          />
          {r.openComplaintId ? (
            <Button
              label={`Quyết định đang bị khiếu nại (đơn #${r.openComplaintId})`}
              variant="secondary"
              onPress={() => router.push(`/ward/more/complaints/${r.openComplaintId}` as Href)}
            />
          ) : null}
        </Panel>
      ) : null}
      <SettlementCard settlement={r.settlement} />
      {r.status === 'NOTICED' && canDecide ? (
        <>
          <DecideForm revocation={r} />
          <WithdrawForm revocation={r} />
        </>
      ) : null}
      {r.status === 'NOTICED' && canDecide === false ? (
        <AuthorityNeeded words="Quyết định hoặc rút thông báo thu hồi do Chủ tịch, Phó Chủ tịch UBND phường hoặc người được giao thực hiện." />
      ) : null}
      {owesRent ? <RentRefundForm revocation={r} /> : null}
      <Panel title="Văn bản">
        <DocumentButton label="Thông báo dự kiến thu hồi" path={wardRevocationDocumentPath(r.revocationId, 'notice')} fileName={revocationDocName(r.revocationId, 'notice')} />
        {r.decisionNumber ? (
          <DocumentButton label="Quyết định thu hồi" path={wardRevocationDocumentPath(r.revocationId, 'decision')} fileName={revocationDocName(r.revocationId, 'decision')} />
        ) : null}
      </Panel>
    </Screen>
  );
}

function useRevocationStep(revocationId: number, run: () => Promise<{ message: string }>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(result.message);
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
    // Refetch after an error too: a 409 means another officer already moved the file on.
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: wardSanctionKeys.revocation(revocationId) });
      void cache.invalidateQueries({ queryKey: ['ward', 'revocations'] });
    },
  });
}

function DecideForm({ revocation: r }: { revocation: Revocation }) {
  const [number, setNumber] = useState('');
  const [reasoning, setReasoning] = useState('');
  const [urgent, setUrgent] = useState('');
  const step = useRevocationStep(r.revocationId, () =>
    wardSanctionApi.decide(r.revocationId, { decisionNumber: number.trim(), reasoning: reasoning.trim(), urgentReason: urgent.trim() || null }),
  );
  // Only the 30-day notice of a public-interest revocation gives way to an urgent reason; an open
  // time to explain never does.
  const urgentHelps = r.kind === 'PUBLIC_INTEREST';
  const explanationOpen = !r.explainedAt && todayVn() <= r.explanationDueOn;
  const blocked = Boolean(r.decideBlockedReason) && !(urgentHelps && urgent.trim() && !explanationOpen);
  // The decision takes effect at once and cannot be undone here (only a complaint can annul it).
  const confirm = () =>
    Alert.alert(
      'Ra quyết định thu hồi?',
      `Giấy phép ô ${r.slotCode ?? ''} hết hiệu lực ngay và không hoàn tác được trên ứng dụng. Hộ kinh doanh chỉ còn cách khiếu nại.`,
      [
        { text: 'Huỷ', style: 'cancel' },
        { text: 'Ra quyết định', style: 'destructive', onPress: () => step.mutate() },
      ],
    );
  return (
    <StepForm
      title="Bước 2: Quyết định thu hồi"
      confirmLabel="Ra quyết định thu hồi"
      danger
      disabled={blocked || !number.trim() || !reasoning.trim()}
      pending={step.isPending}
      onConfirm={confirm}
    >
      {r.decideBlockedReason ? <Text style={[text.footnote, { color: colors.danger }]}>{r.decideBlockedReason}</Text> : null}
      <TextField label="Số quyết định thu hồi *" value={number} onChangeText={setNumber} maxLength={SANCTION_LIMITS.number} />
      <TextField
        label="Ý kiến về giải trình và lý do quyết định *"
        value={reasoning}
        onChangeText={(v) => setReasoning(v.slice(0, SANCTION_LIMITS.content))}
        multiline
        hint={counter(reasoning, SANCTION_LIMITS.content)}
      />
      {urgentHelps ? (
        <TextField
          label="Lý do cấp bách (nếu quyết định trước 30 ngày)"
          value={urgent}
          onChangeText={(v) => setUrgent(v.slice(0, SANCTION_LIMITS.urgentReason))}
          multiline
        />
      ) : null}
      <Text style={[text.footnote, { color: colors.muted }]}>
        {`Quyết định chốt số tiền ở trên. Ô trở lại trống, các kỳ phí chưa bắt đầu bị huỷ; hộ bàn giao ô trong 3 ngày và nhận lại cọc trong 15 ngày sau đó. Hộ có 90 ngày để khiếu nại.${
          r.settlement.rentRefund > 0 ? ` Phường hoàn ${formatVnd(r.settlement.rentRefund)} tiền thuê.` : ''
        }`}
      </Text>
    </StepForm>
  );
}

function WithdrawForm({ revocation: r }: { revocation: Revocation }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const step = useRevocationStep(r.revocationId, () => wardSanctionApi.withdraw(r.revocationId, reason.trim()));
  if (!open) return <Button label="Không thu hồi nữa (rút thông báo)" variant="secondary" onPress={() => setOpen(true)} />;
  return (
    <StepForm title="Rút thông báo dự kiến thu hồi" confirmLabel="Rút thông báo" disabled={!reason.trim()} pending={step.isPending} onConfirm={() => step.mutate()}>
      <TextField
        label="Lý do (ví dụ: giải trình được chấp nhận) *"
        value={reason}
        onChangeText={(v) => setReason(v.slice(0, SANCTION_LIMITS.note))}
        multiline
      />
      <Button label="Quay lại" variant="secondary" onPress={() => setOpen(false)} />
    </StepForm>
  );
}

function RentRefundForm({ revocation: r }: { revocation: Revocation }) {
  const [reference, setReference] = useState('');
  const step = useRevocationStep(r.revocationId, () => wardSanctionApi.recordRentRefund(r.revocationId, reference.trim()));
  return (
    <StepForm
      title={`Ghi nhận đã hoàn ${formatVnd(r.settlement.rentRefund)} tiền thuê`}
      confirmLabel="Ghi nhận đã hoàn"
      disabled={!reference.trim()}
      pending={step.isPending}
      onConfirm={() => step.mutate()}
    >
      <TextField label="Mã giao dịch / số chứng từ chuyển khoản *" value={reference} onChangeText={setReference} maxLength={100} />
      <Text style={[text.footnote, { color: colors.muted }]}>Phường chuyển từ tài khoản thu phí của phường sang tài khoản của hộ rồi ghi mã giao dịch ở đây.</Text>
    </StepForm>
  );
}
