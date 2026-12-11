import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { showToast } from '@/components/feedback/Toast';
import { ApiError, errorMessage } from '@/core/api';
import { colors, fonts, radius, shadow, statusTones, tabular, text } from '@/theme';
import { formatDate, formatVietnamDateTime } from '@/utils/format';
import { daysLeftWords, dueStateOf } from '../inbox-order';
import { complianceApi, type WardEnrollmentDetail } from '../ward-api';
import { workflowKey } from '../workflow-queries';

/**
 * Bước 4–5: reception of a filed registration, the first of the four steps, same as the web desk.
 * The officer holding the reception function checks the filing is complete and presses "Tiếp nhận
 * hồ sơ"; the server issues the receipt number and the due day (working days). An incomplete
 * filing goes through the "Thiếu thành phần" step instead. The clock never approves.
 */
export function ReceptionCard({
  d,
  queryKey,
  canReceive = true,
}: {
  d: WardEnrollmentDetail;
  queryKey: readonly unknown[];
  /** Bước 5: only an officer with the reception function receives the file. */
  canReceive?: boolean;
}) {
  const cache = useQueryClient();
  const receive = useMutation({
    mutationFn: () => complianceApi.receiveRegistration(d.id, { complete: true, expectedStatus: d.status }),
    onSuccess: (workflow) => {
      cache.setQueryData(workflowKey(d.id), workflow);
      // The receipt number and the due day come back with the dossier.
      void cache.invalidateQueries({ queryKey });
      void cache.invalidateQueries({ queryKey: ['ward', 'inbox'] });
      showToast('Đã tiếp nhận hồ sơ');
    },
    onError: (err) => {
      showToast(errorMessage(err), 'error');
      // Someone else received it first: show the file as it is now.
      if (err instanceof ApiError && err.status === 409) void cache.invalidateQueries({ queryKey });
    },
  });

  const p = d.procedure;
  const receipt = p?.receiptNumber ?? d.receiptNumber ?? null;
  const receivedAt = p?.receivedAt ?? d.receivedAt ?? null;
  const dueOn = p?.resultDueOn ?? d.resultDueOn ?? null;
  const left = p?.workingDaysLeft ?? d.workingDaysLeft ?? null;
  const state = dueStateOf(p ?? d);

  if (d.status === 'SUBMITTED' && !receipt) {
    if (!canReceive) return null;
    return (
      <View style={{ gap: 12, padding: 16, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <Icon sf="tray.and.arrow.down.fill" md="move_to_inbox" size={20} color={colors.sign} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[text.headline, { color: colors.ink }]}>Hồ sơ chờ tiếp nhận</Text>
            <Text style={[text.footnote, { color: colors.muted }]}>Kiểm tra đủ thành phần hồ sơ rồi bấm tiếp nhận. Hệ thống cấp số biên nhận và tính ngày hẹn trả theo ngày làm việc.</Text>
          </View>
        </View>
        <Button label="Tiếp nhận hồ sơ" variant="sign" size={56} icon={{ sf: 'checkmark.circle.fill', md: 'check_circle' }} loading={receive.isPending} onPress={() => receive.mutate()} />
      </View>
    );
  }
  if (!receipt && !dueOn) return null;

  const tone = state === 'OVERDUE' ? statusTones.danger : state === 'DUE_SOON' ? statusTones.pending : statusTones.ok;
  const words = daysLeftWords(left);
  return (
    <View style={{ gap: 10, padding: 16, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[text.caption, { color: colors.muted }]}>Số biên nhận</Text>
          <Text style={[text.headline, tabular, { color: colors.ink }]}>{receipt ?? '—'}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[text.caption, { color: colors.muted }]}>Hạn trả kết quả</Text>
          <Text style={[text.headline, tabular, { color: colors.ink }]}>{dueOn ? formatDate(dueOn) : '—'}</Text>
        </View>
      </View>
      {receivedAt ? (
        <Text style={[text.footnote, { color: colors.muted }]}>
          Tiếp nhận {formatVietnamDateTime(receivedAt)}
          {p?.receivedByName ? `, ${p.receivedByName}` : ''}
        </Text>
      ) : null}
      {words ? (
        <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28, paddingHorizontal: 10, borderRadius: radius.full, backgroundColor: tone.wash }}>
          <Icon sf="timer" md="timer" size={14} color={tone.ink} />
          <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: tone.ink }}>{words}</Text>
        </View>
      ) : null}
    </View>
  );
}
