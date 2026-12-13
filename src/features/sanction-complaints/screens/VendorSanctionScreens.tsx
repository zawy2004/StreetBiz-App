import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { KeyValueList, Segments, type KeyValue } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { Banner } from '@/components/feedback/Banner';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { StateView } from '@/components/feedback/StateView';
import { showToast } from '@/components/feedback/Toast';
import { useFilePicker } from '@/components/forms/FileSourceSheet';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage } from '@/core/api';
import { vendorRegistrationApi } from '@/core/api/vendor-registration-api';
import { Checkbox } from '@/features/authentication/components/auth-parts';
import { colors, fonts, radius, shadow, tabular, text } from '@/theme';
import { formatVnd } from '@/utils/format';
import {
  SANCTION_LIMITS,
  complaintDocumentPath,
  revocationDocumentPath,
  sanctionKeys,
  vendorSanctionApi,
  type Complaint,
  type ComplaintTarget,
  type PenaltyRefund,
  type RequestedOutcome,
  type Revocation,
  type RevocationSettlement,
} from '../sanction-api';
import {
  COMPLAINT_STATUS,
  DECISION_LABEL,
  DOCX,
  REFUND_STATUS,
  REQUESTED_OUTCOME_LABEL,
  REVOCATION_STATUS,
  at,
  complaintDocName,
  day,
  deadlineLine,
  isAccountNumber,
  isOpenComplaint,
  revocationDocName,
} from '../sanction-view';

const go = (href: string) => router.push(href as Href);

/** A heading inside a screen (heavy, with an optional one-line note). */
function Heading({ title, note }: { title: string; note?: string }) {
  return (
    <View style={{ gap: 2, marginTop: 6 }}>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 19, lineHeight: 25, color: colors.ink }}>{title}</Text>
      {note ? <Text style={[text.footnote, { color: colors.muted }]}>{note}</Text> : null}
    </View>
  );
}

/** A white surface for one part of a file. */
function Panel({ title, aside, children }: { title?: string; aside?: ReactNode; children: ReactNode }) {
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
const facts = (rows: [string, string | null | undefined][]): KeyValue[] =>
  rows.filter(([, v]) => v != null && v !== '').map(([label, value]) => ({ label, value: value! }));

/** What happens next, in the server's own words. */
function NextStep({ words }: { words: string }) {
  if (!words) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 8, padding: 12, borderRadius: radius.card - 6, backgroundColor: colors.kerbPaint }}>
      <Icon sf="arrow.right.circle.fill" md="arrow_circle_right" size={18} color={colors.primary} />
      <Text style={[text.footnote, { flex: 1, color: colors.ink }]}>{words}</Text>
    </View>
  );
}

/** A .docx the server drafts (đơn, thông báo, quyết định), opened in the phone's own viewer. */
function DocumentButton({ label, path, fileName }: { label: string; path: string; fileName: string }) {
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

// ================================================================= refunds

/**
 * A fine the household gets back from the State Treasury: the account to refund into (its own,
 * given once), then, once the Treasury paid, "đã nhận" or "chưa nhận được" with what it checked.
 */
export function RefundCard({ refund: r }: { refund: PenaltyRefund }) {
  const s = REFUND_STATUS[r.status];
  return (
    <Panel title={`Hoàn ${formatVnd(r.total)} tiền phạt`} aside={<StatusPill label={s.label} tone={s.tone} />}>
      <Text style={[text.footnote, { color: colors.muted }]}>
        Kho bạc Nhà nước chuyển thẳng vào tài khoản của bạn theo Lệnh hoàn trả của phường. StreetBiz không giữ tiền phạt.
      </Text>
      <NextStep words={r.nextStep} />
      <KeyValueList
        rows={facts([
          ['Căn cứ hoàn', `Quyết định số ${r.basisDecisionNumber}, ${at(r.basisDecidedAt)}`],
          ['Tiền phạt', formatVnd(r.fineAmount)],
          ['Tiền nộp chậm', r.lateAmount > 0 ? formatVnd(r.lateAmount) : null],
          ['Tài khoản nhận', r.accountNumber ? `${r.accountHolder ?? ''} · ${r.accountNumber} · ${r.bankName ?? ''}` : null],
          ['Lệnh hoàn trả', r.orderNumber ? `Số ${r.orderNumber}, ngày ${day(r.orderIssuedOn)}` : null],
          ['Kho bạc đã chuyển', r.treasuryReference ? `${day(r.treasuryRefundedOn)} · chứng từ ${r.treasuryReference}` : null],
          ['Bạn báo chưa nhận', r.disputeNote],
        ])}
      />
      {r.status === 'AWAITING_ACCOUNT' ? <AccountForm refundId={r.refundId} /> : null}
      {r.status === 'REFUNDED' ? <ReceivedForm refundId={r.refundId} /> : null}
    </Panel>
  );
}

function useRefundStep(run: () => Promise<{ message: string }>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: sanctionKeys.refunds });
      void cache.invalidateQueries({ queryKey: ['vendor', 'sanction-complaint'] });
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
  });
}

