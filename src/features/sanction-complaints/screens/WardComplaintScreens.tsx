import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { KeyValueList } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { Chip } from '@/components/common/Chip';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { StateView } from '@/components/feedback/StateView';
import { showToast } from '@/components/feedback/Toast';
import { DateField } from '@/components/forms/DateField';
import { TextField } from '@/components/forms/TextField';
import { TimeField } from '@/components/forms/TimeField';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage } from '@/core/api';
import { colors, fonts, text } from '@/theme';
import { formatVnd } from '@/utils/format';
import { DocumentButton, NextStep, Panel, facts } from '../components/SanctionParts';
import {
  SANCTION_LIMITS,
  wardComplaintDocumentPath,
  wardSanctionApi,
  wardSanctionKeys,
  type Complaint,
  type ComplaintDecision,
  type ComplaintStatus,
  type SanctionActionResult,
} from '../sanction-api';
import {
  COMPLAINT_STATUS,
  DECISION_LABEL,
  REFUND_STATUS,
  REQUESTED_OUTCOME_LABEL,
  at,
  complaintDocName,
  day,
  deadlineLine,
  isOpenComplaint,
} from '../sanction-view';
import { useSanctionAuthority } from '../useSanctionAuthority';

/** Digits only, as a whole number of đồng; null when empty. */
export const parseAmount = (value: string): number | null => {
  const digits = value.replace(/\D/g, '');
  return digits ? Number(digits) : null;
};

const counter = (value: string, max: number) => `${value.trim().length}/${max} ký tự`;

/** A form for one step: its fields, then the confirming button. */
function StepForm({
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
function Choice<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} accessibilityRole="radio" selected={value === o.value} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}

const STATUS_FILTERS: { key: ComplaintStatus | 'ALL'; label: string }[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'SUBMITTED', label: COMPLAINT_STATUS.SUBMITTED.label },
  { key: 'ACCEPTED', label: COMPLAINT_STATUS.ACCEPTED.label },
  { key: 'RESOLVED', label: COMPLAINT_STATUS.RESOLVED.label },
];

/** Đơn khiếu nại: the complaints against the ward's fines and revocations, newest first. */
export function WardComplaintsScreen() {
  const [filter, setFilter] = useState<ComplaintStatus | 'ALL'>('ALL');
  const status = filter === 'ALL' ? undefined : filter;
  const list = useQuery({ queryKey: wardSanctionKeys.complaints(status), queryFn: () => wardSanctionApi.complaints(status) });
  return (
    <Screen gap={14} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      <Stack.Screen options={{ title: 'Đơn khiếu nại' }} />
      <Text style={[text.footnote, { color: colors.muted }]}>
        Khiếu nại quyết định xử phạt hoặc thu hồi ô của phường (Luật Khiếu nại). Thụ lý trong 10 ngày, giải quyết trong 30 ngày (45 ngày nếu phức tạp).
      </Text>
      <Choice value={filter} options={STATUS_FILTERS.map((f) => ({ value: f.key, label: f.label }))} onChange={setFilter} />
      {list.isPending ? (
        <ListSkeleton rows={3} height={90} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <StateView icon={{ sf: 'checkmark.circle', md: 'check_circle' }} tone="neutral" title="Không có đơn khiếu nại" body="Chưa có đơn nào ở mục này." />
      ) : (
        list.data.map((c) => <ComplaintRow key={c.complaintId} complaint={c} />)
      )}
    </Screen>
  );
}

function ComplaintRow({ complaint: c }: { complaint: Complaint }) {
  const s = COMPLAINT_STATUS[c.status];
  const deadline = isOpenComplaint(c.status) ? deadlineLine(c.daysLeft, c.currentDueOn, c.overdue) : '';
  return (
    <Pressable onPress={() => router.push(`/ward/more/complaints/${c.complaintId}` as Href)} accessibilityRole="button">
      <Panel title={c.targetTitle} aside={<StatusPill label={s.label} tone={s.tone} />}>
        <Text style={[text.footnote, { color: colors.muted }]}>
          {[`#${c.complaintId}`, c.vendorName, c.slotCode ? `Ô ${c.slotCode}` : null, at(c.submittedAt)].filter(Boolean).join(' · ')}
        </Text>
        {deadline ? <Text style={[text.footnote, { color: c.overdue ? colors.danger : colors.ink }]}>{deadline}</Text> : null}
      </Panel>
    </Pressable>
  );
}

