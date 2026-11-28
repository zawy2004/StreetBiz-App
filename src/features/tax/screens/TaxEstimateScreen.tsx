import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { Segments } from '@/components/common/Blocks';
import { Banner } from '@/components/feedback/Banner';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import type { TaxEstimateDto } from '@/core/api';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { colors, fonts, text } from '@/theme';
import { formatVnd } from '@/utils/format';
import { CardTitle, Disclaimer, FactRow, MoneyField, TaxCard, YearTabs } from '../components/TaxParts';
import { ESTIMATE_BASIS_OPTIONS, GROUP_LABEL, currentTaxYear, formatPercent, parseDigits } from '../tax-format';
import { useTaxEstimate, type TaxEstimateQuery } from '../useTax';

type Basis = (typeof ESTIMATE_BASIS_OPTIONS)[number]['value'];

/** "60" → 0.6; "" → undefined; anything outside 0–99 % is an error. */
export function parseCostRatio(textValue: string): { ratio: number | undefined; error?: string } {
  if (textValue.trim() === '') return { ratio: undefined };
  const ratio = Number(textValue.replace(',', '.')) / 100;
  return Number.isNaN(ratio) || ratio < 0 || ratio > 0.99 ? { ratio, error: 'Nhập tỷ lệ từ 0 đến 99.' } : { ratio };
}

function RevenueMethod({ estimate }: { estimate: TaxEstimateDto }) {
  return (
    <TaxCard style={{ gap: 4 }}>
      <CardTitle>Tính theo tỷ lệ trên doanh thu</CardTitle>
      <Text style={[text.footnote, { color: colors.muted }]}>Cách áp dụng cho hộ có doanh thu trên ngưỡng không chịu thuế.</Text>
      <FactRow label="Doanh thu tính thuế" value={formatVnd(estimate.revenue)} />
      <FactRow label={`Thuế GTGT (${formatPercent(estimate.vatRate)})`} hint="Tính trên toàn bộ doanh thu" value={formatVnd(estimate.vat)} />
      <FactRow
        label={`Thuế TNCN (${formatPercent(estimate.pitRate)})`}
        hint={estimate.pitDeductsThreshold ? `Tính trên phần doanh thu vượt ${formatVnd(estimate.revenueThreshold)}: ${formatVnd(estimate.pitBase)}` : `Tính trên doanh thu: ${formatVnd(estimate.pitBase)}`}
        value={formatVnd(estimate.pitOnRevenue)}
      />
      <FactRow label="Tổng thuế tham khảo" hint={`Khoảng ${formatPercent(estimate.effectiveRate, 2)} doanh thu`} value={formatVnd(estimate.totalOnRevenue)} strong />
    </TaxCard>
  );
}

function ProfitMethod({ estimate }: { estimate: TaxEstimateDto }) {
  if (estimate.costRatio === null || estimate.profit === null) return null;
  return (
    <TaxCard style={{ gap: 4 }}>
      <CardTitle>Tính theo lợi nhuận</CardTitle>
      <Text style={[text.footnote, { color: colors.muted }]}>Có sổ sách đầy đủ thì thuế TNCN tính trên lợi nhuận (doanh thu trừ chi phí) thay vì trên doanh thu.</Text>
      <FactRow label={`Chi phí giả định (${formatPercent(estimate.costRatio, 0)})`} value={formatVnd(estimate.revenue - estimate.profit)} />
      <FactRow label="Lợi nhuận" value={formatVnd(estimate.profit)} />
      <FactRow label={`Thuế TNCN (${formatPercent(estimate.pitProfitRate ?? 0, 0)})`} value={formatVnd(estimate.pitOnProfit ?? 0)} />
      <FactRow label="Thuế GTGT" value={formatVnd(estimate.vat)} />
      <FactRow label="Tổng thuế tham khảo" value={formatVnd(estimate.totalOnProfit ?? 0)} strong />
      {estimate.cheaper ? (
        <Text style={[text.callout, { color: colors.ink, marginTop: 6 }]}>
          Với giả định này, cách <Text style={{ fontFamily: fonts.bold }}>{estimate.cheaper === 'PROFIT' ? 'tính theo lợi nhuận' : 'tính theo doanh thu'}</Text> ít thuế hơn.
        </Text>
      ) : null}
    </TaxCard>
  );
}

