import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Chip } from '@/components/common/Chip';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { showToast } from '@/components/feedback/Toast';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { StatusHeader } from '@/components/native/StatusHeader';
import { ApiError, errorMessage } from '@/core/api';
import { colors, fonts, text } from '@/theme';
import {
  complianceApi,
  DEFAULT_APPROVAL_REASON,
  itemReady,
  SUPPLEMENT_ITEMS,
  type RegistrationWorkflow,
  type ReviewVerdict,
  type SupplementItemInput,
} from '../ward-api';
import { useMyFunctions, useRegistrationWorkflow, workflowKey } from '../workflow-queries';
import { enrollmentKey } from './RegistrationReview';

/** Bước 5 steps that need words from the officer; reception "đủ thành phần" is one tap on the review. */
export type RegistrationStepKind = 'RECEIVE_INCOMPLETE' | 'ASSIGN' | 'OPINION' | 'DECIDE' | 'RETURN' | 'AUTHORIZATION';
const KINDS: RegistrationStepKind[] = ['RECEIVE_INCOMPLETE', 'ASSIGN', 'OPINION', 'DECIDE', 'RETURN', 'AUTHORIZATION'];
const isKind = (k: string | undefined): k is RegistrationStepKind => KINDS.includes(k as RegistrationStepKind);

const TITLES: Record<RegistrationStepKind, string> = {
  RECEIVE_INCOMPLETE: 'Thiếu thành phần',
  ASSIGN: 'Phân công thẩm định',
  OPINION: 'Ý kiến thẩm định',
  DECIDE: 'Quyết định',
  RETURN: 'Trả lại chuyên viên',
  AUTHORIZATION: 'Kiểm tra ủy quyền',
};

const VERDICTS: { value: ReviewVerdict; label: string }[] = [
  { value: 'APPROVE', label: 'Đồng ý cấp' },
  { value: 'MORE_INFO', label: 'Yêu cầu bổ sung' },
  { value: 'REJECT', label: 'Từ chối' },
];

/**
 * One step of the four-step review, in its own modal as the single decision was. The server still
 * checks the officer's function, the file's ward and the status it was shown (403 / 409), and the
 * same words and calls as the web desk are used.
 */