/**
 * One complaint, as the ward works it: the complaint as filed, then the steps the law sets in order —
 * accept or refuse it with the reason (Điều 27, 11), hold the dialogue (Điều 30), suspend the fine
 * while it is resolved if needed (Điều 35), and the resolution decision (Điều 31).
 */
export function WardComplaintDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const complaintId = Number(id);
  const detail = useQuery({
    queryKey: wardSanctionKeys.complaint(complaintId),
    queryFn: () => wardSanctionApi.complaint(complaintId),
    enabled: Number.isSafeInteger(complaintId) && complaintId > 0,
  });
  const { canDecide } = useSanctionAuthority();
  if (detail.isPending || detail.isError) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Đơn khiếu nại' }} />
        {detail.isPending ? <ListSkeleton rows={3} height={110} /> : <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />}
      </Screen>
    );
  }
  const c = detail.data;
  const s = COMPLAINT_STATUS[c.status];
  const open = isOpenComplaint(c.status);
  const deadline = open ? deadlineLine(c.daysLeft, c.currentDueOn, c.overdue) : '';
  return (
    <Screen gap={14} onRefresh={() => void detail.refetch()} refreshing={detail.isRefetching}>
      <Stack.Screen options={{ title: `Đơn khiếu nại #${c.complaintId}` }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ flex: 1, fontFamily: fonts.heavy, fontSize: 18, lineHeight: 24, color: colors.ink }}>
          {[c.vendorName, c.slotCode ? `Ô ${c.slotCode}` : null].filter(Boolean).join(' · ') || c.targetTitle}
        </Text>
        <StatusPill label={s.label} tone={s.tone} />
      </View>
      <NextStep words={deadline ? `${c.nextStep} ${deadline}.` : c.nextStep} />
      <Panel title="Nội dung đơn">
        <KeyValueList
          rows={facts([
            ['Quyết định bị khiếu nại', c.targetTitle],
            ['Số quyết định', c.targetDecisionNumber],
            ['Ngày quyết định', day(c.decisionDate)],
            ['Số tiền theo quyết định', c.targetAmount != null ? formatVnd(c.targetAmount) : null],
            ['Yêu cầu', `${REQUESTED_OUTCOME_LABEL[c.requestedOutcome]}${c.requestedAmount != null ? ` xuống ${formatVnd(c.requestedAmount)}` : ''}`],
            ['Nội dung, lý do', c.content],
            ['Tài liệu kèm theo', c.attachments.length > 0 ? `${c.attachments.length} tệp` : null],
            ['Nộp lúc', at(c.submittedAt)],
            ['Hạn thụ lý', day(c.acceptanceDueOn)],
          ])}
        />
      </Panel>
      <Progress complaint={c} />
      {c.refund ? (
        <Panel title="Hoàn tiền phạt qua Kho bạc" aside={<StatusPill label={REFUND_STATUS[c.refund.status].label} tone={REFUND_STATUS[c.refund.status].tone} />}>
          <Text style={[text.footnote, { color: colors.muted }]}>
            Phường lập Lệnh hoàn trả gửi Kho bạc; Kho bạc chuyển vào tài khoản của hộ. StreetBiz không giữ tiền phạt.
          </Text>
          <Button label="Mở mục Hoàn tiền phạt" variant="secondary" onPress={() => router.push('/ward/more/penalty-refunds' as Href)} />
        </Panel>
      ) : null}
      {open && canDecide === false ? (
        <Panel title="Cần người có thẩm quyền">
          <Text style={[text.footnote, { color: colors.ink }]}>
            Thụ lý, tạm đình chỉ thi hành và ra quyết định giải quyết do Chủ tịch, Phó Chủ tịch UBND phường hoặc người được giao thực hiện. Cán bộ vẫn ghi biên bản đối thoại được.
          </Text>
        </Panel>
      ) : null}
      {c.status === 'SUBMITTED' && canDecide ? <AcceptanceForm complaint={c} /> : null}
      {c.status === 'ACCEPTED' ? <DialogueForm complaint={c} /> : null}
      {c.status === 'ACCEPTED' && canDecide && c.targetType === 'PENALTY' && !c.executionSuspendedAt ? <SuspendForm complaint={c} /> : null}
      {c.status === 'ACCEPTED' && canDecide ? <ResolveForm complaint={c} /> : null}
      <Panel title="Văn bản">
        <DocumentButton label="Đơn khiếu nại" path={wardComplaintDocumentPath(c.complaintId, 'application')} fileName={complaintDocName(c.complaintId, 'application')} />
        {c.acceptedAt || c.status === 'NOT_ACCEPTED' || c.status === 'RESOLVED' ? (
          <DocumentButton
            label={c.status === 'NOT_ACCEPTED' ? 'Thông báo không thụ lý' : 'Thông báo thụ lý'}
            path={wardComplaintDocumentPath(c.complaintId, 'acceptance')}
            fileName={complaintDocName(c.complaintId, 'acceptance')}
          />
        ) : null}
        {c.status === 'RESOLVED' ? (
          <DocumentButton label="Quyết định giải quyết" path={wardComplaintDocumentPath(c.complaintId, 'resolution')} fileName={complaintDocName(c.complaintId, 'resolution')} />
        ) : null}
      </Panel>
    </Screen>
  );
}

