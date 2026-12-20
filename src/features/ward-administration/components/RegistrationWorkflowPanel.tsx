import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Chip } from '@/components/common/Chip';
import { showToast } from '@/components/feedback/Toast';
import { TextField } from '@/components/forms/TextField';
import { ApiError, errorMessage } from '@/core/api';
import { colors, fonts, radius, text } from '@/theme';
import { formatVietnamDateTime } from '@/utils/format';
import { stageOf } from '../registration-workflow';
import {
  caseworkApi,
  SUPPLEMENT_ITEMS,
  WARD_FUNCTION_LABELS,
  type RegistrationVerdict,
  type RegistrationWorkflow,
  type SupplementItemInput,
} from '../registration-workflow-api';

const VERDICTS: { value: RegistrationVerdict; label: string }[] = [
  { value: 'APPROVE', label: 'Đồng ý cấp' },
  { value: 'MORE_INFO', label: 'Yêu cầu bổ sung' },
  { value: 'REJECT', label: 'Từ chối' },
];
const APPROVE_DEFAULT = 'Hồ sơ hợp lệ, đủ điều kiện cấp Giấy chứng nhận đăng ký hộ kinh doanh';

export const caseworkKey = (id: string) => ['ward', 'casework', id] as const;
const meKey = ['ward', 'casework', 'me'] as const;

/** Ticks the supplement items, with a free label for "Nội dung khác". */
function SupplementPicker({ value, onChange }: { value: SupplementItemInput[]; onChange: (items: SupplementItemInput[]) => void }) {
  const other = value.find((i) => i.code === 'OTHER');
  const toggle = (code: string) =>
    onChange(value.some((i) => i.code === code) ? value.filter((i) => i.code !== code) : [...value, { code, label: code === 'OTHER' ? '' : null }]);
  return (
    <View style={{ gap: 8 }}>
      <Text style={[text.subhead, { color: colors.ink, fontFamily: fonts.semibold }]}>Nội dung cần bổ sung</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {SUPPLEMENT_ITEMS.map((item) => (
          <Chip
            key={item.code}
            label={item.label}
            accessibilityRole="checkbox"
            selected={value.some((i) => i.code === item.code)}
            onPress={() => toggle(item.code)}
          />
        ))}
      </View>
      {other ? (
        <TextField
          label="Ghi rõ nội dung khác"
          value={other.label ?? ''}
          onChangeText={(t) => onChange(value.map((i) => (i.code === 'OTHER' ? { ...i, label: t } : i)))}
        />
      ) : null}
    </View>
  );
}

function Note({ children }: { children: string }) {
  return <Text style={[text.footnote, { color: colors.muted }]}>{children}</Text>;
}

/**
 * Bước 5: tiếp nhận -> phân công -> thẩm định -> quyết định. The steps taken so far and the ones
 * this officer may take now -- the server says which (allowedActions) and checks them again.
 * Mirrors the web's RegistrationWorkflowPanel.
 */