function Result({ estimate, asked }: { estimate: TaxEstimateDto; asked: Basis }) {
  return (
    <>
      {asked === 'PROJECTED' && estimate.basis === 'ACTUAL' ? (
        <Banner tone="warning">Chưa đủ dữ liệu để dự báo cả năm (cần ít nhất 14 ngày bán), nên đang tính theo doanh thu thực tế đến nay.</Banner>
      ) : null}
      <TaxCard>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[text.footnote, { color: colors.muted }]}>
              {estimate.industryName} · {GROUP_LABEL[estimate.group]}
            </Text>
            <Text style={[text.callout, { color: colors.ink }]}>{estimate.groupDescription}</Text>
          </View>
          <StatusPill label={estimate.taxable ? 'Có thuế' : 'Chưa phải nộp thuế'} tone={estimate.taxable ? 'pending' : 'ok'} />
        </View>
        {!estimate.taxable ? (
          <Text style={[text.callout, { color: colors.ink }]}>Với doanh thu này, hộ chưa vượt ngưỡng {formatVnd(estimate.revenueThreshold)} nên chưa phải nộp thuế GTGT và TNCN.</Text>
        ) : null}
      </TaxCard>
      {estimate.taxable ? (
        <>
          <RevenueMethod estimate={estimate} />
          <ProfitMethod estimate={estimate} />
        </>
      ) : null}
      <Text style={[text.caption, { color: colors.muted }]}>Căn cứ: {estimate.legalBasis}</Text>
      <Disclaimer text={estimate.disclaimer} />
    </>
  );
}

/**
 * Ước tính thuế: what the household would owe at its revenue so far, at the forecast for the year,
 * or at a figure it tries. Always a reference: the tax office's own assessment is what counts.
 */
export function TaxEstimateScreen() {
  const [year, setYear] = useState(currentTaxYear());
  const [basis, setBasis] = useState<Basis>('ACTUAL');
  const [custom, setCustom] = useState('');
  const [costText, setCostText] = useState('');
  const cost = parseCostRatio(costText);
  const query = useMemo<TaxEstimateQuery>(() => {
    const ratio = cost.error ? undefined : cost.ratio;
    return basis === 'CUSTOM' ? { year, basis: 'ACTUAL', revenue: parseDigits(custom), costRatio: ratio } : { year, basis, costRatio: ratio };
  }, [basis, cost.error, cost.ratio, custom, year]);
  const debounced = useDebouncedValue(query, 400);
  const estimate = useTaxEstimate(debounced, basis !== 'CUSTOM' || (debounced.revenue !== undefined && debounced.revenue > 0));

  return (
    <Screen gap={14} onRefresh={() => void estimate.refetch()} refreshing={estimate.isRefetching}>
      <Stack.Screen options={{ title: 'Ước tính thuế' }} />
      <Text style={[text.footnote, { color: colors.muted }]}>Số tham khảo, không phải số thuế phải nộp.</Text>
      <YearTabs year={year} onChange={setYear} />
      <Segments<Basis> value={basis} onChange={setBasis} options={ESTIMATE_BASIS_OPTIONS.map((o) => ({ key: o.value, label: o.label }))} />
      <TaxCard style={{ gap: 14 }}>
        {basis === 'CUSTOM' ? <MoneyField label="Doanh thu cả năm muốn thử (đồng)" value={custom} onChange={setCustom} hint="Ví dụ: 1.200.000.000" /> : null}
        <TextField label="Chi phí ước tính (% doanh thu)" optional hint="Điền để so sánh với cách tính theo lợi nhuận. Ví dụ: 60" keyboardType="decimal-pad" value={costText} onChangeText={setCostText} error={cost.error} maxLength={5} />
      </TaxCard>
      {basis === 'CUSTOM' && parseDigits(custom) === 0 ? (
        <Text style={[text.callout, { color: colors.muted }]}>Nhập doanh thu cả năm muốn thử để xem số thuế tham khảo.</Text>
      ) : estimate.isPending ? (
        <ListSkeleton rows={2} height={160} />
      ) : estimate.isError || !estimate.data ? (
        <ErrorState error={estimate.error} onRetry={() => void estimate.refetch()} />
      ) : (
        <Result estimate={estimate.data} asked={basis} />
      )}
    </Screen>
  );
}
