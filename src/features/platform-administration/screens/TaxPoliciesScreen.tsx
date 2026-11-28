import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { Banner } from '@/components/feedback/Banner';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { StateView } from '@/components/feedback/StateView';
import { showToast } from '@/components/feedback/Toast';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { Toggle } from '@/components/native/Toggle';
import { StatusPill } from '@/components/status/StatusPill';
import type { TaxPolicyDto } from '@/core/api/tax-api';
import { CardTitle, FactRow, MoneyField, TaxCard } from '@/features/tax/components/TaxParts';
import { formatCompactVnd, formatMoment, formatPercent } from '@/features/tax/tax-format';
import { colors, fonts, radius, tabular, text } from '@/theme';
import { platformApi, PlatformApiError } from '../platform-api';
import { formFrom, problems, toRequest, type RateForm, type TaxPolicyForm } from '../tax-policy-form';

export const TAX_POLICIES_KEY = ['platform', 'tax-policies'] as const;

function PolicyCard({ policy, inForce }: { policy: TaxPolicyDto; inForce: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <TaxCard style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: fonts.heavy, fontSize: 16, color: colors.ink }}>
            Năm {policy.taxYear} · phiên bản {policy.versionNo}
          </Text>
          <Text style={[text.footnote, { color: colors.muted }]}>Ban hành {formatMoment(policy.createdAt)}</Text>
        </View>
        <StatusPill label={inForce ? 'Đang áp dụng' : 'Đã thay thế'} tone={inForce ? 'ok' : 'neutral'} />
      </View>
      <Text style={[text.callout, { color: colors.ink }]}>{policy.legalBasis}</Text>
      <FactRow label="Ngưỡng không chịu thuế" value={formatCompactVnd(policy.revenueThreshold)} />
      <FactRow label="Hoá đơn điện tử từ" value={formatCompactVnd(policy.eInvoiceThreshold)} />
      <FactRow label="Trần nhóm 2 / nhóm 3" value={`${formatCompactVnd(policy.group2Ceiling)} / ${formatCompactVnd(policy.group3Ceiling)}`} />
      <FactRow label="TNCN trừ ngưỡng" value={policy.pitDeductsThreshold ? 'Có' : 'Không'} />
      <FactRow label="Hạn thông báo năm" value={`${String(policy.annualNoticeDay).padStart(2, '0')}/${String(policy.annualNoticeMonth).padStart(2, '0')} năm sau`} />
      <FactRow label="Cảnh báo từ" value={`${formatPercent(policy.warnRatio, 0)} ngưỡng`} />
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 14.5, color: colors.primary }}>Tỷ lệ theo ngành ({policy.rates.length})</Text>
        <Icon sf={open ? 'chevron.up' : 'chevron.down'} md={open ? 'expand_less' : 'expand_more'} size={12} color={colors.primary} />
      </Pressable>
      {open
        ? policy.rates.map((rate) => (
            <View key={rate.code} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 4 }}>
              <Text style={[text.footnote, { flex: 1, color: colors.ink }]}>{rate.name}</Text>
              <Text style={[text.footnote, tabular, { color: colors.muted }]}>
                GTGT {formatPercent(rate.vatRate)} · TNCN {formatPercent(rate.pitRate)}
              </Text>
            </View>
          ))
        : null}
      {policy.note ? <Text style={[text.footnote, { color: colors.muted }]}>{policy.note}</Text> : null}
    </TaxCard>
  );
}

