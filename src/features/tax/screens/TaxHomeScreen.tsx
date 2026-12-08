import { router, Stack, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { Skeleton } from '@/components/feedback/Skeleton';
import { ErrorState } from '@/components/feedback/States';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import type { TaxObligationDto, TaxOverviewDto } from '@/core/api';
import { colors, fonts, radius, sign, tabular, text } from '@/theme';
import { formatVnd } from '@/utils/format';
import { CardTitle, Disclaimer, LevelChip, LinkCard, MonthBars, TaxCard, ThresholdGauge, YearTabs } from '../components/TaxParts';
import { GROUP_LABEL, PERIOD_STATUS_LABEL, PERIOD_STATUS_TONE, currentTaxYear, formatCompactVnd, formatDay } from '../tax-format';
import { useTaxOverview } from '../useTax';

const go = (href: string) => router.push(href as Href);

function Standing({ overview }: { overview: TaxOverviewDto }) {
  const { revenue, policy, level, projection } = overview;
  const over = level === 'OVER';
  return (
    <TaxCard>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[text.footnote, { color: colors.muted }]}>Doanh thu năm {overview.taxYear} đến nay</Text>
          <Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1} style={[sign.figure, tabular, { color: colors.ink }]}>
            {formatVnd(revenue.total)}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 6 }}>
          <StatusPill label={GROUP_LABEL[overview.group]} tone="neutral" />
          <LevelChip level={level} />
        </View>
      </View>
      <Text style={[text.footnote, { color: colors.muted }]}>{overview.groupDescription}</Text>
      <ThresholdGauge revenue={revenue.total} threshold={policy.revenueThreshold} level={level} projected={projection.enough ? projection.projectedRevenue : undefined} />
      <Text style={[text.callout, { color: colors.ink }]}>
        {over
          ? `Đã vượt ngưỡng ${formatVnd(policy.revenueThreshold)} khoảng ${formatVnd(revenue.total - policy.revenueThreshold)}.`
          : `Còn ${formatVnd(overview.remainingToThreshold)} nữa là chạm ngưỡng ${formatVnd(policy.revenueThreshold)}/năm.`}
      </Text>
      <View style={{ flexDirection: 'row', gap: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.separator }}>
        <View style={{ flex: 1 }}>
          <Text style={[text.caption, { color: colors.muted }]}>Từ đơn hàng StreetBiz</Text>
          <Text style={[text.callout, tabular, { color: colors.ink, fontFamily: fonts.bold }]}>{formatVnd(revenue.online)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[text.caption, { color: colors.muted }]}>Bán trực tiếp do hộ ghi</Text>
          <Text style={[text.callout, tabular, { color: colors.ink, fontFamily: fonts.bold }]}>{formatVnd(revenue.recorded)}</Text>
        </View>
      </View>
    </TaxCard>
  );
}

function Forecast({ overview }: { overview: TaxOverviewDto }) {
  const { projection } = overview;
  if (overview.yearEnded) return null;
  return (
    <TaxCard>
      <CardTitle icon={{ sf: 'chart.line.uptrend.xyaxis', md: 'trending_up' }}>Dự báo cả năm</CardTitle>
      {projection.enough ? (
        <>
          <Text style={[text.callout, { color: colors.ink }]}>
            Với mức bán trung bình {formatVnd(Math.round(projection.dailyRate))}/ngày, cả năm khoảng {formatVnd(Math.round(projection.projectedRevenue))} ({GROUP_LABEL[projection.projectedGroup]}).
          </Text>
          {projection.willCross && projection.crossingDate ? (
            <Text style={[text.callout, { color: colors.onDanger, fontFamily: fonts.bold }]}>Dự kiến vượt ngưỡng vào {formatDay(projection.crossingDate)}.</Text>
          ) : null}
          <Text style={[text.caption, { color: colors.muted }]}>Tính từ {projection.daysOfData} ngày có bán hàng. Chỉ là dự đoán theo mức bán hiện tại.</Text>
        </>
      ) : (
        <Text style={[text.callout, { color: colors.muted }]}>
          Chưa đủ dữ liệu để dự báo: cần ít nhất 14 ngày kể từ ngày bán đầu tiên (hiện có {projection.daysOfData} ngày).
        </Text>
      )}
    </TaxCard>
  );
}

