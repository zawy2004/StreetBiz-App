import { Stack } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { SheetOption } from '@/components/common/SheetOption';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { showToast } from '@/components/feedback/Toast';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { Toggle } from '@/components/native/Toggle';
import { errorMessage, type TaxIndustryRateDto, type TaxProfileDto } from '@/core/api';
import { colors, fonts, text } from '@/theme';
import { CardTitle, TaxCard } from '../components/TaxParts';
import { formatMoment, formatPercent, validTaxCode } from '../tax-format';
import { useTaxOverview, useTaxProfile, useUpdateTaxProfile } from '../useTax';

function Setting({ label, description, value, onChange }: { label: string; description: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.ink }}>{label}</Text>
        <Text style={[text.footnote, { color: colors.muted }]}>{description}</Text>
      </View>
      <Toggle value={value} onChange={onChange} />
    </View>
  );
}

function ProfileForm({ profile, rates }: { profile: TaxProfileDto; rates: TaxIndustryRateDto[] }) {
  const save = useUpdateTaxProfile();
  const [taxCode, setTaxCode] = useState(profile.taxCode ?? '');
  const [industry, setIndustry] = useState(profile.industryCode);
  const [eInvoice, setEInvoice] = useState(profile.eInvoiceRegistered);
  const [share, setShare] = useState(profile.shareRevenueWithWard);
  const codeError = validTaxCode(taxCode) ? undefined : 'Mã số thuế gồm 10 số, 13 số (10 số-3 số) hoặc 12 số (số định danh cá nhân).';
  const dirty = taxCode.trim() !== (profile.taxCode ?? '') || industry !== profile.industryCode || eInvoice !== profile.eInvoiceRegistered || share !== profile.shareRevenueWithWard;
  const submit = () =>
    save.mutate(
      { taxCode: taxCode.trim() === '' ? null : taxCode.trim(), industryCode: industry, eInvoiceRegistered: eInvoice, shareRevenueWithWard: share },
      { onSuccess: () => showToast('Đã lưu thông tin thuế', 'success'), onError: (error) => showToast(errorMessage(error), 'error') },
    );

  return (
    <Screen gap={16} footer={<Button label="Lưu" size={56} loading={save.isPending} disabled={!dirty || !!codeError} onPress={submit} />}>
      <Stack.Screen options={{ title: 'Mã số thuế & quyền riêng tư' }} />
      <TaxCard style={{ gap: 14 }}>
        <CardTitle icon={{ sf: 'person.text.rectangle', md: 'badge' }}>Thông tin thuế của hộ</CardTitle>
        <TextField label="Mã số thuế" hint="Hộ kinh doanh dùng mã số thuế riêng hoặc số định danh cá nhân của chủ hộ." keyboardType="numbers-and-punctuation" value={taxCode} onChangeText={setTaxCode} error={codeError} maxLength={16} />
        <View style={{ gap: 6 }}>
          <Text style={[text.subhead, { color: colors.ink }]}>Ngành nghề chính</Text>
          <View accessibilityRole="radiogroup">
            {rates.map((rate, i) => (
              <SheetOption
                key={rate.code}
                title={rate.name}
                subtitle={`GTGT ${formatPercent(rate.vatRate)} · TNCN ${formatPercent(rate.pitRate)}${rate.note ? ` · ${rate.note}` : ''}`}
                selected={rate.code === industry}
                last={i === rates.length - 1}
                onPress={() => setIndustry(rate.code)}
              />
            ))}
          </View>
        </View>
        <Setting label="Đã đăng ký hoá đơn điện tử" description="Chỉ để StreetBiz nhắc đúng việc. Bạn đăng ký với cơ quan thuế, không phải ở đây." value={eInvoice} onChange={setEInvoice} />
      </TaxCard>
      <TaxCard style={{ gap: 12 }}>
        <CardTitle icon={{ sf: 'lock.fill', md: 'lock' }}>Quyền riêng tư với phường</CardTitle>
        <Setting
          label="Cho phép phường xem doanh thu và nhóm thuế của hộ"
          description="Mặc định là tắt. Khi bật, cán bộ phường thấy doanh thu năm và nhóm thuế của hộ để hỗ trợ bạn. Khi tắt, phường chỉ biết bạn đã thông báo doanh thu hay chưa. Phường không thu thuế."
          value={share}
          onChange={setShare}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon sf="lock" md="lock" size={14} color={colors.muted} />
          <Text style={[text.footnote, { flex: 1, color: colors.muted }]}>
            Mã số thuế luôn được che khi phường xem.{profile.consentUpdatedAt ? ` Thay đổi gần nhất: ${formatMoment(profile.consentUpdatedAt)}.` : ''}
          </Text>
        </View>
      </TaxCard>
    </Screen>
  );
}

/** The household's tax code, industry and e-invoice status, and whether its ward may see its revenue. */
export function TaxSettingsScreen() {
  const profile = useTaxProfile();
  const overview = useTaxOverview();
  if (profile.isPending || overview.isPending) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Mã số thuế & quyền riêng tư' }} />
        <ListSkeleton rows={2} height={200} />
      </Screen>
    );
  }
  if (profile.isError || overview.isError || !profile.data || !overview.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Mã số thuế & quyền riêng tư' }} />
        <ErrorState
          error={profile.error ?? overview.error}
          onRetry={() => {
            void profile.refetch();
            void overview.refetch();
          }}
        />
      </Screen>
    );
  }
  const p = profile.data;
  return <ProfileForm key={[p.taxCode, p.industryCode, p.eInvoiceRegistered, p.shareRevenueWithWard].join('|')} profile={p} rates={overview.data.policy.rates} />;
}