function RateRow({ rate, fixed, onChange, onRemove }: { rate: RateForm; fixed: boolean; onChange: (r: RateForm) => void; onRemove: () => void }) {
  return (
    <View style={{ gap: 10, padding: 12, borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.sunken }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <TextField label="Mã" value={rate.code} onChangeText={(code) => onChange({ ...rate, code: code.toUpperCase().replace(/[^A-Z0-9_]/g, '') })} editable={!fixed} autoCapitalize="characters" maxLength={30} />
        </View>
        {fixed ? null : (
          <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Xoá ngành ${rate.name || rate.code}`} style={{ width: 48, height: 52, alignItems: 'center', justifyContent: 'center' }}>
            <Icon sf="trash" md="delete" size={18} color={colors.muted} />
          </Pressable>
        )}
      </View>
      <TextField label="Tên ngành" value={rate.name} onChangeText={(name) => onChange({ ...rate, name })} maxLength={200} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <TextField label="GTGT (%)" keyboardType="decimal-pad" value={rate.vat} onChangeText={(vat) => onChange({ ...rate, vat })} maxLength={6} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="TNCN (%)" keyboardType="decimal-pad" value={rate.pit} onChangeText={(pit) => onChange({ ...rate, pit })} maxLength={6} />
        </View>
      </View>
    </View>
  );
}

function Pair({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 8 }}>{children}</View>;
}
function Half({ children }: { children: React.ReactNode }) {
  return <View style={{ flex: 1 }}>{children}</View>;
}

function PolicyForm({ base, onDone }: { base: TaxPolicyDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<TaxPolicyForm>(() => formFrom(base));
  const set = <K extends keyof TaxPolicyForm>(key: K, value: TaxPolicyForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const issues = useMemo(() => problems(form), [form]);
  const publish = useMutation({
    mutationFn: () => platformApi.createTaxPolicy(toRequest(form)),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: TAX_POLICIES_KEY });
      showToast(`Đã ban hành năm ${created.policy.taxYear} · phiên bản ${created.policy.versionNo}`, 'success');
      onDone();
    },
    onError: (error) => showToast(error instanceof PlatformApiError ? error.message : 'Không thể ban hành.', 'error'),
  });
  return (
    <TaxCard style={{ gap: 14, borderWidth: 2, borderColor: colors.cta }}>
      <CardTitle icon={{ sf: 'doc.badge.plus', md: 'note_add' }}>Ban hành phiên bản mới</CardTitle>
      <Text style={[text.footnote, { color: colors.muted }]}>
        Phiên bản đã ban hành không sửa được. Ban hành phiên bản mới của cùng năm để thay thế: phiên bản có số lớn nhất sẽ được áp dụng, các phiên bản cũ vẫn lưu để đối chiếu. Mọi số bên dưới phải đối chiếu với văn bản pháp luật hiện hành trước khi ban hành.
      </Text>
      <TextField label="Năm áp dụng" keyboardType="number-pad" value={form.taxYear} onChangeText={(v) => set('taxYear', v)} maxLength={4} />
      <TextField label="Căn cứ pháp lý" value={form.legalBasis} onChangeText={(v) => set('legalBasis', v)} maxLength={500} multiline />
      <MoneyField label="Ngưỡng doanh thu không chịu thuế (đồng/năm)" value={form.revenueThreshold} onChange={(v) => set('revenueThreshold', v)} />
      <MoneyField label="Hoá đơn điện tử bắt buộc từ (đồng/năm)" value={form.eInvoiceThreshold} onChange={(v) => set('eInvoiceThreshold', v)} />
      <MoneyField label="Trần nhóm 2 (đồng/năm)" value={form.group2Ceiling} onChange={(v) => set('group2Ceiling', v)} />
      <MoneyField label="Trần nhóm 3 (đồng/năm)" value={form.group3Ceiling} onChange={(v) => set('group3Ceiling', v)} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.ink }}>Thuế TNCN theo doanh thu chỉ tính trên phần vượt ngưỡng</Text>
          <Text style={[text.footnote, { color: colors.muted }]}>Bật nếu quy định cho trừ ngưỡng doanh thu trước khi nhân tỷ lệ TNCN.</Text>
        </View>
        <Toggle value={form.pitDeductsThreshold} onChange={(v) => set('pitDeductsThreshold', v)} />
      </View>
      <Pair>
        <Half>
          <TextField label="TNCN lợi nhuận, nhóm 2 (%)" keyboardType="decimal-pad" value={form.pitG2} onChangeText={(v) => set('pitG2', v)} maxLength={6} />
        </Half>
        <Half>
          <TextField label="Nhóm 3 (%)" keyboardType="decimal-pad" value={form.pitG3} onChangeText={(v) => set('pitG3', v)} maxLength={6} />
        </Half>
      </Pair>
      <Pair>
        <Half>
          <TextField label="Nhóm 4 (%)" keyboardType="decimal-pad" value={form.pitG4} onChangeText={(v) => set('pitG4', v)} maxLength={6} />
        </Half>
        <Half>
          <TextField label="Cảnh báo gần ngưỡng (%)" keyboardType="decimal-pad" value={form.warnPercent} onChangeText={(v) => set('warnPercent', v)} maxLength={6} />
        </Half>
      </Pair>
      <Pair>
        <Half>
          <TextField label="Hạn thông báo: ngày" keyboardType="number-pad" value={form.noticeDay} onChangeText={(v) => set('noticeDay', v)} maxLength={2} />
        </Half>
        <Half>
          <TextField label="tháng (năm sau)" keyboardType="number-pad" value={form.noticeMonth} onChangeText={(v) => set('noticeMonth', v)} maxLength={2} />
        </Half>
      </Pair>
      <TextField label="Ghi chú" optional value={form.note} onChangeText={(v) => set('note', v)} maxLength={1000} multiline />
      <Text style={{ fontFamily: fonts.heavy, fontSize: 16, color: colors.ink }}>Tỷ lệ theo ngành nghề</Text>
      {form.rates.map((rate, index) => (
        <RateRow
          key={index}
          rate={rate}
          fixed={rate.code === 'FOOD_SERVICE' || rate.code === 'OTHER'}
          onChange={(next) => set('rates', form.rates.map((item, i) => (i === index ? next : item)))}
          onRemove={() => set('rates', form.rates.filter((_, i) => i !== index))}
        />
      ))}
      <Button label="Thêm ngành" variant="secondary" icon={{ sf: 'plus', md: 'add' }} onPress={() => set('rates', [...form.rates, { code: '', name: '', vat: '', pit: '', note: '' }])} />
      {issues.length > 0 ? <Banner tone="warning" title="Chưa ban hành được">{issues.join('\n')}</Banner> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Đóng" variant="secondary" onPress={onDone} style={{ flex: 1 }} />
        <Button label="Ban hành" loading={publish.isPending} disabled={issues.length > 0} onPress={() => publish.mutate()} style={{ flex: 1.6 }} />
      </View>
    </TaxCard>
  );
}

/** Chính sách thuế: platform administrators publish the parameters the household tax module runs on. */
export function TaxPoliciesScreen() {
  const policies = useQuery({ queryKey: TAX_POLICIES_KEY, queryFn: platformApi.taxPolicies });
  const [editing, setEditing] = useState(false);
  const rows = policies.data ?? [];
  const base = rows.find((row) => row.inForce)?.policy ?? rows[0]?.policy;
  return (
    <Screen gap={14} onRefresh={() => void policies.refetch()} refreshing={policies.isRefetching}>
      <Stack.Screen options={{ title: 'Chính sách thuế' }} />
      <Text style={[text.footnote, { color: colors.muted }]}>Ngưỡng, tỷ lệ và hạn thông báo mà phần thuế đang dùng. Chỉ để tham khảo cho hộ kinh doanh.</Text>
      {policies.isPending ? (
        <ListSkeleton rows={2} height={220} />
      ) : policies.isError ? (
        <ErrorState error={policies.error} onRetry={() => void policies.refetch()} />
      ) : rows.length === 0 || !base ? (
        <StateView icon={{ sf: 'doc.text', md: 'description' }} tone="neutral" title="Chưa có chính sách thuế nào" body="Chưa có chính sách nào để làm mẫu. Liên hệ đội kỹ thuật để nạp chính sách thuế đầu tiên." />
      ) : (
        <>
          {editing ? <PolicyForm base={base} onDone={() => setEditing(false)} /> : <Button label="Ban hành phiên bản mới" icon={{ sf: 'plus', md: 'add' }} onPress={() => setEditing(true)} />}
          <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 18, color: colors.ink }}>
            Các phiên bản đã ban hành
          </Text>
          <Text style={[text.footnote, { color: colors.muted }]}>Mới nhất ở trên. Phiên bản có số lớn nhất của mỗi năm là phiên bản đang áp dụng.</Text>
          {rows.map((row) => (
            <PolicyCard key={row.policy.policyId} policy={row.policy} inForce={row.inForce} />
          ))}
        </>
      )}
    </Screen>
  );
}
