import { useQuery } from '@tanstack/react-query';
import { Text, View } from 'react-native';

import { Icon } from '@/components/common/Icon';
import { commerceApi } from '@/core/api';
import { colors, radius, shadow, text } from '@/theme';

/**
 * AIP-04: what reviewers keep saying about this stall, in a few lines. Shown only when the server
 * has a summary (enough written reviews and the model answered); otherwise it takes no room, since
 * the reviews themselves are the source of truth and a missing summary is not an error.
 */
export function ReviewSummaryCard({ storefrontId }: { storefrontId: number }) {
  const summary = useQuery({
    queryKey: ['ai', 'review-summary', storefrontId],
    queryFn: () => commerceApi.reviewSummary(storefrontId),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const data = summary.data;
  if (!data?.available || !data.summary) return null;

  return (
    <View accessibilityLabel="Khách nói gì về quán" style={{ marginHorizontal: 20, gap: 10, padding: 16, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon sf="sparkles" md="auto_awesome" size={18} color={colors.primary} />
        <Text accessibilityRole="header" style={[text.headline, { color: colors.ink }]}>Khách nói gì về quán</Text>
      </View>
      <Text style={[text.callout, { color: colors.ink }]}>{data.summary}</Text>
      {data.positives.map((point) => (
        <View key={`+${point}`} style={{ flexDirection: 'row', gap: 8 }}>
          <Icon sf="checkmark.circle.fill" md="check_circle" size={16} color={colors.leaf} />
          <Text style={[text.footnote, { flex: 1, color: colors.ink }]}>{point}</Text>
        </View>
      ))}
      {data.negatives.map((point) => (
        <View key={`-${point}`} style={{ flexDirection: 'row', gap: 8 }}>
          <Icon sf="info.circle" md="info" size={16} color={colors.muted} />
          <Text style={[text.footnote, { flex: 1, color: colors.ink }]}>{point}</Text>
        </View>
      ))}
      <Text style={[text.caption, { color: colors.muted }]}>AI tóm tắt từ {data.reviewCount} đánh giá của khách · chỉ để tham khảo.</Text>
    </View>
  );
}
