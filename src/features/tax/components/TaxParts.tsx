import type { ReactNode } from 'react';
import { Pressable, Text, View, type ViewStyle } from 'react-native';

import { Segments } from '@/components/common/Blocks';
import { Icon } from '@/components/common/Icon';
import { TextField } from '@/components/forms/TextField';
import { StatusPill } from '@/components/status/StatusPill';
import type { TaxMonthRevenueDto, ThresholdLevel } from '@/core/api';
import { colors, fonts, radius, shadow, tabular, text } from '@/theme';
import { formatVnd } from '@/utils/format';
import { LEVEL_LABEL, LEVEL_TONE, formatCompactVnd, groupDigits, parseDigits, taxYears } from '../tax-format';

/** The white card every tax block sits on. */
export function TaxCard({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ padding: 16, gap: 10, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }, style]}>{children}</View>;
}

export function CardTitle({ icon, children }: { icon?: { sf: string; md: string }; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {icon ? <Icon sf={icon.sf} md={icon.md} size={19} color={colors.primary} /> : null}
      <Text accessibilityRole="header" style={{ flex: 1, fontFamily: fonts.heavy, fontSize: 17, lineHeight: 23, color: colors.ink }}>
        {children}
      </Text>
    </View>
  );
}

/** The standing reminder that StreetBiz computes references, never filings. */
export function Disclaimer({ text: body }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, padding: 12, borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.sunken }}>
      <Icon sf="info.circle" md="info" size={16} color={colors.muted} style={{ marginTop: 2 }} />
      <Text style={[text.footnote, { flex: 1, color: colors.muted }]}>{body}</Text>
    </View>
  );
}

export function LevelChip({ level }: { level: ThresholdLevel }) {
  return <StatusPill label={LEVEL_LABEL[level]} tone={LEVEL_TONE[level]} />;
}

/** Year picker; draws nothing while only one tax year exists. */
export function YearTabs({ year, onChange, now }: { year: number; onChange: (year: number) => void; now?: Date }) {
  const years = taxYears(now);
  if (years.length < 2) return null;
  return <Segments<string> value={String(year)} onChange={(v) => onChange(Number(v))} options={years.map((value) => ({ key: String(value), label: `Năm ${value}` }))} />;
}

const LEVEL_COLOR: Record<ThresholdLevel, string> = { SAFE: colors.leaf, NEAR: colors.mango, OVER: colors.danger };

/**
 * Revenue against the no-tax threshold. The scale stretches to fit the forecast, so a household
 * heading past the threshold sees where it will land; the threshold is a ruled mark with its label.
 */
export function ThresholdGauge({ revenue, threshold, level, projected }: { revenue: number; threshold: number; level: ThresholdLevel; projected?: number }) {
  const top = Math.max(threshold, revenue, projected ?? 0) * 1.08 || 1;
  const pct = (amount: number) => `${Math.min(100, (amount / top) * 100)}%` as const;
  const label = `Doanh thu ${formatVnd(revenue)}, ngưỡng ${formatVnd(threshold)}${projected ? `, dự báo cả năm ${formatVnd(projected)}` : ''}`;
  return (
    <View style={{ gap: 4 }}>
      <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ height: 16, borderRadius: 8, backgroundColor: colors.sunken, overflow: 'hidden' }}>
        {projected && projected > revenue ? <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: pct(projected), backgroundColor: LEVEL_COLOR[level], opacity: 0.3 }} /> : null}
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: pct(revenue), borderRadius: 8, backgroundColor: LEVEL_COLOR[level] }} />
        <View style={{ position: 'absolute', top: 0, bottom: 0, left: pct(threshold), width: 2, backgroundColor: colors.ink }} />
      </View>
      <View style={{ height: 18 }}>
        <Text style={[text.caption, { color: colors.muted }]}>0</Text>
        <Text numberOfLines={1} style={[text.caption, tabular, { position: 'absolute', right: 0, color: colors.ink }]}>Ngưỡng {formatCompactVnd(threshold)}</Text>
      </View>
    </View>
  );
}

/** Twelve stacked bars: StreetBiz orders under, sales the household recorded on top. */
export function MonthBars({ months }: { months: TaxMonthRevenueDto[] }) {
  const max = Math.max(1, ...months.map((m) => m.total));
  const summary = months.filter((m) => m.total > 0).map((m) => `tháng ${m.month}: ${formatVnd(m.total)}`).join('; ');
  return (
    <View style={{ gap: 6 }}>
      <View accessible accessibilityRole="image" accessibilityLabel={`Doanh thu theo tháng. ${summary || 'Chưa có doanh thu.'}`} style={{ height: 120, flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
        {months.map((m) => (
          <View key={m.month} style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}>
            <View style={{ height: `${(m.recorded / max) * 100}%`, backgroundColor: colors.mango, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
            <View style={{ height: `${(m.online / max) * 100}%`, backgroundColor: colors.primary }} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {months.map((m) => (
          <Text key={m.month} style={[text.caption, tabular, { flex: 1, textAlign: 'center', color: colors.muted }]}>
            {m.month}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4 }}>
        <Legend color={colors.primary} label="Đơn hàng StreetBiz" />
        <Legend color={colors.mango} label="Bán trực tiếp do hộ ghi" />
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: color }} />
      <Text style={[text.footnote, { color: colors.muted }]}>{label}</Text>
    </View>
  );
}

/** A VND amount typed as digits and shown grouped: 1.500.000. `value` is the raw digits. */
export function MoneyField({ label, value, onChange, error, hint, optional }: { label: string; value: string; onChange: (digits: string) => void; error?: string; hint?: string; optional?: boolean }) {
  return (
    <TextField
      label={label}
      optional={optional}
      keyboardType="number-pad"
      value={groupDigits(value)}
      onChangeText={(t) => onChange(String(parseDigits(t) || ''))}
      error={error}
      hint={hint}
      maxLength={17}
    />
  );
}

/** One label/value line of a result card. */
export function FactRow({ label, value, strong, hint }: { label: string; value: ReactNode; strong?: boolean; hint?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingVertical: 6 }}>
      <View style={{ flex: 1 }}>
        <Text style={[text.footnote, { color: strong ? colors.ink : colors.muted, fontFamily: strong ? fonts.bold : fonts.regular }]}>{label}</Text>
        {hint ? <Text style={[text.caption, { color: colors.muted }]}>{hint}</Text> : null}
      </View>
      {typeof value === 'string' ? <Text style={[tabular, { fontFamily: strong ? fonts.heavy : fonts.semibold, fontSize: strong ? 16 : 15, color: colors.ink, textAlign: 'right' }]}>{value}</Text> : value}
    </View>
  );
}

/** A tappable row leading to another tax screen. */
export function LinkCard({ icon, label, hint, onPress }: { icon: { sf: string; md: string }; label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}. ${hint}`}>
      {({ pressed }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, padding: 14, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: pressed ? colors.kerbPaint : colors.card, boxShadow: shadow.card }}>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.brandTint, alignItems: 'center', justifyContent: 'center' }}>
            <Icon sf={icon.sf} md={icon.md} size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 15.5, color: colors.ink }}>{label}</Text>
            <Text style={[text.footnote, { color: colors.muted }]}>{hint}</Text>
          </View>
          <Icon sf="chevron.right" md="chevron_right" size={13} color={colors.muted} />
        </View>
      )}
    </Pressable>
  );
}