function AccountForm({ refundId }: { refundId: number }) {
  const [holder, setHolder] = useState('');
  const [number, setNumber] = useState('');
  const [bank, setBank] = useState('');
  const step = useRefundStep(() =>
    vendorSanctionApi.submitRefundAccount(refundId, { accountHolder: holder.trim(), accountNumber: number.trim(), bankName: bank.trim() }),
  );
  const numberError = number.trim() && !isAccountNumber(number) ? 'Chỉ gồm chữ số, 6–30 số.' : undefined;
  const ready = Boolean(holder.trim() && isAccountNumber(number) && bank.trim());
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.ink }}>Tài khoản nhận tiền hoàn</Text>
      <TextField label="Chủ tài khoản (đứng tên chủ hộ)" value={holder} onChangeText={setHolder} maxLength={150} autoCapitalize="characters" />
      <TextField label="Số tài khoản" value={number} onChangeText={(v) => setNumber(v.replace(/\s/g, ''))} keyboardType="number-pad" maxLength={30} error={numberError} />
      <TextField label="Ngân hàng" value={bank} onChangeText={setBank} maxLength={150} />
      <Button
        label="Gửi tài khoản"
        loading={step.isPending}
        disabled={!ready || step.isPending}
        onPress={() =>
          Alert.alert(
            'Gửi tài khoản nhận tiền?',
            `${holder.trim()} · ${number.trim()} · ${bank.trim()}. Chỉ gửi một lần; phường ghi đúng tài khoản này vào Lệnh hoàn trả.`,
            [
              { text: 'Kiểm tra lại', style: 'cancel' },
              { text: 'Gửi', onPress: () => step.mutate() },
            ],
          )
        }
      />
    </View>
  );
}

