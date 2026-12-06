import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Chip } from '@/components/common/Chip';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { Banner } from '@/components/feedback/Banner';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { showToast } from '@/components/feedback/Toast';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage, taxApi, type TaxPeriodDto } from '@/core/api';
import { colors, fonts, radius, text } from '@/theme';
import { formatVnd } from '@/utils/format';
import { CardTitle, Disclaimer, FactRow, TaxCard, YearTabs } from '../components/TaxParts';
import { currentTaxYear, formatDay, formatPercent, PERIOD_STATUS_LABEL, PERIOD_STATUS_TONE } from '../tax-format';
import { useTaxDeclarations, useTaxFilingSheet } from '../useTax';

const keyOf = (p: Pick<TaxPeriodDto, 'periodType' | 'periodNo'>) => `${p.periodType}-${p.periodNo}`;

/** Which period to open first: the one asked for, else the next one due, else the first required. */
export function pickPeriod(periods: TaxPeriodDto[], wanted: string | undefined): TaxPeriodDto | undefined {
  const byKey = wanted ? periods.find((p) => keyOf(p) === wanted) : undefined;
  if (byKey) return byKey;
  const open = periods
    .filter((p) => p.required && p.status !== 'FILED' && p.status !== 'NOT_YET')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return open[0] ?? periods.find((p) => p.required) ?? periods[0];
}

/**
 * Hướng dẫn khai, nộp thuế: for one notice or quarter, the form to use, the figures StreetBiz
 * recorded, a reference tax for a quarter and the steps on eTax Mobile / the tax portal, with the
 * figures as a PDF draft. StreetBiz files nothing: the household files, then confirms it here.
 */