function Progress({ complaint: c }: { complaint: Complaint }) {
  const rows = facts([
    ['Thụ lý', c.acceptedAt ? `${at(c.acceptedAt)}${c.isComplex ? ' · vụ việc phức tạp' : ''}` : null],
    [c.status === 'NOT_ACCEPTED' ? 'Lý do không thụ lý' : 'Ghi chú thụ lý', c.acceptanceNote],
    ['Hạn giải quyết', day(c.resolutionDueOn)],
    ['Đối thoại', at(c.dialogueAt)],
    ['Biên bản đối thoại', c.dialogueMinutes],
    ['Tạm đình chỉ thi hành', c.executionSuspendedAt ? `Quyết định ${c.suspensionDecisionNumber ?? ''}, ${at(c.executionSuspendedAt)}` : null],
    ['Kết quả', c.outcome ? `${DECISION_LABEL[c.outcome]}${c.amendedAmount != null ? `: còn ${formatVnd(c.amendedAmount)}` : ''}` : null],
    ['Quyết định giải quyết', c.resolutionDecisionNumber ? `Số ${c.resolutionDecisionNumber}, ${at(c.resolvedAt)}` : null],
    ['Người ký', c.resolverName ? `${c.resolverName}${c.resolverTitle ? ` (${c.resolverTitle})` : ''}` : null],
    ['Nội dung giải quyết', c.resolutionSummary],
    ['Rút đơn', at(c.withdrawnAt)],
  ]);
  if (rows.length === 0) return null;
  return (
    <Panel title="Quá trình giải quyết">
      <KeyValueList rows={rows} />
    </Panel>
  );
}

/** Refreshes everything a complaint step can change, then says what happened. */
function useComplaintStep(complaintId: number, run: () => Promise<SanctionActionResult>, after?: () => void) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: wardSanctionKeys.complaint(complaintId) });
      void cache.invalidateQueries({ queryKey: ['ward', 'sanction-complaints'] });
      void cache.invalidateQueries({ queryKey: ['ward', 'penalty-refunds'] });
      void cache.invalidateQueries({ queryKey: ['ward', 'revocations'] });
      after?.();
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
  });
}