function ReceivedForm({ refundId }: { refundId: number }) {
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState('');
  const confirm = useRefundStep(() => vendorSanctionApi.confirmRefund(refundId));
  const dispute = useRefundStep(() => vendorSanctionApi.disputeRefund(refundId, note.trim()));
  if (disputing) {
    return (
      <View style={{ gap: 10 }}>
        <TextField
          label="Bạn đã kiểm tra tài khoản ngày nào, thấy gì?"
          value={note}
          onChangeText={(v) => setNote(v.slice(0, SANCTION_LIMITS.refundNote))}
          multiline
          hint={`${note.trim().length}/${SANCTION_LIMITS.refundNote} ký tự`}
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Đóng" variant="secondary" onPress={() => setDisputing(false)} style={{ flex: 1 }} />
          <Button label="Gửi cho phường" loading={dispute.isPending} disabled={!note.trim() || dispute.isPending} onPress={() => dispute.mutate()} style={{ flex: 1.4 }} />
        </View>
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Button label="Tôi đã nhận được tiền" loading={confirm.isPending} onPress={() => confirm.mutate()} style={{ flex: 1.4 }} />
      <Button label="Chưa nhận được" variant="secondary" onPress={() => setDisputing(true)} style={{ flex: 1 }} />
    </View>
  );
}

// ================================================================= complaints

/**
 * Khiếu nại & hoàn tiền phạt: the fines the Treasury owes back, the household's complaints, and every
 * decision it may still complain about with the last day to do it (90 days, Điều 9 Luật Khiếu nại).
 */
export function VendorComplaintsScreen() {
  const refunds = useQuery({ queryKey: sanctionKeys.refunds, queryFn: () => vendorSanctionApi.refunds() });
  const complaints = useQuery({ queryKey: sanctionKeys.complaints, queryFn: () => vendorSanctionApi.complaints() });
  const targets = useQuery({ queryKey: sanctionKeys.targets, queryFn: () => vendorSanctionApi.targets() });
  const reload = () => {
    void refunds.refetch();
    void complaints.refetch();
    void targets.refetch();
  };
  const openRefunds = (refunds.data ?? []).filter((r) => r.status !== 'CONFIRMED');
  const doneRefunds = (refunds.data ?? []).filter((r) => r.status === 'CONFIRMED');
  return (
    <Screen gap={14} onRefresh={reload} refreshing={refunds.isRefetching || complaints.isRefetching || targets.isRefetching}>
      <Stack.Screen options={{ title: 'Khiếu nại & hoàn tiền phạt' }} />
      <Banner tone="info">
        Không đồng ý với quyết định xử phạt hoặc quyết định thu hồi ô, bạn khiếu nại lần đầu đến người đã ra quyết định trong 90 ngày kể từ khi nhận quyết định.
      </Banner>

      {openRefunds.length > 0 ? (
        <>
          <Heading title="Tiền phạt được hoàn" />
          {openRefunds.map((r) => (
            <RefundCard key={r.refundId} refund={r} />
          ))}
        </>
      ) : null}

      <Heading title="Đơn khiếu nại của bạn" />
      {complaints.isPending ? (
        <ListSkeleton rows={2} height={84} />
      ) : complaints.isError ? (
        <ErrorState error={complaints.error} onRetry={() => void complaints.refetch()} />
      ) : complaints.data.length === 0 ? (
        <Text style={[text.footnote, { color: colors.muted }]}>Bạn chưa gửi đơn khiếu nại nào.</Text>
      ) : (
        complaints.data.map((c) => <ComplaintRow key={c.complaintId} complaint={c} />)
      )}

      <Heading title="Quyết định có thể khiếu nại" note="Quyết định xử phạt và quyết định thu hồi ô của phường đối với bạn, kèm ngày cuối được khiếu nại." />
      {targets.isPending ? (
        <ListSkeleton rows={2} height={96} />
      ) : targets.isError ? (
        <ErrorState error={targets.error} onRetry={() => void targets.refetch()} />
      ) : targets.data.length === 0 ? (
        <StateView icon={{ sf: 'checkmark.shield', md: 'verified_user' }} tone="neutral" title="Không có quyết định nào" body="Bạn không có quyết định xử phạt hay thu hồi ô nào." />
      ) : (
        targets.data.map((t) => <TargetRow key={`${t.targetType}-${t.targetId}`} target={t} />)
      )}

      {doneRefunds.length > 0 ? (
        <>
          <Heading title="Đã nhận tiền hoàn" />
          {doneRefunds.map((r) => (
            <Panel key={r.refundId}>
              <KeyValueList
                rows={facts([
                  ['Số tiền', formatVnd(r.total)],
                  ['Theo quyết định', r.basisDecisionNumber],
                  ['Xác nhận lúc', at(r.vendorConfirmedAt)],
                ])}
              />
            </Panel>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

function ComplaintRow({ complaint: c }: { complaint: Complaint }) {
  const s = COMPLAINT_STATUS[c.status];
  const deadline = isOpenComplaint(c.status) ? deadlineLine(c.daysLeft, c.currentDueOn, c.overdue) : '';
  return (
    <Pressable
      onPress={() => go(`/vendor/finance/complaints/${c.complaintId}`)}
      accessibilityRole="button"
      accessibilityLabel={`Đơn khiếu nại #${c.complaintId}: ${c.targetTitle}. ${s.label}`}
      style={({ pressed }) => ({ padding: 14, gap: 6, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: pressed ? colors.sunken : colors.card, boxShadow: shadow.card })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ flex: 1, fontFamily: fonts.bold, fontSize: 15.5, lineHeight: 21, color: colors.ink }}>{`#${c.complaintId} · ${c.targetTitle}`}</Text>
        <StatusPill label={s.label} tone={s.tone} />
      </View>
      <Text style={[text.footnote, tabular, { color: colors.muted }]}>{`Gửi ${at(c.submittedAt)} · Đề nghị: ${REQUESTED_OUTCOME_LABEL[c.requestedOutcome].toLowerCase()}`}</Text>
      {deadline ? <Text style={[text.caption, { color: c.overdue ? colors.danger : colors.ink }]}>{deadline}</Text> : null}
    </Pressable>
  );
}

function TargetRow({ target: t }: { target: ComplaintTarget }) {
  return (
    <Panel>
      <View style={{ gap: 4 }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 15.5, lineHeight: 21, color: colors.ink }}>{t.title}</Text>
        <Text style={[text.footnote, tabular, { color: colors.muted }]}>
          {[t.decisionNumber ? `Số ${t.decisionNumber}` : null, day(t.decisionDate), t.amount != null ? formatVnd(t.amount) : null].filter(Boolean).join(' · ')}
        </Text>
        <Text style={[text.caption, { color: colors.ink }]}>{`Khiếu nại đến hết ngày ${day(t.lastDayToComplain)}`}</Text>
        {!t.canComplain && t.blockedReason ? <Text style={[text.caption, { color: colors.muted }]}>{t.blockedReason}</Text> : null}
      </View>
      {t.openComplaintId ? (
        <Button label="Xem đơn đang giải quyết" variant="secondary" onPress={() => go(`/vendor/finance/complaints/${t.openComplaintId}`)} />
      ) : t.canComplain ? (
        <Button label="Khiếu nại" icon={{ sf: 'exclamationmark.bubble.fill', md: 'gavel' }} onPress={() => go(`/vendor/finance/complaints/new?type=${t.targetType}&id=${t.targetId}`)} />
      ) : null}
    </Panel>
  );
}

const DECLARATION =
  'Tôi cam đoan nội dung đơn là đúng sự thật. Đơn gửi bằng tài khoản của tôi được coi là đơn có chữ ký (Điều 8 Luật Khiếu nại).';

/**
 * A first complaint against one decision (Điều 8 Luật Khiếu nại): annul, or a lower fine; why; up to
 * 5 photos or PDFs; and the household's declaration that the content is true.
 */
export function VendorComplaintFormScreen() {
  const params = useLocalSearchParams<{ type?: string; id?: string }>();
  const targets = useQuery({ queryKey: sanctionKeys.targets, queryFn: () => vendorSanctionApi.targets() });
  const target = targets.data?.find((t) => t.targetType === params.type && t.targetId === Number(params.id));
  if (targets.isPending || targets.isError || !target || !target.canComplain) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Gửi đơn khiếu nại' }} />
        {targets.isPending ? (
          <ListSkeleton rows={3} height={96} />
        ) : targets.isError ? (
          <ErrorState error={targets.error} onRetry={() => void targets.refetch()} />
        ) : (
          <StateView
            icon={{ sf: 'exclamationmark.triangle', md: 'report' }}
            tone="neutral"
            title="Không khiếu nại được quyết định này"
            body={target?.blockedReason ?? 'Không tìm thấy quyết định này trong hồ sơ của bạn.'}
            action={{ label: 'Quay lại', onPress: () => router.back() }}
          />
        )}
      </Screen>
    );
  }
  return <ComplaintForm target={target} />;
}

function ComplaintForm({ target }: { target: ComplaintTarget }) {
  const cache = useQueryClient();
  const picker = useFilePicker();
  const amendable = target.targetType === 'PENALTY' && target.amount != null;
  const [outcome, setOutcome] = useState<RequestedOutcome>('ANNUL');
  const [amount, setAmount] = useState('');
  const [content, setContent] = useState('');
  const [attachments, setAttachments] = useState<{ url: string; name: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [declared, setDeclared] = useState(false);
  const file = useMutation({
    mutationFn: () =>
      vendorSanctionApi.file({
        targetType: target.targetType,
        targetId: target.targetId,
        content: content.trim(),
        requestedOutcome: outcome,
        requestedAmount: outcome === 'AMEND' && amount ? Number(amount) : null,
        attachmentUrls: attachments.map((a) => a.url),
        declaration: declared,
      }),
    onSuccess: (result) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: sanctionKeys.complaints });
      void cache.invalidateQueries({ queryKey: sanctionKeys.targets });
      router.replace((result.id ? `/vendor/finance/complaints/${result.id}` : '/vendor/finance/complaints') as Href);
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
  });
  const attach = async () => {
    const picked = await picker.pick('Tài liệu kèm theo', true);
    if (!picked) return;
    setUploading(true);
    try {
      const uploaded = await vendorRegistrationApi.uploadEvidenceFile(picked);
      setAttachments((list) => [...list, { url: uploaded.fileUrl, name: picked.name }]);
    } catch (e) {
      showToast(errorMessage(e), 'error');
    } finally {
      setUploading(false);
    }
  };
  const amountError =
    outcome === 'AMEND' && amount && target.amount != null && Number(amount) >= target.amount ? `Phải nhỏ hơn ${formatVnd(target.amount)}.` : undefined;
  const ready = declared && content.trim().length > 0 && content.trim().length <= SANCTION_LIMITS.content && !amountError && !uploading;
  return (
    <View style={{ flex: 1 }}>
      <Screen
        footer={
          <Button label="Gửi đơn khiếu nại" size={56} icon={{ sf: 'paperplane.fill', md: 'send' }} loading={file.isPending} disabled={!ready || file.isPending} onPress={() => file.mutate()} />
        }
      >
        <Stack.Screen options={{ title: 'Gửi đơn khiếu nại' }} />
        <Panel title="Quyết định bị khiếu nại">
          <KeyValueList
            rows={facts([
              ['Quyết định', target.title],
              ['Số quyết định', target.decisionNumber],
              ['Ngày quyết định', day(target.decisionDate)],
              ['Số tiền', target.amount != null ? formatVnd(target.amount) : null],
              ['Khiếu nại đến hết ngày', day(target.lastDayToComplain)],
            ])}
          />
        </Panel>
        {amendable ? (
          <>
            <Heading title="Bạn đề nghị" />
            <Segments<RequestedOutcome>
              value={outcome}
              onChange={setOutcome}
              options={[
                { key: 'ANNUL', label: 'Huỷ quyết định' },
                { key: 'AMEND', label: 'Giảm tiền phạt' },
              ]}
            />
          </>
        ) : null}
        {outcome === 'AMEND' ? (
          <TextField
            label="Số tiền phạt bạn cho là đúng"
            optional
            value={amount}
            onChangeText={(v) => setAmount(v.replace(/[^0-9]/g, '').slice(0, 12))}
            keyboardType="number-pad"
            error={amountError}
            hint={amount ? formatVnd(Number(amount)) : undefined}
          />
        ) : null}
        <TextField
          label="Lý do và căn cứ khiếu nại"
          value={content}
          onChangeText={(v) => setContent(v.slice(0, SANCTION_LIMITS.content))}
          multiline
          placeholder="Điều bạn cho là sai: hành vi không xảy ra, ghi sai thời gian / địa điểm, mức phạt không đúng khung..."
          hint={`${content.trim().length}/${SANCTION_LIMITS.content} ký tự`}
        />
        <Heading title={`Tài liệu kèm theo (${attachments.length}/${SANCTION_LIMITS.attachments})`} note="Ảnh hiện trường, hoá đơn, giấy tờ liên quan. Mỗi tệp tối đa 5 MB." />
        {attachments.map((a) => (
          <View key={a.url} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon sf="paperclip" md="attach_file" size={16} color={colors.muted} />
            <Text numberOfLines={1} style={[text.callout, { flex: 1, color: colors.ink }]}>{a.name}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Bỏ tệp ${a.name}`}
              onPress={() => setAttachments((list) => list.filter((x) => x.url !== a.url))}
              style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
            >
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.danger }}>Bỏ</Text>
            </Pressable>
          </View>
        ))}
        {attachments.length < SANCTION_LIMITS.attachments ? (
          <Button label={uploading ? 'Đang tải lên…' : 'Thêm ảnh hoặc PDF'} variant="secondary" icon={{ sf: 'plus', md: 'add' }} loading={uploading} onPress={() => void attach()} />
        ) : null}
        <Panel>
          <Checkbox checked={declared} onChange={setDeclared}>
            <Text style={[text.footnote, { color: colors.ink }]}>{DECLARATION}</Text>
          </Checkbox>
        </Panel>
        <Text style={[text.footnote, { color: colors.muted }]}>
          Phường thụ lý hoặc trả lời không thụ lý trong 7 ngày làm việc. Việc khiếu nại không tự dừng việc thi hành quyết định, trừ khi phường quyết định tạm đình chỉ.
        </Text>
      </Screen>
      {picker.sheet}
    </View>
  );
}

/** One complaint: what was asked, how the ward is handling it, the refund it brought, its documents. */
export function VendorComplaintDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const complaintId = Number(id);
  const detail = useQuery({
    queryKey: sanctionKeys.complaint(complaintId),
    queryFn: () => vendorSanctionApi.complaint(complaintId),
    enabled: Number.isSafeInteger(complaintId) && complaintId > 0,
  });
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
  const deadline = isOpenComplaint(c.status) ? deadlineLine(c.daysLeft, c.currentDueOn, c.overdue) : '';
  return (
    <Screen gap={14} onRefresh={() => void detail.refetch()} refreshing={detail.isRefetching}>
      <Stack.Screen options={{ title: `Đơn khiếu nại #${c.complaintId}` }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ flex: 1, fontFamily: fonts.heavy, fontSize: 18, lineHeight: 24, color: colors.ink }}>{c.targetTitle}</Text>
        <StatusPill label={s.label} tone={s.tone} />
      </View>
      <NextStep words={c.nextStep} />
      {deadline ? <Text style={[text.footnote, { color: c.overdue ? colors.danger : colors.ink }]}>{deadline}</Text> : null}
      <Panel title="Đơn của bạn">
        <KeyValueList
          rows={facts([
            ['Quyết định bị khiếu nại', `${c.targetTitle}${c.targetDecisionNumber ? ` (số ${c.targetDecisionNumber})` : ''}`],
            ['Ngày quyết định', day(c.decisionDate)],
            ['Số tiền theo quyết định', c.targetAmount != null ? formatVnd(c.targetAmount) : null],
            ['Đề nghị', `${REQUESTED_OUTCOME_LABEL[c.requestedOutcome]}${c.requestedAmount != null ? `: ${formatVnd(c.requestedAmount)}` : ''}`],
            ['Nội dung', c.content],
            ['Tài liệu kèm theo', c.attachments.length > 0 ? `${c.attachments.length} tệp` : null],
            ['Gửi lúc', at(c.submittedAt)],
          ])}
        />
      </Panel>
      <Panel title="Phường giải quyết">
        <KeyValueList
          rows={facts([
            ['Hạn thụ lý', c.acceptedAt || c.status !== 'SUBMITTED' ? null : day(c.acceptanceDueOn)],
            ['Thụ lý', c.acceptedAt ? `${at(c.acceptedAt)}${c.isComplex ? ' · vụ việc phức tạp' : ''}` : null],
            ['Ý kiến khi thụ lý', c.acceptanceNote],
            ['Hạn giải quyết', day(c.resolutionDueOn)],
            ['Đối thoại', at(c.dialogueAt)],
            ['Tạm đình chỉ thi hành', c.executionSuspendedAt ? `Quyết định số ${c.suspensionDecisionNumber ?? ''}, ${at(c.executionSuspendedAt)}` : null],
            ['Kết quả', c.outcome ? `${DECISION_LABEL[c.outcome]}${c.amendedAmount != null ? `: ${formatVnd(c.amendedAmount)}` : ''}` : null],
            ['Quyết định giải quyết', c.resolutionDecisionNumber ? `Số ${c.resolutionDecisionNumber}, ${at(c.resolvedAt)}` : null],
            ['Người ký', c.resolverName ? `${c.resolverName}${c.resolverTitle ? ` (${c.resolverTitle})` : ''}` : null],
            ['Nội dung giải quyết', c.resolutionSummary],
            ['Rút đơn', at(c.withdrawnAt)],
          ])}
        />
      </Panel>
      {c.refund ? <RefundCard refund={c.refund} /> : null}
      <Panel title="Văn bản">
        <DocumentButton label="Đơn khiếu nại" path={complaintDocumentPath(c.complaintId, 'application')} fileName={complaintDocName(c.complaintId, 'application')} />
        {c.acceptedAt || c.status === 'NOT_ACCEPTED' ? (
          <DocumentButton
            label={c.status === 'NOT_ACCEPTED' ? 'Thông báo không thụ lý' : 'Thông báo thụ lý'}
            path={complaintDocumentPath(c.complaintId, 'acceptance')}
            fileName={complaintDocName(c.complaintId, 'acceptance')}
          />
        ) : null}
        {c.resolutionDecisionNumber ? (
          <DocumentButton label="Quyết định giải quyết" path={complaintDocumentPath(c.complaintId, 'resolution')} fileName={complaintDocName(c.complaintId, 'resolution')} />
        ) : null}
      </Panel>
      {isOpenComplaint(c.status) ? <WithdrawForm complaintId={c.complaintId} /> : null}
    </Screen>
  );
}

function WithdrawForm({ complaintId }: { complaintId: number }) {
  const cache = useQueryClient();
  const [reason, setReason] = useState('');
  const withdraw = useMutation({
    mutationFn: () => vendorSanctionApi.withdraw(complaintId, reason.trim() || null),
    onSuccess: (result) => {
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: sanctionKeys.complaint(complaintId) });
      void cache.invalidateQueries({ queryKey: sanctionKeys.complaints });
      void cache.invalidateQueries({ queryKey: sanctionKeys.targets });
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
  });
  return (
    <Panel title="Rút đơn khiếu nại">
      <TextField label="Lý do" optional value={reason} onChangeText={(v) => setReason(v.slice(0, SANCTION_LIMITS.note))} multiline />
      <Button
        label="Rút đơn"
        variant="danger"
        loading={withdraw.isPending}
        onPress={() =>
          Alert.alert('Rút đơn khiếu nại?', 'Phường dừng giải quyết đơn này. Bạn vẫn gửi lại được nếu còn trong 90 ngày.', [
            { text: 'Quay lại', style: 'cancel' },
            { text: 'Rút đơn', style: 'destructive', onPress: () => withdraw.mutate() },
          ])
        }
      />
    </Panel>
  );
}

// ================================================================= revocations

/** The money of a revocation, as frozen in the decision or as it would be if decided today. */
function SettlementCard({ settlement: s }: { settlement: RevocationSettlement }) {
  return (
    <Panel title="Tiền thuê và tiền đặt cọc">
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

/**
 * Thông báo thu hồi ô: notices and decisions to take a slot back. While a notice is open the household
 * explains (one message, by the day shown); once decided it sees the money settled and can complain.
 */
export function VendorRevocationsScreen() {
  const list = useQuery({ queryKey: sanctionKeys.revocations, queryFn: () => vendorSanctionApi.revocations() });
  return (
    <Screen gap={14} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      <Stack.Screen options={{ title: 'Thông báo thu hồi ô' }} />
      <Text style={[text.footnote, { color: colors.muted }]}>Phường phải thông báo trước và nghe bạn giải trình rồi mới được quyết định thu hồi.</Text>
      {list.isPending ? (
        <ListSkeleton rows={2} height={180} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <StateView icon={{ sf: 'checkmark.shield', md: 'verified_user' }} tone="neutral" title="Không có thông báo thu hồi nào" body="Ô của bạn không có thông báo hay quyết định thu hồi." />
      ) : (
        list.data.map((r) => <RevocationCard key={r.revocationId} revocation={r} />)
      )}
    </Screen>
  );
}

function RevocationCard({ revocation: r }: { revocation: Revocation }) {
  const s = REVOCATION_STATUS[r.status];
  const canExplain = r.status === 'NOTICED' && !r.explainedAt;
  return (
    <View style={{ gap: 12 }}>
      <Panel title={`Ô ${r.slotCode ?? ''} · ${r.kindLabel}`} aside={<StatusPill label={s.label} tone={s.tone} />}>
        <Text style={[text.footnote, { color: colors.muted }]}>{`Thông báo lúc ${at(r.noticedAt)}`}</Text>
        <NextStep words={r.nextStep} />
        <KeyValueList
          rows={facts([
            ['Hành vi / sự việc', r.grounds],
            ['Căn cứ', r.legalBasis],
            [
              'Giải trình',
              r.explainedAt
                ? `Đã gửi ${at(r.explainedAt)}`
                : r.status === 'NOTICED'
                  ? `${r.explanationMethod === 'DIRECT' ? 'Trực tiếp tại UBND phường hoặc trên StreetBiz' : 'Bằng văn bản trên StreetBiz'}, đến hết ngày ${day(r.explanationDueOn)}`
                  : 'Không có',
            ],
            ['Nội dung giải trình', r.explanationText],
            ['Quyết định thu hồi', r.decisionNumber ? `Số ${r.decisionNumber}, ${at(r.decidedAt)}` : null],
            ['Ý kiến của phường', r.decisionReasoning],
            ['Có hiệu lực từ', day(r.effectiveOn)],
            ['Bàn giao ô chậm nhất', day(r.handoverDueOn)],
            ['Tiền thuê đã hoàn', r.rentRefundedAt ? `${at(r.rentRefundedAt)} · chứng từ ${r.rentRefundReference ?? ''}` : null],
            ['Đóng', r.closedAt ? `${at(r.closedAt)}${r.closeReason ? `: ${r.closeReason}` : ''}` : null],
          ])}
        />
        {canExplain ? <ExplanationForm revocationId={r.revocationId} /> : null}
        <DocumentButton label="Thông báo dự kiến thu hồi" path={revocationDocumentPath(r.revocationId, 'notice')} fileName={revocationDocName(r.revocationId, 'notice')} />
        {r.decisionNumber ? (
          <DocumentButton label="Quyết định thu hồi" path={revocationDocumentPath(r.revocationId, 'decision')} fileName={revocationDocName(r.revocationId, 'decision')} />
        ) : null}
        {r.status === 'DECIDED' ? (
          r.openComplaintId ? (
            <Button label="Xem đơn khiếu nại đang giải quyết" variant="secondary" onPress={() => go(`/vendor/finance/complaints/${r.openComplaintId}`)} />
          ) : (
            <Button
              label="Khiếu nại quyết định thu hồi (trong 90 ngày)"
              variant="secondary"
              icon={{ sf: 'exclamationmark.bubble.fill', md: 'gavel' }}
              onPress={() => go(`/vendor/finance/complaints/new?type=REVOCATION&id=${r.revocationId}`)}
            />
          )
        ) : null}
      </Panel>
      {r.status !== 'WITHDRAWN' ? <SettlementCard settlement={r.settlement} /> : null}
    </View>
  );
}

function ExplanationForm({ revocationId }: { revocationId: number }) {
  const cache = useQueryClient();
  const [message, setMessage] = useState('');
  const explain = useMutation({
    mutationFn: () => vendorSanctionApi.explain(revocationId, message.trim()),
    onSuccess: (result) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: sanctionKeys.revocations });
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
  });
  return (
    <View style={{ gap: 10 }}>
      <TextField
        label="Ý kiến của bạn về việc thu hồi"
        value={message}
        onChangeText={(v) => setMessage(v.slice(0, SANCTION_LIMITS.content))}
        multiline
        placeholder="Điều không đúng, việc bạn đã khắc phục, hoàn cảnh cần phường xem xét."
        hint={`${message.trim().length}/${SANCTION_LIMITS.content} ký tự. Chỉ gửi được một lần.`}
      />
      <Button
        label="Gửi giải trình"
        loading={explain.isPending}
        disabled={!message.trim() || explain.isPending}
        onPress={() =>
          Alert.alert('Gửi giải trình?', 'Giải trình chỉ gửi được một lần; người có thẩm quyền đọc trước khi quyết định.', [
            { text: 'Quay lại', style: 'cancel' },
            { text: 'Gửi', onPress: () => explain.mutate() },
          ])
        }
      />
    </View>
  );
}
