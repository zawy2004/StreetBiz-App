import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, Stack, type Href } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { KeyValueList } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { StateView } from '@/components/feedback/StateView';
import { showToast } from '@/components/feedback/Toast';
import { DateField } from '@/components/forms/DateField';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage } from '@/core/api';
import { colors, text } from '@/theme';
import { formatVnd } from '@/utils/format';
import { Choice, NextStep, Panel, StepForm, facts } from '../components/SanctionParts';
import {
  SANCTION_LIMITS,
  wardSanctionApi,
  wardSanctionKeys,
  type PenaltyRefund,
} from '../sanction-api';
import { REFUND_STATUS, at, day } from '../sanction-view';
import { useSanctionAuthority } from '../useSanctionAuthority';

type Tab = 'TODO' | 'WAITING' | 'DONE' | 'ALL';

/** The ward acts on AWAITING_ORDER (the order), ORDER_SENT and DISPUTED (the Treasury's reference). */
const forWard = (r: PenaltyRefund) =>
  r.status === 'AWAITING_ORDER' || r.status === 'ORDER_SENT' || r.status === 'DISPUTED';
const matches = (view: Tab, r: PenaltyRefund) =>
  view === 'ALL' ||
  (view === 'TODO' && forWard(r)) ||
  (view === 'WAITING' && (r.status === 'AWAITING_ACCOUNT' || r.status === 'REFUNDED')) ||
  (view === 'DONE' && r.status === 'CONFIRMED');

/** Today in Vietnam as "yyyy-MM-dd". */
const todayVn = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

/**
 * Fines a changed decision no longer owes: the money sits with the State Treasury, so the ward records
 * the refund order (Lệnh hoàn trả khoản thu NSNN) once the household gave its account, then the
 * Treasury's reference. The household confirms it got the money, or says it did not.
 */
export function WardPenaltyRefundsScreen() {
  const [view, setView] = useState<Tab>('TODO');
  const list = useQuery({
    queryKey: wardSanctionKeys.refunds(),
    queryFn: () => wardSanctionApi.refunds(),
  });
  const all = list.data ?? [];
  const count = (v: Tab) => all.filter((r) => matches(v, r)).length;
  const shown = all
    .filter((r) => matches(view, r))
    .sort(
      (a, b) =>
        Number(b.orderOverdue) - Number(a.orderOverdue) || b.createdAt.localeCompare(a.createdAt),
    );
  return (
    <Screen gap={14} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      <Stack.Screen options={{ title: 'Hoàn tiền phạt' }} />
      <Text style={[text.footnote, { color: colors.muted }]}>
        Tiền phạt đã nộp vào Kho bạc mà quyết định bị huỷ hoặc sửa giảm. Phường lập Lệnh hoàn trả
        gửi Kho bạc; Kho bạc chuyển tiền cho hộ.
      </Text>
      <Choice
        value={view}
        options={[
          { value: 'TODO', label: `Phường cần làm (${count('TODO')})` },
          { value: 'WAITING', label: `Chờ hộ kinh doanh (${count('WAITING')})` },
          { value: 'DONE', label: `Đã xong (${count('DONE')})` },
          { value: 'ALL', label: `Tất cả (${all.length})` },
        ]}
        onChange={setView}
      />
      {list.isPending ? (
        <ListSkeleton rows={2} height={160} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : shown.length === 0 ? (
        <StateView
          icon={{ sf: 'checkmark.circle', md: 'check_circle' }}
          tone="neutral"
          title="Không có khoản nào"
          body="Không có khoản hoàn tiền phạt ở mục này."
        />
      ) : (
        shown.map((r) => <RefundCard key={r.refundId} refund={r} />)
      )}
    </Screen>
  );
}

function RefundCard({ refund: r }: { refund: PenaltyRefund }) {
  const { canDecide } = useSanctionAuthority();
  const s = REFUND_STATUS[r.status];
  return (
    <Panel
      title={`${r.vendorName ?? 'Hộ kinh doanh'} · ${formatVnd(r.total)}`}
      aside={<StatusPill label={s.label} tone={s.tone} />}
    >
      <Text style={[text.footnote, { color: colors.muted }]}>
        {`Khoản hoàn #${r.refundId} · ${r.complaintId ? `theo đơn khiếu nại #${r.complaintId}` : 'phường tự huỷ / sửa quyết định'} · ${r.statusLabel}`}
      </Text>
      <NextStep words={r.nextStep} />
      <KeyValueList
        rows={facts([
          ['Quyết định xử phạt', r.penaltyDecisionNumber],
          ['Căn cứ hoàn', `${r.basisDecisionNumber}, ${at(r.basisDecidedAt)}`],
          ['Tiền phạt', formatVnd(r.fineAmount)],
          ['Tiền chậm nộp', r.lateAmount > 0 ? formatVnd(r.lateAmount) : null],
          [
            'Tài khoản của hộ',
            r.accountNumber
              ? `${r.accountHolder ?? ''} · ${r.accountNumber} · ${r.bankName ?? ''}`
              : null,
          ],
          ['Hạn lập lệnh', day(r.orderDueOn)],
          ['Lệnh hoàn trả', r.orderNumber ? `Số ${r.orderNumber}, ${day(r.orderIssuedOn)}` : null],
          [
            'Kho bạc đã hoàn',
            r.treasuryReference ? `${r.treasuryReference}, ${day(r.treasuryRefundedOn)}` : null,
          ],
          ['Hộ xác nhận', at(r.vendorConfirmedAt)],
          [
            'Hộ báo chưa nhận',
            r.disputedAt ? `${at(r.disputedAt)}${r.disputeNote ? `: ${r.disputeNote}` : ''}` : null,
          ],
        ])}
      />
      {r.complaintId ? (
        <Button
          label={`Mở đơn khiếu nại #${r.complaintId}`}
          variant="secondary"
          onPress={() => router.push(`/ward/more/complaints/${r.complaintId}` as Href)}
        />
      ) : null}
      {r.status === 'AWAITING_ORDER' ? (
        canDecide ? (
          <OrderForm refund={r} />
        ) : canDecide === false ? (
          <Text style={[text.footnote, { color: colors.ink }]}>
            Lệnh hoàn trả do người đã ra quyết định (Chủ tịch, Phó Chủ tịch UBND phường hoặc người
            được giao) ký.
          </Text>
        ) : null
      ) : null}
      {r.status === 'ORDER_SENT' || r.status === 'DISPUTED' ? <TreasuryForm refund={r} /> : null}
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
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
    // Refetch after an error too: a 409 means another officer already moved the file on.
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: ['ward', 'penalty-refunds'] });
      void cache.invalidateQueries({ queryKey: ['ward', 'sanction-complaint'] });
    },
  });
}

