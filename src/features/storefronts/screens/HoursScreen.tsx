import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Chip } from '@/components/common/Chip';
import { Icon } from '@/components/common/Icon';
import { Banner } from '@/components/feedback/Banner';
import { Skeleton } from '@/components/feedback/Skeleton';
import { ErrorState } from '@/components/feedback/States';
import { showToast } from '@/components/feedback/Toast';
import { TimeField } from '@/components/forms/TimeField';
import { Screen } from '@/components/layout/Screen';
import { Toggle } from '@/components/native/Toggle';
import { ApiError, errorMessage } from '@/core/api';
import { sellerStoreApi, type StoreHours } from '@/core/api/seller-store-api';
import { colors, fonts, radius, shadow, text } from '@/theme';
import {
  copyDay,
  DAYS,
  DEFAULT_WINDOW,
  describeDay,
  describeRentalWindow,
  fromWeek,
  MAX_WINDOWS_PER_DAY,
  nextWindow,
  sameWeek,
  toWeek,
  validateWeek,
  type Week,
} from '../hours-view';
import { STORE_KEYS } from './StoreScreens';

export const hoursKey = (storefrontId: number) => ['commerce', 'store-hours', storefrontId] as const;

/**
 * STORE-03 Giờ mở cửa. The stall's week: switch a day on, give it up to three windows, copy a day
 * onto others, save the whole week at once. Windows must sit inside the hours the ward rents the
 * pitch for; with no hours at all the stall follows its Đang mở / Tạm dừng switch.
 */
export function HoursScreen() {
  const { storefrontId } = useLocalSearchParams<{ storefrontId: string }>();
  const id = Number(storefrontId);
  const hours = useQuery({ queryKey: hoursKey(id), queryFn: () => sellerStoreApi.hours(id), enabled: Number.isFinite(id) });

  if (hours.isPending) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Giờ mở cửa' }} />
        <Skeleton height={80} radius={radius.card} />
        <Skeleton height={320} radius={radius.card} />
      </Screen>
    );
  }
  if (hours.isError) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Giờ mở cửa' }} />
        <ErrorState error={hours.error} onRetry={() => void hours.refetch()} />
      </Screen>
    );
  }
  // Keyed on the saved week so the form restarts from the server's copy after every save or reload.
  return <HoursForm key={JSON.stringify(hours.data.hours)} storefrontId={id} saved={hours.data} />;
}