function AcceptanceForm({ complaint }: { complaint: Complaint }) {
  const [accept, setAccept] = useState<'ACCEPT' | 'REFUSE'>('ACCEPT');
  const [complex, setComplex] = useState(false);
  const [note, setNote] = useState('');
  const step = useComplaintStep(complaint.complaintId, () =>
    wardSanctionApi.decideAcceptance(complaint.complaintId, {
      accept: accept === 'ACCEPT',
      isComplex: accept === 'ACCEPT' && complex,
      note: note.trim() || null,
    }),
  );
  return (
    <StepForm
      title="Thụ lý đơn"
      confirmLabel={accept === 'ACCEPT' ? 'Thụ lý' : 'Không thụ lý'}
      disabled={(accept === 'REFUSE' && !note.trim()) || note.trim().length > SANCTION_LIMITS.note}
      pending={step.isPending}
      onConfirm={() => step.mutate()}
    >
      <Choice
        value={accept}
        options={[
          { value: 'ACCEPT', label: 'Thụ lý' },
          { value: 'REFUSE', label: 'Không thụ lý' },
        ]}
        onChange={setAccept}
      />
      {accept === 'ACCEPT' ? (
        <Chip
          label="Vụ việc phức tạp (giải quyết trong 45 ngày thay vì 30 ngày)"
          accessibilityRole="checkbox"
          selected={complex}
          onPress={() => setComplex(!complex)}
        />
      ) : null}
      <TextField
        label={accept === 'ACCEPT' ? 'Ghi chú (không bắt buộc)' : 'Lý do không thụ lý (Điều 11 Luật Khiếu nại) *'}
        value={note}
        onChangeText={(v) => setNote(v.slice(0, SANCTION_LIMITS.note))}
        multiline
        hint={counter(note, SANCTION_LIMITS.note)}
      />
      <Text style={[text.footnote, { color: colors.muted }]}>Hộ kinh doanh nhận thông báo thụ lý hoặc không thụ lý (có lý do) ngay trên StreetBiz.</Text>
    </StepForm>
  );
}

/** "2026-12-20" and "09:30" as an instant in Vietnam time; null until both are set. */
export const vnInstant = (date: string, time: string): string | null =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) ? new Date(`${date}T${time}:00+07:00`).toISOString() : null;

function DialogueForm({ complaint }: { complaint: Complaint }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [minutes, setMinutes] = useState('');
  const heldAt = vnInstant(date, time);
  const step = useComplaintStep(
    complaint.complaintId,
    () => wardSanctionApi.recordDialogue(complaint.complaintId, { heldAt: heldAt ?? '', minutes: minutes.trim() }),
    () => setMinutes(''),
  );
  return (
    <StepForm
      title={complaint.dialogueAt ? 'Ghi lại biên bản đối thoại' : 'Đối thoại với người khiếu nại'}
      confirmLabel="Lưu biên bản đối thoại"
      disabled={!minutes.trim() || !heldAt}
      pending={step.isPending}
      onConfirm={() => step.mutate()}
    >
      <DateField label="Ngày đối thoại" value={date} onChange={setDate} maximumDate={new Date()} />
      <TimeField label="Giờ đối thoại" value={time} onChange={setTime} />
      <TextField
        label="Biên bản: thành phần, ý kiến các bên, kết quả *"
        value={minutes}
        onChangeText={(v) => setMinutes(v.slice(0, SANCTION_LIMITS.content))}
        multiline
        hint={counter(minutes, SANCTION_LIMITS.content)}
      />
    </StepForm>
  );
}

function SuspendForm({ complaint }: { complaint: Complaint }) {
  const [number, setNumber] = useState('');
  const step = useComplaintStep(complaint.complaintId, () => wardSanctionApi.suspendExecution(complaint.complaintId, number.trim()));
  return (
    <StepForm
      title="Tạm đình chỉ thi hành quyết định xử phạt"
      confirmLabel="Tạm đình chỉ thi hành"
      disabled={!number.trim()}
      pending={step.isPending}
      onConfirm={() => step.mutate()}
    >
      <TextField label="Số quyết định tạm đình chỉ *" value={number} onChangeText={setNumber} maxLength={SANCTION_LIMITS.number} />
      <Text style={[text.footnote, { color: colors.muted }]}>
        Khi xét thấy việc thi hành gây hậu quả khó khắc phục (Điều 35 Luật Khiếu nại). Trong thời gian tạm đình chỉ, tiền chậm nộp không tính thêm.
      </Text>
    </StepForm>
  );
}