function OrderForm({ refund: r }: { refund: PenaltyRefund }) {
  const [number, setNumber] = useState('');
  const [issuedOn, setIssuedOn] = useState(todayVn());
  const step = useRefundStep(() =>
    wardSanctionApi.recordOrder(r.refundId, { orderNumber: number.trim(), issuedOn }),
  );
  return (
    <StepForm
      title="Ghi Lệnh hoàn trả đã gửi Kho bạc"
      confirmLabel="Ghi nhận lệnh hoàn trả"
      disabled={!number.trim() || !issuedOn}
      pending={step.isPending}
      onConfirm={() => step.mutate()}
    >
      <TextField
        label="Số Lệnh hoàn trả khoản thu NSNN *"
        value={number}
        onChangeText={setNumber}
        maxLength={SANCTION_LIMITS.number}
      />
      <DateField
        label="Ngày lập lệnh"
        value={issuedOn}
        onChange={setIssuedOn}
        maximumDate={new Date()}
      />
      <Text
        style={[text.footnote, { color: colors.muted }]}
      >{`Lệnh ghi tài khoản hộ đã nhập: ${r.accountHolder ?? ''} · ${r.accountNumber ?? ''} · ${r.bankName ?? ''}.`}</Text>
    </StepForm>
  );
}

function TreasuryForm({ refund: r }: { refund: PenaltyRefund }) {
  const [reference, setReference] = useState('');
  const [refundedOn, setRefundedOn] = useState(todayVn());
  const step = useRefundStep(() =>
    wardSanctionApi.recordTreasuryRefund(r.refundId, { reference: reference.trim(), refundedOn }),
  );
  return (
    <StepForm
      title={
        r.status === 'DISPUTED'
          ? 'Kho bạc đã hoàn lại (sau khi hộ báo chưa nhận)'
          : 'Kho bạc đã hoàn tiền'
      }
      confirmLabel="Ghi nhận chứng từ Kho bạc"
      disabled={!reference.trim() || !refundedOn}
      pending={step.isPending}
      onConfirm={() => step.mutate()}
    >
      <TextField
        label="Số chứng từ hoàn trả của Kho bạc *"
        value={reference}
        onChangeText={setReference}
        maxLength={100}
      />
      <DateField
        label="Ngày Kho bạc hoàn"
        value={refundedOn}
        onChange={setRefundedOn}
        maximumDate={new Date()}
      />
      <Text style={[text.footnote, { color: colors.muted }]}>
        Hộ kinh doanh được báo để kiểm tra tài khoản và xác nhận đã nhận tiền.
      </Text>
    </StepForm>
  );
}