export function RegistrationStepScreen() {
  const { id, step: rawStep } = useLocalSearchParams<{ id: string; step?: string }>();
  const step: RegistrationStepKind = isKind(rawStep) ? rawStep : 'OPINION';
  const cache = useQueryClient();
  const detail = useQuery({ queryKey: enrollmentKey(id), queryFn: () => complianceApi.getEnrollment(id!), enabled: Boolean(id) });
  const flow = useRegistrationWorkflow(id);
  const staff = useMyFunctions(step === 'ASSIGN');
  const [verdict, setVerdict] = useState<ReviewVerdict>('APPROVE');
  const [words, setWords] = useState('');
  const [items, setItems] = useState<SupplementItemInput[]>([]);
  const [officer, setOfficer] = useState<number | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [signed, setSigned] = useState(false);
  const [notarized, setNotarized] = useState(false);
  const [busy, setBusy] = useState(false);

  const header = <Stack.Screen options={{ title: TITLES[step] }} />;
  if (detail.isPending || flow.isPending) {
    return (
      <Screen>
        {header}
        <ListSkeleton rows={2} height={90} />
      </Screen>
    );
  }
  if (detail.isError || flow.isError) {
    const error = detail.error ?? flow.error;
    return (
      <Screen>
        {header}
        <ErrorState error={error} onRetry={() => void (detail.isError ? detail.refetch() : flow.refetch())} />
      </Screen>
    );
  }
  const d = detail.data;
  const workflow = flow.data;
  const withVerdict = step === 'OPINION' || step === 'DECIDE';
  const asksItems = step === 'RECEIVE_INCOMPLETE' || (withVerdict && verdict === 'MORE_INFO');
  // Route A: the leader confirms the code read on the original certificate.
  const routeA = step === 'DECIDE' && verdict === 'APPROVE' && d.entryRoute === 'EXISTING_CERTIFICATE';
  const confirmedCode = (code ?? d.householdBusinessCode ?? '').trim();
  const approveLocked = withVerdict && verdict === 'APPROVE' && !d.identityVerified;
  // A decision to approve may go without words (the web sends the standard reason); the rest need them.
  const needsWords =
    step === 'OPINION' || step === 'RETURN' || (step === 'DECIDE' && verdict !== 'APPROVE');
  const showsWords = step !== 'ASSIGN';
  const ready =
    !approveLocked &&
    (!needsWords || words.trim().length > 0) &&
    (step !== 'RECEIVE_INCOMPLETE' || items.length > 0) &&
    items.every(itemReady);

  const submit = async () => {
    setBusy(true);
    try {
      const note = words.trim();
      const sent = asksItems ? items : undefined;
      const expected = workflow.status;
      let next: RegistrationWorkflow;
      switch (step) {
        case 'RECEIVE_INCOMPLETE':
          next = await complianceApi.receiveRegistration(d.id, { complete: false, items, reason: note || undefined, expectedStatus: expected });
          break;
        case 'ASSIGN':
          next = await complianceApi.assignRegistration(d.id, officer, expected);
          break;
        case 'OPINION':
          next = await complianceApi.registrationOpinion(d.id, { opinion: verdict, reason: note, items: sent, expectedStatus: expected });
          break;
        case 'DECIDE':
          next = await complianceApi.decideRegistration(d.id, {
            decision: verdict,
            reason: note || DEFAULT_APPROVAL_REASON,
            items: sent,
            expectedStatus: expected,
            confirmedHouseholdCode: routeA && confirmedCode ? confirmedCode : null,
          });
          break;
        case 'AUTHORIZATION':
          next = await complianceApi.authorizationCheck(d.id, { allMembersSigned: signed, notarized, note: note || null });
          break;
        default:
          next = await complianceApi.returnRegistration(d.id, note, expected);
      }
      cache.setQueryData(workflowKey(id), next);
      void cache.invalidateQueries({ queryKey: ['ward'] });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(
        step === 'ASSIGN'
          ? 'Đã phân công chuyên viên thẩm định'
          : step === 'OPINION'
            ? 'Đã ghi ý kiến thẩm định'
            : step === 'RETURN'
              ? 'Đã trả lại chuyên viên'
              : step === 'RECEIVE_INCOMPLETE'
                ? 'Đã gửi yêu cầu bổ sung thành phần hồ sơ'
                : step === 'AUTHORIZATION'
                  ? 'Đã ghi kết quả kiểm tra ủy quyền'
                  : verdict === 'APPROVE'
                    ? 'Đã phê duyệt hồ sơ'
                    : 'Đã ghi quyết định',
      );
      router.back();
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      showToast(errorMessage(e), 'error');
      // Another officer acted first: show the file as it is now.
      if (e instanceof ApiError && e.status === 409) {
        void cache.invalidateQueries({ queryKey: workflowKey(id) });
        void cache.invalidateQueries({ queryKey: enrollmentKey(id) });
        router.back();
      }
    } finally {
      setBusy(false);
    }
  };

  const specialists = staff.data?.specialists ?? [];
  const lastOpinion = [...workflow.timeline].reverse().find((r) => r.step === 'REVIEW' && r.opinion);

  return (
    <Screen
      gap={20}
      footer={
        <Button
          label={
            step === 'OPINION'
              ? 'Ghi ý kiến, chuyển lãnh đạo'
              : step === 'DECIDE'
                ? 'Ra quyết định'
                : step === 'ASSIGN'
                  ? 'Phân công'
                  : step === 'RETURN'
                    ? 'Trả lại'
                    : step === 'AUTHORIZATION'
                      ? 'Ghi kết quả kiểm tra'
                      : 'Gửi yêu cầu bổ sung'
          }
          size={56}
          variant={withVerdict && verdict === 'REJECT' ? 'danger' : 'sign'}
          loading={busy}
          disabled={busy || !ready}
          onPress={() => void submit()}
        />
      }
    >
      {header}
      <Text style={[text.title3, { color: colors.ink, fontFamily: fonts.heavy }]}>{d.displayName || d.ownerName}</Text>

      {step === 'DECIDE' && lastOpinion ? (
        <StatusHeader tone="neutral" title={`Ý kiến của ${lastOpinion.officerName}`} detail={lastOpinion.opinion ?? undefined} />
      ) : null}

      {step === 'ASSIGN' ? (
        <View style={{ gap: 8 }}>
          <Text style={[text.footnote, { color: colors.muted }]}>Chuyên viên thẩm định</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Tự động (ít việc nhất)" selected={officer == null} onPress={() => setOfficer(null)} />
            {specialists.map((s) => (
              <Chip
                key={s.userId}
                label={`${s.name}${s.userId === staff.data?.userId ? ' (tôi)' : ''} · ${s.openFiles} hồ sơ`}
                selected={officer === s.userId}
                onPress={() => setOfficer(s.userId)}
              />
            ))}
          </View>
        </View>
      ) : null}

      {step === 'AUTHORIZATION' ? (
        <View style={{ gap: 8 }}>
          <Text style={[text.footnote, { color: colors.muted }]}>
            Cán bộ tự đối chiếu biên bản họp / văn bản ủy quyền của hộ; hệ thống không xác minh chữ ký, chỉ ghi nhận cán bộ đã kiểm tra.
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Đủ chữ ký các thành viên" selected={signed} onPress={() => setSigned((v) => !v)} />
            <Chip label="Có dấu công chứng/chứng thực" selected={notarized} onPress={() => setNotarized((v) => !v)} />
          </View>
        </View>
      ) : null}

      {withVerdict ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {VERDICTS.map((v) => (
            <Chip key={v.value} label={v.label} selected={verdict === v.value} onPress={() => setVerdict(v.value)} />
          ))}
        </View>
      ) : null}

      {approveLocked ? (
        <StatusHeader tone="danger" icon={{ sf: 'lock.fill', md: 'lock' }} title="Chưa có xác nhận đã đối chiếu CCCD bản chính" detail="Cán bộ tiếp nhận hoặc chuyên viên phải xác nhận trước khi đồng ý cấp." />
      ) : null}

      {routeA ? (
        <TextField label="Mã số hộ kinh doanh đã đối chiếu trên bản chính" value={code ?? d.householdBusinessCode ?? ''} onChangeText={setCode} editable={!busy} />
      ) : null}

      {asksItems ? <ItemsEditor items={items} onChange={setItems} /> : null}

      {showsWords ? (
        <TextField
          label={
            step === 'RECEIVE_INCOMPLETE'
              ? 'Ghi chú cho hộ kinh doanh'
              : step === 'RETURN'
                ? 'Lý do trả lại chuyên viên'
                : step === 'AUTHORIZATION'
                  ? 'Ghi chú kiểm tra'
                  : step === 'OPINION'
                    ? 'Ý kiến thẩm định'
                    : 'Lý do quyết định'
          }
          optional={!needsWords}
          value={words}
          onChangeText={(v) => setWords(v.slice(0, 1000))}
          multiline
          hint={`${words.trim().length}/1000 ký tự`}
          editable={!busy}
        />
      ) : null}
    </Screen>
  );
}