function HoursForm({ storefrontId, saved }: { storefrontId: number; saved: StoreHours }) {
  const cache = useQueryClient();
  const base = toWeek(saved.hours);
  const [week, setWeek] = useState<Week>(base);
  const [copying, setCopying] = useState<number | null>(null);
  const [targets, setTargets] = useState<number[]>([]);

  const clientErrors = validateWeek(week, saved.allowedWindow);
  const payload = fromWeek(week);
  const dirty = !sameWeek(week, base);

  const save = useMutation({
    mutationFn: () => sellerStoreApi.saveHours(storefrontId, payload.hours),
    onSuccess: async (result) => {
      cache.setQueryData(hoursKey(storefrontId), result);
      await cache.invalidateQueries({ queryKey: STORE_KEYS.stores });
      showToast('Đã lưu giờ mở cửa');
    },
  });

  // A server complaint about row i of the payload is shown on the line that row came from.
  const serverErrors: Record<string, string> = {};
  if (save.error instanceof ApiError) {
    const err = save.error;
    payload.origin.forEach((o, i) => {
      const message = err.fieldError(`hours[${i}]`);
      if (message) serverErrors[`${o.day}.${o.index}`] = message;
    });
  }
  const generalError = save.isError && Object.keys(serverErrors).length === 0 ? errorMessage(save.error) : null;
  const lineError = (day: number, index: number) => clientErrors[`${day}.${index}`] ?? serverErrors[`${day}.${index}`];
  const blocked = Object.keys(clientErrors).length > 0;

  const update = (day: number, next: Week[number]) => {
    save.reset();
    setWeek((w) => w.map((windows, i) => (i === day ? next : windows)));
  };

  return (
    <Screen
      gap={18}
      footer={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {dirty ? (
            <Button
              label="Hoàn tác"
              variant="secondary"
              size={56}
              onPress={() => {
                save.reset();
                setWeek(base);
              }}
              style={{ flex: 1 }}
            />
          ) : null}
          <Button label="Lưu giờ mở cửa" size={56} loading={save.isPending} disabled={!dirty || blocked} onPress={() => save.mutate()} style={{ flex: 2 }} />
        </View>
      }
    >
      <Stack.Screen options={{ title: 'Giờ mở cửa' }} />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View
          accessibilityLabel={saved.isOpenNow ? 'Lúc này: đang mở' : 'Lúc này: đã đóng'}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32, paddingHorizontal: 12, borderRadius: radius.full, backgroundColor: saved.isOpenNow ? colors.leafTint : colors.sunken }}
        >
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: saved.isOpenNow ? colors.leaf : colors.muted }} />
          <Text style={{ fontFamily: fonts.heavy, fontSize: 13, color: saved.isOpenNow ? colors.onLeaf : colors.muted }}>{saved.isOpenNow ? 'Đang mở' : 'Đã đóng'}</Text>
        </View>
        <Text style={[text.footnote, { flex: 1, color: colors.muted }]}>
          {saved.hours.length === 0 ? 'Chưa đặt giờ: gian hàng mở hay đóng theo công tắc Đang mở / Tạm dừng.' : 'Người mua chỉ thấy gian hàng “Đang mở” trong các khung giờ dưới đây.'}
        </Text>
      </View>

      <Banner tone="info">
        {saved.allowedWindow
          ? `Khung giờ cho thuê của khu vực: ${describeRentalWindow(saved.allowedWindow)}. Giờ mở cửa phải nằm trong khung này.`
          : 'Khu vực của bạn không giới hạn khung giờ cho thuê.'}{' '}
        Mở đến nửa đêm thì chọn 23:59.
      </Banner>

      <View style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
        {DAYS.map(({ day, label }, dayIndex) => {
          const windows = week[dayIndex]!;
          const on = windows.length > 0;
          return (
            <View key={day} style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 12, borderTopWidth: dayIndex === 0 ? 0 : 1, borderTopColor: colors.line }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontFamily: fonts.heavy, fontSize: 16, color: colors.ink }}>{label}</Text>
                  <Text style={[text.footnote, { color: colors.muted }]}>{describeDay(windows)}</Text>
                </View>
                <Toggle value={on} onChange={(next) => update(dayIndex, next ? [{ ...DEFAULT_WINDOW }] : [])} />
              </View>

              {on
                ? windows.map((w, index) => {
                    const error = lineError(dayIndex, index);
                    return (
                      <View key={index} style={{ gap: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <TimeField
                            label={`${label}, khung ${index + 1}, giờ mở`}
                            value={w.opensAt}
                            invalid={Boolean(error)}
                            onChange={(value) => update(dayIndex, windows.map((x, i) => (i === index ? { ...x, opensAt: value } : x)))}
                          />
                          <Text style={{ fontFamily: fonts.bold, color: colors.muted }}>–</Text>
                          <TimeField
                            label={`${label}, khung ${index + 1}, giờ đóng`}
                            value={w.closesAt}
                            invalid={Boolean(error)}
                            onChange={(value) => update(dayIndex, windows.map((x, i) => (i === index ? { ...x, closesAt: value } : x)))}
                          />
                          <View style={{ flex: 1 }} />
                          <Pressable
                            onPress={() => update(dayIndex, windows.filter((_, i) => i !== index))}
                            accessibilityRole="button"
                            accessibilityLabel={`Xoá khung ${index + 1} của ${label}`}
                            hitSlop={6}
                            style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.sunken : 'transparent' })}
                          >
                            <Icon sf="xmark" md="close" size={18} color={colors.muted} />
                          </Pressable>
                        </View>
                        {error ? (
                          <Text accessibilityRole="alert" style={[text.footnote, { color: colors.onDanger }]}>
                            {error}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })
                : null}

              {on ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {windows.length < MAX_WINDOWS_PER_DAY ? <Chip label="+ Thêm khung giờ" onPress={() => update(dayIndex, [...windows, nextWindow(windows)])} /> : null}
                  <Chip
                    label="Sao chép sang ngày khác"
                    selected={copying === dayIndex}
                    onPress={() => {
                      setCopying(copying === dayIndex ? null : dayIndex);
                      setTargets([]);
                    }}
                  />
                </View>
              ) : null}

              {copying === dayIndex ? (
                <View style={{ gap: 10, padding: 12, borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.sunken }}>
                  <Text style={[text.footnote, { color: colors.ink }]}>Sao chép giờ của {label} sang:</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {DAYS.filter((d) => d.day !== day).map((d) => {
                      const picked = targets.includes(d.day - 1);
                      return (
                        <Chip
                          key={d.day}
                          label={d.label}
                          selected={picked}
                          accessibilityRole="checkbox"
                          onPress={() => setTargets((t) => (picked ? t.filter((x) => x !== d.day - 1) : [...t, d.day - 1]))}
                        />
                      );
                    })}
                  </View>
                  <Button
                    label={targets.length ? `Sao chép sang ${targets.length} ngày` : 'Chọn ngày để sao chép'}
                    variant="secondary"
                    disabled={targets.length === 0}
                    onPress={() => {
                      save.reset();
                      setWeek((w) => copyDay(w, dayIndex, targets));
                      setCopying(null);
                      setTargets([]);
                    }}
                  />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      {generalError ? <Banner tone="danger">{generalError}</Banner> : null}
    </Screen>
  );
}
