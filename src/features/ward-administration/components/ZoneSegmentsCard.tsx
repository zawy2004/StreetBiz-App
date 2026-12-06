import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { Banner } from '@/components/feedback/Banner';
import { showToast } from '@/components/feedback/Toast';
import { TextField } from '@/components/forms/TextField';
import { errorMessage } from '@/core/api';
import { haversineMeters } from '@/features/orders/pickup/pickup-range';
import { colors, fonts, radius, shadow, tabular, text } from '@/theme';
import { wardConfigApi, type WardZone, type ZoneStreetAxis, type ZoneStreetSegment } from '../ward-config-api';

/** A GPS fix vaguer than this is not good enough to mark the end of a stretch of street. */
export const MAX_FIX_ACCURACY_METERS = 15;

type Fix = { latitude: number; longitude: number; accuracyMeters: number };

/** A fresh, accurate fix where the officer stands (never a cached one: they walk between the ends). */
async function captureFix(): Promise<Fix> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) throw new Error('Cần quyền vị trí để ghi điểm đầu và điểm cuối của đoạn phố.');
  const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
  return { latitude: fix.coords.latitude, longitude: fix.coords.longitude, accuracyMeters: fix.coords.accuracy ?? 999 };
}

/** The length of a stretch's centre line, in whole metres. */
export const axisLength = (a: ZoneStreetAxis) => Math.round(haversineMeters({ latitude: a.startLatitude, longitude: a.startLongitude }, { latitude: a.endLatitude, longitude: a.endLongitude }));

/** "0" or a whole number, or empty for "not planned yet". */
const plannedOf = (v: string) => (v.trim() === '' ? null : Number(v));

/**
 * Đoạn phố đặt ô (as the web's street segments): the stretches of street the zone's slot plan is
 * drawn along, in order, each with how many slot positions each side shows. On the phone a new
 * stretch is drawn by standing at its start, then at its end (side A is on the left walking from
 * the start to the end); the web draws it on the map.
 */