/** Pick the items the vendor must add or correct; "Nội dung khác" takes its own words. */
function ItemsEditor({ items, onChange }: { items: SupplementItemInput[]; onChange: (next: SupplementItemInput[]) => void }) {
  const picked = new Map(items.map((i) => [i.code, i]));
  const toggle = (code: string) =>
    onChange(picked.has(code) ? items.filter((i) => i.code !== code) : [...items, { code, label: code === 'OTHER' ? '' : null }]);
  const other = picked.get('OTHER');

  return (
    <View style={{ gap: 12 }}>
      <Text style={[text.headline, { color: colors.ink }]}>Nội dung cần bổ sung</Text>
      <Text style={[text.footnote, { color: colors.muted }]}>Hộ kinh doanh chỉ được sửa đúng các mục được liệt kê.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {SUPPLEMENT_ITEMS.map((c) => (
          <Chip
            key={c.code}
            label={c.code === 'OTHER' ? c.label : `${c.code}: ${c.label}`}
            selected={picked.has(c.code)}
            onPress={() => toggle(c.code)}
          />
        ))}
      </View>
      {other ? (
        <TextField
          label="Ghi rõ nội dung khác"
          value={other.label ?? ''}
          onChangeText={(v) => onChange(items.map((i) => (i.code === 'OTHER' ? { ...i, label: v.slice(0, 200) } : i)))}
        />
      ) : null}
    </View>
  );
}