function NextDeadline({ overview }: { overview: TaxOverviewDto }) {
  const deadline = overview.nextDeadline;
  if (!deadline) return null;
  const late = deadline.daysLeft < 0;
  return (
    <TaxCard>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[text.footnote, { color: colors.muted }]}>Kỳ tiếp theo</Text>
          <Text style={{ fontFamily: fonts.heavy, fontSize: 17, color: colors.ink }}>{deadline.label}</Text>
          <Text style={[text.callout, tabular, { color: colors.ink }]}>
            Hạn {formatDay(deadline.dueDate)} · {late ? `quá hạn ${-deadline.daysLeft} ngày` : `còn ${deadline.daysLeft} ngày`}
          </Text>
        </View>
        <StatusPill label={PERIOD_STATUS_LABEL[deadline.status]} tone={PERIOD_STATUS_TONE[deadline.status]} />
      </View>
      <Text style={[text.footnote, { color: colors.muted }]}>Bạn tự nộp trên cổng của cơ quan thuế; sau đó xác nhận ở đây để StreetBiz ngừng nhắc.</Text>
      <Button label="Xem kỳ khai và xác nhận đã nộp" variant="secondary" onPress={() => go('/vendor/finance/tax/filings')} />
    </TaxCard>
  );
}

export function ObligationList({ items }: { items: TaxObligationDto[] }) {
  return (
    <View>
      {items.map((item, i) => (
        <View key={item.code} style={{ flexDirection: 'row', gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.separator }}>
          <Icon
            sf={item.done ? 'checkmark.circle.fill' : item.kind === 'TODO' ? 'circle' : 'info.circle'}
            md={item.done ? 'check_circle' : item.kind === 'TODO' ? 'radio_button_unchecked' : 'info'}
            size={21}
            color={item.done ? colors.leaf : colors.muted}
            style={{ marginTop: 1 }}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text accessibilityLabel={`${item.title}${item.done ? ' (đã xong)' : ''}`} style={{ fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.ink }}>
              {item.title}
            </Text>
            <Text style={[text.footnote, { color: colors.muted }]}>{item.detail}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function OnceOver({ items }: { items: TaxObligationDto[] }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <TaxCard>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
        <Text style={{ flex: 1, fontFamily: fonts.bold, fontSize: 15.5, color: colors.ink }}>Nếu doanh thu vượt ngưỡng, bạn còn phải làm gì?</Text>
        <Icon sf={open ? 'chevron.up' : 'chevron.down'} md={open ? 'expand_less' : 'expand_more'} size={14} color={colors.muted} />
      </Pressable>
      {open ? <ObligationList items={items} /> : null}
    </TaxCard>
  );
}

function Exports({ year }: { year: number }) {
  const [busy, setBusy] = useState<'xlsx' | 'pdf' | null>(null);
  const download = async (kind: 'xlsx' | 'pdf') => {
    setBusy(kind);
    if (kind === 'xlsx') {
      await shareProtectedFile(`/vendor/tax/revenue-book/export?year=${year}`, `so-doanh-thu-${year}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } else {
      await shareProtectedFile(`/vendor/tax/summary/export?year=${year}`, `tong-hop-doanh-thu-${year}.pdf`, 'application/pdf');
    }
    setBusy(null);
  };
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Button label="Sổ doanh thu (Excel)" variant="secondary" icon={{ sf: 'tablecells', md: 'table_view' }} loading={busy === 'xlsx'} disabled={busy !== null} onPress={() => void download('xlsx')} style={{ flex: 1, paddingHorizontal: 10 }} />
      <Button label="Tổng hợp (PDF)" variant="secondary" icon={{ sf: 'doc.richtext', md: 'picture_as_pdf' }} loading={busy === 'pdf'} disabled={busy !== null} onPress={() => void download('pdf')} style={{ flex: 1, paddingHorizontal: 10 }} />
    </View>
  );
}

/**
 * Thuế & doanh thu: revenue against the no-tax threshold, the forecast, what to do and the next
 * date. StreetBiz keeps the numbers; the household files with the tax office itself.
 */
export function TaxHomeScreen() {
  const [year, setYear] = useState(currentTaxYear());
  const overview = useTaxOverview(year);
  const data = overview.data;
  return (
    <Screen gap={16} onRefresh={() => void overview.refetch()} refreshing={overview.isRefetching}>
      <Stack.Screen options={{ title: 'Thuế & doanh thu' }} />
      <Text style={[text.footnote, { color: colors.muted }]}>Số liệu tham khảo. StreetBiz không khai và không nộp thuế thay hộ.</Text>
      <YearTabs year={year} onChange={setYear} />
      {overview.isPending ? (
        <View style={{ gap: 12 }} accessibilityLabel="Đang tải">
          <Skeleton height={230} radius={radius.card} />
          <Skeleton height={120} radius={radius.card} />
        </View>
      ) : overview.isError || !data ? (
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      ) : (
        <>
          <Standing overview={data} />
          <Forecast overview={data} />
          <NextDeadline overview={data} />
          <TaxCard>
            <CardTitle icon={{ sf: 'checklist', md: 'checklist' }}>Việc cần làm</CardTitle>
            <ObligationList items={data.obligations} />
          </TaxCard>
          <OnceOver items={data.obligationsOnceOver} />
          <TaxCard>
            <CardTitle icon={{ sf: 'chart.bar.fill', md: 'bar_chart' }}>Doanh thu theo tháng</CardTitle>
            <MonthBars months={data.months} />
          </TaxCard>
          <LinkCard icon={{ sf: 'book.closed.fill', md: 'menu_book' }} label="Sổ doanh thu" hint="Xem từng ngày, ghi bán trực tiếp" onPress={() => go('/vendor/finance/tax/ledger')} />
          <LinkCard icon={{ sf: 'list.bullet.clipboard.fill', md: 'checklist' }} label="Hướng dẫn khai, nộp thuế" hint="Số liệu từng kỳ, các bước trên eTax Mobile" onPress={() => go('/vendor/finance/tax/guide')} />
          <LinkCard icon={{ sf: 'doc.text.fill', md: 'assignment' }} label="Thông báo & kê khai" hint="Các kỳ phải làm, xác nhận đã nộp" onPress={() => go('/vendor/finance/tax/filings')} />
          <LinkCard icon={{ sf: 'function', md: 'calculate' }} label="Ước tính thuế" hint="Số tham khảo theo doanh thu" onPress={() => go('/vendor/finance/tax/estimate')} />
          <LinkCard icon={{ sf: 'gearshape.fill', md: 'settings' }} label="Mã số thuế & quyền riêng tư" hint="Phường chỉ thấy doanh thu khi bạn đồng ý" onPress={() => go('/vendor/finance/tax/settings')} />
          <Exports year={data.taxYear} />
          <Disclaimer text={data.disclaimer} />
          <Text style={[text.caption, { color: colors.muted }]}>
            Căn cứ áp dụng: {data.policy.legalBasis} · phiên bản {data.policy.versionNo}
            {data.policy.inherited ? ` (quy định năm ${data.policy.taxYear}, chưa có quy định riêng cho năm ${data.taxYear})` : ''}. Ngưỡng không chịu thuế {formatCompactVnd(data.policy.revenueThreshold)}/năm.
          </Text>
        </>
      )}
    </Screen>
  );
}