export function TaxFilingGuideScreen() {
  const params = useLocalSearchParams<{ period?: string }>();
  const [year, setYear] = useState(currentTaxYear());
  const [chosen, setChosen] = useState<string | undefined>(params.period);
  const declarations = useTaxDeclarations(year);
  const periods = useMemo(() => declarations.data?.periods ?? [], [declarations.data]);
  const selected = pickPeriod(periods, chosen);
  const sheet = useTaxFilingSheet(year, selected?.periodType, selected?.periodNo);
  const [downloading, setDownloading] = useState(false);
  const data = sheet.data;

  const download = async () => {
    if (!selected) return;
    setDownloading(true);
    try {
      await shareProtectedFile(
        taxApi.filingSheetExportPath(year, selected.periodType, selected.periodNo),
        `so-lieu-khai-thue-${year}-${selected.periodType.toLowerCase()}-${selected.periodNo}.pdf`,
        'application/pdf',
      );
    } catch (error) {
      showToast(errorMessage(error), 'error');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Screen gap={14} onRefresh={() => void Promise.all([declarations.refetch(), sheet.refetch()])} refreshing={declarations.isRefetching || sheet.isRefetching}>
      <Stack.Screen options={{ title: 'Hướng dẫn khai, nộp thuế' }} />
      <Banner tone="info">
        StreetBiz không khai, không nộp thuế thay bạn. Màn này gom sẵn số liệu và các bước để bạn tự khai trên eTax Mobile hoặc thuedientu.gdt.gov.vn, rồi quay lại bấm “Tôi đã nộp” ở Thông báo & kê khai.
      </Banner>
      <YearTabs
        year={year}
        onChange={(y) => {
          setYear(y);
          setChosen(undefined);
        }}
      />
      {declarations.isPending ? (
        <ListSkeleton rows={3} height={120} />
      ) : declarations.isError ? (
        <ErrorState error={declarations.error} onRetry={() => void declarations.refetch()} />
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginHorizontal: -16 }}>
            <View style={{ width: 8 }} />
            {periods.map((p) => (
              <Chip key={keyOf(p)} label={p.label} selected={selected != null && keyOf(selected) === keyOf(p)} accessibilityRole="radio" onPress={() => setChosen(keyOf(p))} />
            ))}
            <View style={{ width: 8 }} />
          </ScrollView>

          {sheet.isPending && selected ? (
            <ListSkeleton rows={2} height={160} />
          ) : sheet.isError ? (
            <ErrorState error={sheet.error} onRetry={() => void sheet.refetch()} />
          ) : data ? (
            <>
              <TaxCard>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[text.caption, { color: colors.muted }]}>Mẫu {data.formCode}</Text>
                    <Text accessibilityRole="header" style={[text.headline, { color: colors.ink }]}>{data.formName}</Text>
                    <Text style={[text.footnote, { color: colors.muted }]}>
                      {formatDay(data.start)} – {formatDay(data.end)} · hạn nộp <Text style={{ fontFamily: fonts.bold, color: colors.ink }}>{formatDay(data.dueDate)}</Text>
                    </Text>
                  </View>
                  <StatusPill label={PERIOD_STATUS_LABEL[data.status]} tone={PERIOD_STATUS_TONE[data.status]} />
                </View>
                <View>
                  <FactRow label="Doanh thu của kỳ (StreetBiz ghi nhận)" value={formatVnd(data.total)} strong />
                  <FactRow label="Trong đó: đơn hàng StreetBiz" value={formatVnd(data.online)} />
                  <FactRow label="Trong đó: bán trực tiếp đã ghi sổ" value={formatVnd(data.recorded)} />
                  <FactRow label="Luỹ kế từ đầu năm đến hết kỳ" value={formatVnd(data.cumulativeThroughEnd)} hint={`Ngưỡng không chịu thuế ${formatVnd(data.threshold)}/năm`} />
                  {data.vatEstimate !== null && data.pitEstimate !== null ? (
                    <>
                      <FactRow label="Thuế GTGT tham khảo" value={formatVnd(data.vatEstimate)} hint={`${formatPercent(data.vatRate)} doanh thu (${data.industryName})`} />
                      <FactRow label="Thuế TNCN tham khảo" value={formatVnd(data.pitEstimate)} hint={data.pitNote ?? undefined} />
                    </>
                  ) : (
                    <FactRow label="Thuế phải nộp kỳ này" value="Không (chỉ thông báo doanh thu)" />
                  )}
                </View>
                <Button label="Tải bản nháp số liệu (PDF)" variant="secondary" icon={{ sf: 'arrow.down.doc', md: 'download' }} loading={downloading} onPress={() => void download()} />
                <Pressable onPress={() => router.push('/vendor/finance/tax/filings' as Href)} accessibilityRole="button" style={{ minHeight: 40, justifyContent: 'center', alignSelf: 'center' }}>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 14.5, color: colors.primary }}>Đã nộp? Xác nhận ở Thông báo & kê khai</Text>
                </Pressable>
              </TaxCard>

              <TaxCard>
                <CardTitle icon={{ sf: 'list.number', md: 'format_list_numbered' }}>Các bước tự khai</CardTitle>
                {data.steps.map((step, i) => (
                  <View key={step} style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ width: 28, height: 28, borderRadius: radius.full, backgroundColor: colors.brandTint, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontFamily: fonts.heavy, fontSize: 14, color: colors.primary }}>{i + 1}</Text>
                    </View>
                    <Text style={[text.callout, { flex: 1, color: colors.ink, paddingTop: 3 }]}>{step}</Text>
                  </View>
                ))}
              </TaxCard>

              <TaxCard>
                <CardTitle icon={{ sf: 'building.columns.fill', md: 'account_balance' }}>Kênh khai, nộp chính thức</CardTitle>
                {data.channels.map((c) => (
                  <View key={c.name} style={{ gap: 2 }}>
                    {c.url ? (
                      <Pressable onPress={() => void Linking.openURL(c.url!)} accessibilityRole="link" hitSlop={6}>
                        <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.primary, textDecorationLine: 'underline' }}>{c.name}</Text>
                      </Pressable>
                    ) : (
                      <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.ink }}>{c.name}</Text>
                    )}
                    <Text style={[text.footnote, { color: colors.muted }]}>{c.description}</Text>
                  </View>
                ))}
              </TaxCard>

              <TaxCard>
                <CardTitle icon={{ sf: 'lightbulb', md: 'lightbulb' }}>Cần nhớ trong năm</CardTitle>
                {[
                  'Ghi sổ doanh thu hằng ngày; StreetBiz tự ghi đơn online, bạn ghi phần bán trực tiếp.',
                  'Thông báo tài khoản ngân hàng, ví dùng để bán hàng cho cơ quan thuế (mẫu 01/BK-STK).',
                  'Doanh thu vượt ngưỡng: khai theo quý từ quý vượt, dùng hoá đơn điện tử, quyết toán thuế TNCN năm.',
                ].map((line) => (
                  <Text key={line} style={[text.footnote, { color: colors.ink }]}>• {line}</Text>
                ))}
                <Text style={[text.caption, { color: colors.muted }]}>{data.formsNote}</Text>
              </TaxCard>
              <Disclaimer text={data.disclaimer} />
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}