function ResolveForm({ complaint }: { complaint: Complaint }) {
  const [outcome, setOutcome] = useState<ComplaintDecision>('UPHELD');
  const [number, setNumber] = useState('');
  const [summary, setSummary] = useState('');
  const [amountText, setAmountText] = useState('');
  const amount = parseAmount(amountText);
  const current = complaint.targetAmount ?? 0;
  const amountError =
    outcome === 'AMENDED' && amount != null && (amount <= 0 || amount >= current) ? `Phải lớn hơn 0 và nhỏ hơn ${formatVnd(current)}.` : undefined;
  const step = useComplaintStep(complaint.complaintId, () =>
    wardSanctionApi.resolve(complaint.complaintId, {
      outcome,
      decisionNumber: number.trim(),
      summary: summary.trim(),
      amendedAmount: outcome === 'AMENDED' ? amount : null,
    }),
  );
  const options: { value: ComplaintDecision; label: string }[] = [
    { value: 'UPHELD', label: DECISION_LABEL.UPHELD },
    ...(complaint.targetType === 'PENALTY' ? [{ value: 'AMENDED' as const, label: 'Sửa (giảm) tiền phạt' }] : []),
    { value: 'ANNULLED', label: DECISION_LABEL.ANNULLED },
  ];
  const meaning: Record<ComplaintDecision, string> = {
    UPHELD: 'Khiếu nại không có căn cứ; quyết định được thi hành tiếp.',
    AMENDED: 'Giảm số tiền phạt. Phần đã nộp thừa được Kho bạc hoàn.',
    ANNULLED:
      complaint.targetType === 'PENALTY'
        ? 'Huỷ quyết định xử phạt. Tiền đã nộp được Kho bạc hoàn; vi phạm không còn tính vào ngưỡng thu hồi.'
        : 'Huỷ quyết định thu hồi: trả lại ô nếu ô còn trống, nếu không thì hoàn tiền thuê của thời gian còn lại.',
  };
  return (
    <StepForm
      title="Quyết định giải quyết khiếu nại"
      confirmLabel="Ban hành quyết định"
      disabled={!number.trim() || !summary.trim() || (outcome === 'AMENDED' && (amount == null || Boolean(amountError)))}
      pending={step.isPending}
      onConfirm={() => step.mutate()}
    >
      <Choice value={outcome} options={options} onChange={setOutcome} />
      <Text style={[text.footnote, { color: colors.muted }]}>{meaning[outcome]}</Text>
      {outcome === 'AMENDED' ? (
        <TextField
          label="Số tiền phạt sau khi sửa *"
          value={amountText}
          onChangeText={setAmountText}
          keyboardType="number-pad"
          error={amountError}
          hint={`Theo quyết định hiện tại: ${formatVnd(current)}.`}
        />
      ) : null}
      <TextField label="Số quyết định giải quyết *" value={number} onChangeText={setNumber} maxLength={SANCTION_LIMITS.number} />
      <TextField
        label="Kết quả xác minh, đối thoại và kết luận (Điều 31) *"
        value={summary}
        onChangeText={(v) => setSummary(v.slice(0, SANCTION_LIMITS.content))}
        multiline
        hint={counter(summary, SANCTION_LIMITS.content)}
      />
      <Text style={[text.footnote, { color: colors.muted }]}>
        Quyết định được gửi cho hộ kinh doanh. Nếu không đồng ý, hộ khiếu nại lần hai đến Chủ tịch UBND cấp tỉnh trong 30 ngày hoặc khởi kiện ra Toà án.
      </Text>
    </StepForm>
  );
}
