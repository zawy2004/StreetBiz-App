import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Text, View } from 'react-native';

import { Card } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { vendorLevelApi, type LevelCheck } from '@/core/api';
import { colors, fonts, radius, text } from '@/theme';

const ACTION_PATH: Record<NonNullable<LevelCheck['action']>, string> = {
  registration: '/vendor/home/registrations',
  penalties: '/vendor/finance',
};

/** Bước 8 "Cấp độ của bạn": the 0–5 ladder, the level held and what the next one needs. */
export function VendorLevelCard() {
  const { data } = useQuery({ queryKey: ['vendor-level'], queryFn: vendorLevelApi.mine });
  if (!data) return null;
  const next = data.levels.find((l) => l.level === data.currentLevel + 1);

  return (
    <Card style={{ gap: 12, padding: 18 }}>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 18, lineHeight: 24, color: colors.ink }}>
        Cấp độ của bạn: cấp {data.currentLevel} – {data.currentName}
      </Text>
      <View accessible accessibilityLabel={`Thang cấp độ 0 đến 5, hiện ở cấp ${data.currentLevel}`} style={{ flexDirection: 'row', gap: 6 }}>
        {data.levels.map((l) => (
          <View
            key={l.level}
            style={{
              flex: 1,
              height: 36,
              borderRadius: radius.control,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: l.reached ? colors.leaf : colors.sunken,
              borderWidth: l.level === data.currentLevel ? 2 : 0,
              borderColor: colors.ink,
            }}
          >
            <Text style={{ fontFamily: fonts.heavy, color: l.reached ? colors.white : colors.muted }}>{l.level}</Text>
          </View>
        ))}
      </View>
      {next ? (
        <View style={{ gap: 8 }}>
          <Text style={[text.headline, { color: colors.ink }]}>
            Để lên cấp {next.level} ({next.name}):
          </Text>
          {next.checks.map((c) => (
            <View key={c.code} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon
                sf={c.met ? 'checkmark.circle.fill' : 'circle'}
                md={c.met ? 'check_circle' : 'radio_button_unchecked'}
                size={18}
                color={c.met ? colors.leaf : colors.muted}
              />
              <Text style={[text.callout, { flex: 1, color: colors.ink }]}>{c.label}</Text>
              {!c.met && c.action ? (
                <Button label="Làm ngay" variant="secondary" onPress={() => router.push(ACTION_PATH[c.action!] as Href)} />
              ) : !c.met ? (
                <Text style={[text.footnote, { color: colors.muted }]}>Phường thực hiện</Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <Text style={[text.callout, { color: colors.ink }]}>Bạn đã đạt cấp cao nhất.</Text>
      )}
    </Card>
  );
}
