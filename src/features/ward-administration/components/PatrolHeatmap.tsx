import { useQuery } from '@tanstack/react-query';
import { ScrollView, Text, View } from 'react-native';

import { Icon } from '@/components/common/Icon';
import { useAuthStore } from '@/store/auth-store';
import { colors, fonts, radius, shadow, sign, tabular, text } from '@/theme';
import { complianceApi, type WardPatrolHeatmapPoint } from '../ward-api';

const DAY_NAMES = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
/** Monday first, the way a duty roster reads; `dayOfWeek` from the API has 0 = Sunday. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** The brand orange at an opacity between 0.18 (one violation) and 0.8 (the busiest cell). */
const heat = (n: number, peak: number) => `rgba(255, 106, 31, ${(0.18 + (n / peak) * 0.62).toFixed(2)})`;

/**
 * 7.5 (web `PatrolHeatmap` + `PatrolWeekGrid`): when and where to patrol, counted from the
 * violations already recorded in the ward, by hour and street. Plain statistics, no AI. Shows
 * nothing until there is at least one recorded violation.
 */
export function PatrolHeatmap() {
  const userId = useAuthStore((s) => s.user?.id);
  const heatmap = useQuery({ queryKey: ['ward', userId, 'patrol-heatmap'], queryFn: complianceApi.patrolHeatmap });
  const points = heatmap.data ?? [];
  if (points.length === 0) return null;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 2, paddingHorizontal: 4 }}>
        <Text accessibilityRole="header" style={[text.headline, { color: colors.ink }]}>Giờ và tuyến nên tuần tra</Text>
        <Text style={[text.footnote, { color: colors.muted }]}>Tính từ các vi phạm đã ghi trên địa bàn phường, theo khung giờ và tuyến đường.</Text>
      </View>
      <HotSpots points={points} />
      <WeekGrid points={points} />
    </View>
  );
}

/** Up to four hot spots, busiest first as the API sends them, each with a bar scaled to the busiest. */
export function HotSpots({ points }: { points: WardPatrolHeatmapPoint[] }) {
  const shown = points.slice(0, 4);
  const peak = Math.max(...shown.map((p) => p.violationCount), 1);
  return (
    <View style={{ gap: 10 }}>
      {shown.map((pt, i) => {
        const street = pt.zoneName || 'Tuyến phố chính';
        const when = `${pt.hourOfDay}:00 - ${pt.hourOfDay + 1}:00`;
        return (
          <View
            key={i}
            accessible
            accessibilityLabel={`${DAY_NAMES[pt.dayOfWeek % 7]}, ${when}, ${street}: ${pt.violationCount} vi phạm`}
            style={{ padding: 14, gap: 10, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text maxFontSizeMultiplier={1.3} style={[sign.title, tabular, { fontSize: 24, lineHeight: 30, color: colors.ink }]}>{when}</Text>
                <Text style={[text.footnote, { color: colors.muted }]}>{DAY_NAMES[pt.dayOfWeek % 7]}</Text>
              </View>
              <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full, backgroundColor: colors.dangerTint }}>
                <Text style={[text.caption, { fontFamily: fonts.bold, color: colors.onDanger }]}>{`${pt.violationCount} vi phạm`}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon sf="mappin.and.ellipse" md="location_on" size={15} color={colors.primary} />
              <Text style={{ flex: 1, fontFamily: fonts.semibold, fontSize: 15, color: colors.ink }} numberOfLines={1}>{street}</Text>
            </View>
            <View style={{ height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.sunken }}>
              <View style={{ height: '100%', width: `${(pt.violationCount / peak) * 100}%`, borderRadius: 4, backgroundColor: colors.brand }} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

/**
 * Every point on one week grid: a row per day, a column per hour that has any violations, each
 * cell tinted by its count against the busiest one. Several streets in the same hour add up.
 * Seven rows even when data is thin; scrolls sideways when there are many hours.
 */
export function WeekGrid({ points }: { points: WardPatrolHeatmapPoint[] }) {
  const counts = new Map<string, number>();
  for (const pt of points) {
    const key = `${pt.dayOfWeek % 7}-${pt.hourOfDay}`;
    counts.set(key, (counts.get(key) ?? 0) + pt.violationCount);
  }
  const hours = [...new Set(points.map((p) => p.hourOfDay))].sort((a, b) => a - b);
  const peak = Math.max(...counts.values(), 1);
  const cell = { width: 40, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' } as const;

  return (
    <View style={{ padding: 14, gap: 10, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.ink }}>Cả tuần theo giờ</Text>
        <Text style={[text.caption, { color: colors.muted }]}>Ô càng đậm, càng nhiều vi phạm</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="Số vi phạm theo thứ trong tuần và khung giờ">
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <View style={{ width: 72 }} />
            {hours.map((h) => (
              <Text key={h} style={[text.caption, tabular, { width: 40, textAlign: 'center', fontFamily: fonts.semibold, color: colors.muted }]}>{`${h}h`}</Text>
            ))}
          </View>
          {WEEK_ORDER.map((day) => (
            <View key={day} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={[text.footnote, { width: 72, fontFamily: fonts.semibold, color: colors.ink }]}>{DAY_NAMES[day]}</Text>
              {hours.map((h) => {
                const n = counts.get(`${day}-${h}`) ?? 0;
                return (
                  <View
                    key={h}
                    testID={`heat-${day}-${h}`}
                    accessibilityLabel={`${DAY_NAMES[day]} ${h} giờ: ${n} vi phạm`}
                    style={[cell, { backgroundColor: n ? heat(n, peak) : colors.sunken }]}
                  >
                    {n ? <Text style={[text.footnote, tabular, { fontFamily: fonts.bold, color: colors.ink }]}>{n}</Text> : null}
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
