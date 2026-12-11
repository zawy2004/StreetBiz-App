import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/common/Icon';
import { vendorLevelApi } from '@/core/api';
import { colors, fonts, radius, shadow, text } from '@/theme';
import { LEVEL_ACTION_ROUTE, nextLevel } from '../vendor-level';

export const vendorLevelKey = ['vendor-level'] as const;

/**
 * Bước 8 "Cấp độ của bạn": the 0–5 ladder, the level held, and the checks of the next level with
 * "Làm ngay" for what the vendor can do (the ward's steps say so). Same data and words as the web.
 */
export function VendorLevelCard() {
  const { data } = useQuery({ queryKey: vendorLevelKey, queryFn: vendorLevelApi.mine });
  if (!data) return null;
  const next = nextLevel(data);

  return (
    <View style={{ gap: 12, padding: 18, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 19, lineHeight: 25, color: colors.ink }}>
        Cấp độ của bạn: cấp {data.currentLevel} – {data.currentName}
      </Text>
      <View accessibilityLabel={`Thang cấp độ 0 đến 5, đang ở cấp ${data.currentLevel}`} style={{ flexDirection: 'row', gap: 6 }}>
        {data.levels.map((l) => {
          const current = l.level === data.currentLevel;
          return (
            <View
              key={l.level}
              style={{
                flex: 1,
                height: 38,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: l.reached ? colors.leaf : colors.sunken,
                borderWidth: current ? 2 : 0,
                borderColor: colors.ink,
              }}
            >
              <Text style={{ fontFamily: fonts.heavy, fontSize: 15, color: l.reached ? colors.white : colors.muted }}>{l.level}</Text>
            </View>
          );
        })}
      </View>
      {next ? (
        <View style={{ gap: 8 }}>
          <Text style={[text.callout, { fontFamily: fonts.bold, color: colors.ink }]}>
            Để lên cấp {next.level} ({next.name}):
          </Text>
          {next.checks.map((c) => (
            <View key={c.code} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 }}>
              <Icon
                sf={c.met ? 'checkmark.circle.fill' : 'circle'}
                md={c.met ? 'check_circle' : 'radio_button_unchecked'}
                size={18}
                color={c.met ? colors.leaf : colors.muted}
              />
              <Text style={[text.callout, { flex: 1, color: colors.ink }]}>{c.label}</Text>
              {!c.met && c.action ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push(LEVEL_ACTION_ROUTE[c.action!] as Href)}
                  hitSlop={8}
                  style={({ pressed }) => ({ paddingHorizontal: 12, minHeight: 32, justifyContent: 'center', borderRadius: radius.full, backgroundColor: pressed ? colors.brandTint : colors.kerbPaint })}
                >
                  <Text style={{ fontFamily: fonts.heavy, fontSize: 13.5, color: colors.primary }}>Làm ngay</Text>
                </Pressable>
              ) : !c.met ? (
                <Text style={[text.footnote, { color: colors.muted }]}>Phường thực hiện</Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <Text style={[text.callout, { color: colors.ink }]}>Bạn đã đạt cấp cao nhất.</Text>
      )}
    </View>
  );
}