export function ZoneSegmentsCard({ zone }: { zone: WardZone }) {
  const cache = useQueryClient();
  const segments = zone.streetSegments ?? [];
  const [start, setStart] = useState<Fix | null>(null);
  const [end, setEnd] = useState<Fix | null>(null);
  const [locating, setLocating] = useState<'start' | 'end' | null>(null);
  const [editing, setEditing] = useState<{ segmentId: number; a: string; b: string } | null>(null);

  // The zone comes back from every change with its new version token.
  const remember = async (next: WardZone) => {
    cache.setQueryData<WardZone[]>(['ward', 'zones'], (list) => list?.map((z) => (z.zoneId === next.zoneId ? next : z)));
    await cache.invalidateQueries({ queryKey: ['ward', 'zones'] });
  };
  const add = useMutation({
    mutationFn: () => wardConfigApi.addStreetSegment(zone.zoneId, { startLatitude: start!.latitude, startLongitude: start!.longitude, endLatitude: end!.latitude, endLongitude: end!.longitude }, zone.versionToken),
    onSuccess: async (next) => {
      setStart(null);
      setEnd(null);
      await remember(next);
      showToast('Đã thêm đoạn phố');
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
  });
  const update = useMutation({
    mutationFn: (segment: ZoneStreetSegment) => wardConfigApi.updateStreetSegment(zone.zoneId, segment, zone.versionToken),
    onSuccess: async (next) => {
      setEditing(null);
      await remember(next);
      showToast('Đã lưu số ô của đoạn');
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
  });
  const remove = useMutation({
    mutationFn: (segmentId: number) => wardConfigApi.deleteStreetSegment(zone.zoneId, segmentId, zone.versionToken),
    onSuccess: async (next) => {
      await remember(next);
      showToast('Đã xoá đoạn phố');
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
  });

  const mark = async (which: 'start' | 'end') => {
    setLocating(which);
    try {
      const fix = await captureFix();
      if (which === 'start') setStart(fix);
      else setEnd(fix);
    } catch (e) {
      showToast(errorMessage(e), 'error');
    } finally {
      setLocating(null);
    }
  };
  const vague = [start, end].some((f) => f && f.accuracyMeters > MAX_FIX_ACCURACY_METERS);
  const length = start && end ? Math.round(haversineMeters(start, end)) : null;

  return (
    <View style={{ padding: 16, gap: 12, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      <Text style={[text.footnote, { color: colors.muted }]}>Sơ đồ ô của tuyến được vẽ dọc các đoạn phố này, theo thứ tự. Bên A là bên trái khi đi từ điểm đầu đến điểm cuối.</Text>
      {segments.length === 0 ? <Text style={[text.callout, { color: colors.ink }]}>Tuyến chưa có đoạn phố nào.</Text> : null}
      {segments.map((s, i) => {
        const mine = editing?.segmentId === s.segmentId ? editing : null;
        const planned = (n: number | null) => (n == null ? 'chưa định' : `${n} ô`);
        return (
          <View key={s.segmentId} accessibilityLabel={`Đoạn ${i + 1}`} style={{ gap: 8, paddingTop: i ? 12 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: colors.separator }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.signTint, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={[{ fontFamily: fonts.heavy, fontSize: 13.5, color: colors.sign }, tabular]}>{i + 1}</Text>
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={[{ fontFamily: fonts.bold, fontSize: 15, color: colors.ink }, tabular]}>{`Dài khoảng ${axisLength(s.axis)} m`}</Text>
                <Text style={[text.footnote, tabular, { color: colors.muted }]}>{`Bên A: ${planned(s.plannedSlotsA)} · Bên B: ${planned(s.plannedSlotsB)}`}</Text>
              </View>
              {!mine ? (
                <Pressable
                  onPress={() =>
                    Alert.alert(`Xoá đoạn ${i + 1}?`, 'Các ô đã có không bị xoá; chỉ đường vẽ sơ đồ của đoạn này mất đi.', [
                      { text: 'Giữ', style: 'cancel' },
                      { text: 'Xoá', style: 'destructive', onPress: () => remove.mutate(s.segmentId) },
                    ])
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Xoá đoạn ${i + 1}`}
                  hitSlop={6}
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon sf="trash" md="delete" size={18} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>
            {mine ? (
              <>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <TextField label="Số ô bên A" optional value={mine.a} onChangeText={(v) => setEditing({ ...mine, a: v.replace(/\D/g, '').slice(0, 3) })} keyboardType="number-pad" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <TextField label="Số ô bên B" optional value={mine.b} onChangeText={(v) => setEditing({ ...mine, b: v.replace(/\D/g, '').slice(0, 3) })} keyboardType="number-pad" />
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button label="Huỷ" variant="secondary" onPress={() => setEditing(null)} style={{ flex: 1 }} />
                  <Button label="Lưu số ô" variant="sign" loading={update.isPending} onPress={() => update.mutate({ ...s, plannedSlotsA: plannedOf(mine.a), plannedSlotsB: plannedOf(mine.b) })} style={{ flex: 1.4 }} />
                </View>
              </>
            ) : (
              <Button label="Sửa số ô mỗi bên" variant="secondary" onPress={() => setEditing({ segmentId: s.segmentId, a: s.plannedSlotsA?.toString() ?? '', b: s.plannedSlotsB?.toString() ?? '' })} />
            )}
          </View>
        );
      })}

      <View style={{ gap: 10, padding: 12, borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.sunken }}>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 16, color: colors.ink }}>Thêm đoạn bằng vị trí</Text>
        <Text style={[text.footnote, { color: colors.ink }]}>Đứng ở đầu đoạn phố và ghi điểm đầu, rồi đi đến cuối đoạn và ghi điểm cuối.</Text>
        <FixRow label="Điểm đầu" fix={start} loading={locating === 'start'} disabled={locating !== null} onPress={() => void mark('start')} />
        <FixRow label="Điểm cuối" fix={end} loading={locating === 'end'} disabled={locating !== null || !start} onPress={() => void mark('end')} />
        {vague ? <Banner tone="warning">{`GPS đang sai số hơn ${MAX_FIX_ACCURACY_METERS} m. Ra chỗ thoáng rồi ghi lại để đoạn vẽ đúng vỉa hè.`}</Banner> : null}
        {length != null ? <Text style={[text.footnote, tabular, { color: colors.ink }]}>{`Đoạn dài khoảng ${length} m.`}</Text> : null}
        <Button label="Thêm đoạn này" variant="sign" loading={add.isPending} disabled={!start || !end || vague || length === 0} onPress={() => add.mutate()} />
      </View>
    </View>
  );
}

function FixRow({ label, fix, loading, disabled, onPress }: { label: string; fix: Fix | null; loading: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 14.5, color: colors.ink }}>{label}</Text>
        <Text style={[text.caption, tabular, { color: fix ? colors.ink : colors.muted }]}>{fix ? `${fix.latitude.toFixed(6)}, ${fix.longitude.toFixed(6)} (±${Math.round(fix.accuracyMeters)} m)` : 'Chưa ghi'}</Text>
      </View>
      <Button label={fix ? 'Ghi lại' : `Ghi ${label.toLowerCase()}`} variant="secondary" icon={{ sf: 'location.fill', md: 'my_location' }} loading={loading} disabled={disabled} onPress={onPress} style={{ paddingHorizontal: 14 }} />
    </View>
  );
}
