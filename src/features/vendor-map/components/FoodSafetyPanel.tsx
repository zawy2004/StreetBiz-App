import { Text, View } from 'react-native';

import { Icon } from '@/components/common/Icon';
import { colors, fonts, radius, tabular, text } from '@/theme';
import { formatDate, formatVietnamDate } from '@/utils/format';
import type { PermitVerification } from '../community-api';

/**
 * BUY-02: the stall's food safety under a live permit check: whether the vendor signed the food
 * safety commitment, and each certificate still in force with the dishes it covers. Only for a
 * VALID permit whose answer carries it (an older server sends none); never claims more than the
 * ward has on file. Read from the answer the screen holds, never stored (BR-39).
 */
export function VerdictFoodSafety({ result }: { result: PermitVerification }) {
  const attp = result.foodSafety;
  if (!result.isValid || !attp) return null;
  const signed = attp.commitmentAt ? formatVietnamDate(attp.commitmentAt) : null;

  return (
    <View style={{ gap: 10 }}>
      <View accessibilityRole="header" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 }}>
        <Icon sf="fork.knife" md="restaurant" size={20} color={colors.onLeaf} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={{ fontFamily: fonts.heavy, fontSize: 21, lineHeight: 27, color: colors.ink }}>An toàn thực phẩm</Text>
          <Text style={[text.footnote, { color: colors.muted }]}>Food safety</Text>
        </View>
      </View>
      <View style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, overflow: 'hidden' }}>
        <View
          style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: signed ? colors.leafTint : colors.card }}
        >
          <Icon sf={signed ? 'checkmark.circle.fill' : 'info.circle'} md={signed ? 'check_circle' : 'info'} size={18} color={signed ? colors.onLeaf : colors.muted} />
          <Text style={[text.callout, { flex: 1, fontFamily: fonts.semibold, color: signed ? colors.onLeaf : colors.muted }]}>
            {signed ? `Đã ký cam kết an toàn thực phẩm ngày ${signed}.` : 'Chưa có cam kết an toàn thực phẩm trên StreetBiz.'}
          </Text>
        </View>
        {attp.certificates.length === 0 ? (
          <Text style={[text.callout, { paddingHorizontal: 16, paddingVertical: 12, color: colors.muted, borderTopWidth: 1, borderTopColor: colors.separator }]}>
            Quầy chưa có giấy chứng nhận an toàn thực phẩm còn hiệu lực trên StreetBiz.
          </Text>
        ) : (
          attp.certificates.map((c) => (
            <View
              key={c.certificateNumber}
              accessible
              accessibilityLabel={`Giấy chứng nhận số ${c.certificateNumber}, còn hiệu lực đến ${formatDate(c.expiresOn)}${c.dishes.length ? `, cho ${c.dishes.join(', ')}` : ''}`}
              style={{ gap: 6, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.separator }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon sf="checkmark.seal.fill" md="verified" size={18} color={colors.leaf} />
                <Text style={{ flex: 1, fontFamily: fonts.bold, fontSize: 15.5, lineHeight: 21, color: colors.ink }}>{`Giấy chứng nhận số ${c.certificateNumber}`}</Text>
              </View>
              <Text style={[text.footnote, tabular, { color: colors.muted }]}>
                {`${c.issuedBy ? `${c.issuedBy} · ` : ''}Cấp ngày ${formatDate(c.issuedOn)} · còn hiệu lực đến ${formatDate(c.expiresOn)}`}
              </Text>
              {c.dishes.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {c.dishes.map((dish) => (
                    <View key={dish} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.leafTint }}>
                      <Text style={[text.caption, { fontFamily: fonts.semibold, color: colors.onLeaf }]}>{dish}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ))
        )}
      </View>
    </View>
  );
}