export function RegistrationWorkflowPanel({
  id,
  entryRoute,
  declaredCode,
  onChanged,
}: {
  id: string;
  entryRoute?: string | null;
  declaredCode?: string | null;
  onChanged: () => void;
}) {
  const cache = useQueryClient();
  const flowQuery = useQuery({ queryKey: caseworkKey(id), queryFn: () => caseworkApi.timeline(id) });
  const staff = useQuery({ queryKey: meKey, queryFn: () => caseworkApi.myFunctions() }).data;
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [verdict, setVerdict] = useState<RegistrationVerdict>('APPROVE');
  const [items, setItems] = useState<SupplementItemInput[]>([]);
  const [incomplete, setIncomplete] = useState(false);
  const [assignee, setAssignee] = useState<number | null>(null);
  const [code, setCode] = useState(declaredCode ?? '');
  const [signed, setSigned] = useState(false);
  const [notarized, setNotarized] = useState(false);

  const flow = flowQuery.data;
  if (!flow) return null;
  const can = (action: string) => flow.allowedActions.includes(action as never);
  const expected = flow.status;

  const run = async (work: () => Promise<RegistrationWorkflow>, done: string) => {
    // A ref, not state: a second tap in the same frame must not send twice.
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      cache.setQueryData(caseworkKey(id), await work());
      setReason('');
      setItems([]);
      setIncomplete(false);
      showToast(done);
      onChanged();
    } catch (err) {
      showToast(errorMessage(err), 'error');
      // Another officer moved the file first: show it as it is now.
      if (err instanceof ApiError && err.status === 409) {
        void cache.invalidateQueries({ queryKey: caseworkKey(id) });
        onChanged();
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const cleanItems = () => items.filter((i) => i.code !== 'OTHER' || (i.label ?? '').trim());
  const needsReason = verdict !== 'APPROVE' && !reason.trim();
  const openSupplements = flow.supplementRequests.filter((r) => !r.resolvedAt);
  const stage = stageOf(flow.status);

  return (
    <View style={{ gap: 14, backgroundColor: colors.card, borderRadius: radius.card, padding: 16 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={[text.title3, { color: colors.ink }]}>
          Quy trình xử lý hồ sơ
        </Text>
        {staff ? <Note>{`Chức năng của bạn: ${staff.functions.map((f) => WARD_FUNCTION_LABELS[f]).join(', ')}`}</Note> : null}
        {stage ? <Note>{`Bước hiện tại: ${stage.label}`}</Note> : null}
      </View>

      <View accessibilityLabel="Các bước đã thực hiện" style={{ gap: 8 }}>
        {flow.timeline.length === 0 ? <Note>Chưa có bước nào được ghi nhận.</Note> : null}
        {flow.timeline.map((t) => (
          <View key={t.id} style={{ gap: 2 }}>
            <Text style={[text.subhead, { color: colors.ink }]}>
              {`${t.stepLabel} · ${t.outcomeLabel} · ${t.officerName} · ${formatVietnamDateTime(t.createdAt)}`}
            </Text>
            {t.opinion ? <Note>{t.opinion}</Note> : null}
            {t.items.map((i) => (
              <Note key={i.code}>{`• ${i.label}${i.reason ? `: ${i.reason}` : ''}`}</Note>
            ))}
            {t.singleOfficerDecision ? <Note>Phường một cán bộ: cùng người thẩm định và quyết định</Note> : null}
          </View>
        ))}
      </View>

      {flow.assignedToName ? <Note>{`Chuyên viên thẩm định: ${flow.assignedToName}`}</Note> : null}
      {openSupplements.length > 0 ? (
        <Note>{`Đang chờ người bán bổ sung: ${openSupplements.map((r) => r.label).join('; ')}`}</Note>
      ) : null}

      {can('receive') ? (
        <View style={{ gap: 10 }}>
          <Note>
            Bộ phận tiếp nhận: kiểm tra thành phần hồ sơ. Đủ thì tiếp nhận (cấp số biên nhận), thiếu thì yêu cầu bổ sung đúng nội dung còn thiếu.
          </Note>
          {incomplete ? (
            <>
              <SupplementPicker value={items} onChange={setItems} />
              <TextField label="Ghi chú (không bắt buộc)" value={reason} onChangeText={setReason} multiline />
              <Button
                label="Gửi yêu cầu bổ sung"
                variant="secondary"
                disabled={busy || cleanItems().length === 0}
                onPress={() =>
                  run(
                    () =>
                      caseworkApi.receive(id, {
                        complete: false,
                        items: cleanItems(),
                        reason: reason.trim() || undefined,
                        expectedStatus: expected,
                      }),
                    'Đã yêu cầu bổ sung hồ sơ',
                  )
                }
              />
              <Button label="Quay lại" variant="secondary" onPress={() => setIncomplete(false)} />
            </>
          ) : (
            <>
              <Button
                label="Tiếp nhận hồ sơ"
                variant="sign"
                disabled={busy}
                onPress={() => run(() => caseworkApi.receive(id, { complete: true, expectedStatus: expected }), 'Đã tiếp nhận hồ sơ')}
              />
              <Button label="Hồ sơ chưa đủ" variant="secondary" onPress={() => setIncomplete(true)} />
            </>
          )}
        </View>
      ) : null}

      {can('authorization-check') ? (
        <View style={{ gap: 8 }}>
          <Text style={[text.subhead, { color: colors.ink, fontFamily: fonts.semibold }]}>Kiểm tra văn bản ủy quyền của hộ (HKD-10)</Text>
          <Note>Cán bộ tự đối chiếu biên bản họp / văn bản ủy quyền; hệ thống không xác minh chữ ký.</Note>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Đủ chữ ký các thành viên" accessibilityRole="checkbox" selected={signed} onPress={() => setSigned(!signed)} />
            <Chip label="Có dấu công chứng / chứng thực" accessibilityRole="checkbox" selected={notarized} onPress={() => setNotarized(!notarized)} />
          </View>
          <Button
            label="Ghi kết quả kiểm tra"
            variant="secondary"
            disabled={busy}
            onPress={() =>
              run(
                () => caseworkApi.authorizationCheck(id, { allMembersSigned: signed, notarized, note: reason.trim() || null }),
                'Đã ghi kết quả kiểm tra ủy quyền',
              )
            }
          />
        </View>
      ) : null}

      {can('assign') || can('claim') ? (
        <View style={{ gap: 8 }}>
          {can('assign') ? (
            <>
              <Text style={[text.subhead, { color: colors.ink, fontFamily: fonts.semibold }]}>Phân công chuyên viên thẩm định</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Chip
                  label="Tự động (chuyên viên ít hồ sơ nhất)"
                  accessibilityRole="radio"
                  selected={assignee == null}
                  onPress={() => setAssignee(null)}
                />
                {(staff?.specialists ?? []).map((s) => (
                  <Chip
                    key={s.userId}
                    label={`${s.name} (${s.openFiles} hồ sơ đang thẩm định)`}
                    accessibilityRole="radio"
                    selected={assignee === s.userId}
                    onPress={() => setAssignee(s.userId)}
                  />
                ))}
              </View>
              <Button
                label="Phân công"
                variant="sign"
                disabled={busy}
                onPress={() => run(() => caseworkApi.assign(id, assignee, expected), 'Đã phân công thẩm định')}
              />
            </>
          ) : null}
          {can('claim') && staff ? (
            <Button
              label="Tôi nhận thẩm định hồ sơ này"
              variant="secondary"
              disabled={busy}
              onPress={() => run(() => caseworkApi.assign(id, staff.userId, expected), 'Đã nhận thẩm định')}
            />
          ) : null}
        </View>
      ) : null}

      {can('opinion') || can('decide') ? (
        <View style={{ gap: 10 }}>
          <Note>
            {can('opinion')
              ? 'Chuyên viên ghi ý kiến thẩm định; lãnh đạo phường quyết định sau. Gợi ý AI chỉ để tham khảo.'
              : 'Lãnh đạo phường quyết định trên cơ sở ý kiến thẩm định. Phê duyệt cần đã đối chiếu CCCD.'}
          </Note>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {VERDICTS.map((v) => (
              <Chip key={v.value} label={v.label} accessibilityRole="radio" selected={verdict === v.value} onPress={() => setVerdict(v.value)} />
            ))}
          </View>
          {verdict === 'MORE_INFO' ? <SupplementPicker value={items} onChange={setItems} /> : null}
          {can('decide') && verdict === 'APPROVE' && entryRoute === 'EXISTING_CERTIFICATE' ? (
            <TextField label="Mã số hộ kinh doanh đã đối chiếu trên bản chính" value={code} onChangeText={setCode} />
          ) : null}
          <TextField label={can('opinion') ? 'Ý kiến thẩm định (bắt buộc)' : 'Lý do quyết định'} value={reason} onChangeText={setReason} multiline />
          {can('opinion') ? (
            <Button
              label="Ghi ý kiến, chuyển lãnh đạo"
              variant="sign"
              disabled={busy || !reason.trim()}
              onPress={() =>
                run(
                  () =>
                    caseworkApi.opinion(id, {
                      opinion: verdict,
                      reason: reason.trim(),
                      items: verdict === 'MORE_INFO' ? cleanItems() : undefined,
                      expectedStatus: expected,
                    }),
                  'Đã ghi ý kiến thẩm định',
                )
              }
            />
          ) : null}
          {can('decide') ? (
            <Button
              label={verdict === 'APPROVE' ? 'Phê duyệt' : verdict === 'REJECT' ? 'Từ chối' : 'Yêu cầu bổ sung'}
              variant={verdict === 'REJECT' ? 'danger' : 'sign'}
              disabled={busy || needsReason}
              onPress={() =>
                run(
                  () =>
                    caseworkApi.decide(id, {
                      decision: verdict,
                      reason: reason.trim() || APPROVE_DEFAULT,
                      items: verdict === 'MORE_INFO' ? cleanItems() : undefined,
                      expectedStatus: expected,
                      confirmedHouseholdCode: entryRoute === 'EXISTING_CERTIFICATE' && code.trim() ? code.trim() : null,
                    }),
                  verdict === 'APPROVE' ? 'Đã phê duyệt hồ sơ' : 'Đã ghi quyết định',
                )
              }
            />
          ) : null}
        </View>
      ) : null}

      {can('return') ? (
        <View style={{ gap: 10 }}>
          {!can('decide') ? <TextField label="Lý do trả lại chuyên viên" value={reason} onChangeText={setReason} multiline /> : null}
          <Button
            label="Trả lại chuyên viên thẩm định thêm"
            variant="secondary"
            disabled={busy || !reason.trim()}
            onPress={() => run(() => caseworkApi.returnToSpecialist(id, reason.trim(), expected), 'Đã trả lại chuyên viên')}
          />
          {!can('decide') && flow.status === 'PENDING_APPROVAL' ? (
            <Note>Bạn đã ghi ý kiến thẩm định hồ sơ này nên không tự quyết định; lãnh đạo khác của phường sẽ phê duyệt.</Note>
          ) : null}
        </View>
      ) : null}

      {flow.status === 'AWAITING_TAX_CODE' ? (
        <Note>
          Đã phê duyệt. Hệ thống đăng ký thuế (mô phỏng) đang cấp mã số hộ kinh doanh; Giấy chứng nhận được phát hành khi có mã.
        </Note>
      ) : null}
    </View>
  );
}
