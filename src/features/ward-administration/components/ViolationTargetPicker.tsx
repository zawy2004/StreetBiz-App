import { keepPreviousData, useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/common/Icon';
import { ListSkeleton } from '@/components/feedback/States';
import { TextField } from '@/components/forms/TextField';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { colors, fonts, radius, shadow, text } from '@/theme';
import {
  complianceApi,
  type WardViolationTarget,
  type WardViolationTargetSlot,
} from '../ward-api';

/**
 * Who the record is against. `household` may carry the slot it was caught on (the contract then
 * names vendor and slot on the server); `unregistered` is someone the ward has no record of, such
 * as a hawker on a banned street: the record is made with no vendor and the description says who.
 */
export type PickedTarget =
  | {
      kind: 'household';
      vendorId: number;
      name: string;
      ownerName: string;
      phone: string;
      slot: WardViolationTargetSlot | null;
    }
  | { kind: 'unregistered' };

const storeName = (t: WardViolationTarget) =>
  t.storeNames.length > 0 ? t.storeNames.join(' · ') : t.ownerName;

/** Lower case, no tone marks, letters and digits only: "BD-01" and "bd01" read the same. */
const compact = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/**
 * Search-first household picker, inline on the record screen (a native sheet fights the
 * keyboard). The server searches the whole ward by store name, owner, phone or slot code, so a
 * ward with hundreds of households is as quick as one with five; nothing is chosen until the
 * officer taps, and tapping a slot also fixes the contract and slot.
 */
export function ViolationTargetPicker({
  value,
  onChange,
}: {
  value: PickedTarget | null;
  onChange: (value: PickedTarget | null) => void;
}) {
  const [query, setQuery] = useState('');
  const q = useDebouncedValue(query.trim(), 300);
  const targets = useQuery({
    queryKey: ['ward', 'violation-targets', q],
    queryFn: () => complianceApi.searchViolationTargets(q),
    enabled: value === null,
    placeholderData: keepPreviousData,
  });

  if (value) return <PickedCard value={value} onChange={() => onChange(null)} />;

  const data = targets.data;
  const typed = compact(query);
  const pick = (t: WardViolationTarget, slot: WardViolationTargetSlot | null) => {
    void Haptics.selectionAsync();
    onChange({ kind: 'household', vendorId: t.vendorId, name: storeName(t), ownerName: t.ownerName, phone: t.phone, slot });
  };
  const hint = targets.isError
    ? 'Không tải được danh sách hộ kinh doanh. Kiểm tra mạng rồi gõ lại.'
    : !data
      ? 'Đang tải danh sách hộ kinh doanh…'
      : data.total > data.items.length
        ? `Hiện ${data.items.length}/${data.total} hộ. Gõ thêm tên, số điện thoại hoặc mã ô để thu hẹp.`
        : q
          ? `${data.total} hộ khớp “${q}”.`
          : `${data.total} hộ kinh doanh của phường. Chạm mã ô nếu biết.`;

  return (
    <View style={{ gap: 10 }}>
      <TextField
        label="Tìm hộ kinh doanh"
        value={query}
        onChangeText={setQuery}
        placeholder="Tên quán, chủ hộ, SĐT hoặc mã ô"
        icon={{ sf: 'magnifyingglass', md: 'search' }}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        trailing={targets.isFetching && data ? <ActivityIndicator size="small" color={colors.primary} /> : undefined}
      />
      <Text style={[text.footnote, { color: colors.muted }]} accessibilityLiveRegion="polite">
        {hint}
      </Text>

      {!data && !targets.isError ? (
        <ListSkeleton rows={3} height={76} />
      ) : data && data.items.length === 0 ? (
        <View style={{ padding: 16, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.sunken }}>
          <Text style={[text.footnote, { color: colors.ink }]}>Không có hộ nào khớp “{q}”. Thử tên chủ hộ, số điện thoại hoặc mã ô.</Text>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {(data?.items ?? []).map((t) => (
            <View key={t.vendorId} style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card, overflow: 'hidden' }}>
              <Pressable
                onPress={() => pick(t, null)}
                accessibilityRole="radio"
                accessibilityState={{ checked: false }}
                accessibilityLabel={`${storeName(t)} (${t.ownerName})`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: pressed ? colors.sunken : colors.card })}
              >
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.signTint, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon sf="storefront" md="storefront" size={19} color={colors.sign} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 15.5, lineHeight: 21, color: colors.ink }}>{storeName(t)}</Text>
                  <Text style={[text.caption, { color: colors.muted }]}>
                    {t.ownerName} · {t.phone} · {t.slots.length > 0 ? `${t.slots.length} ô đang thuê` : 'Không có ô đang thuê'}
                  </Text>
                </View>
              </Pressable>
              {t.slots.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 14, paddingBottom: 12 }}>
                  {t.slots.map((s) => {
                    const exact = typed !== '' && compact(s.slotCode) === typed;
                    return (
                      <Pressable
                        key={s.contractId}
                        onPress={() => pick(t, s)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: false }}
                        accessibilityLabel={`Ô ${s.slotCode} · ${s.zoneName} — ${storeName(t)}`}
                        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 12, borderRadius: radius.full, borderWidth: 1.5, borderColor: exact ? colors.primary : colors.line, backgroundColor: exact ? colors.brandTint : pressed ? colors.sunken : colors.bg })}
                      >
                        <Text style={{ fontFamily: fonts.heavy, fontSize: 14, letterSpacing: 0.4, color: exact ? colors.primary : colors.ink }}>{s.slotCode}</Text>
                        <Text style={[text.caption, { color: colors.muted }]}>{s.zoneName}</Text>
                        {s.contractStatus === 'SUSPENDED' ? <Text style={[text.caption, { fontFamily: fonts.bold, color: colors.onMango }]}>· tạm ngưng</Text> : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          ))}
        </View>
      )}

      <Pressable
        onPress={() => onChange({ kind: 'unregistered' })}
        accessibilityRole="button"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 4, opacity: pressed ? 0.6 : 1 })}
      >
        <Icon sf="person.fill.questionmark" md="person_search" size={18} color={colors.primary} />
        <Text style={{ fontFamily: fonts.bold, fontSize: 14.5, color: colors.primary }}>Người vi phạm chưa đăng ký với phường</Text>
      </Pressable>
    </View>
  );
}

/** The choice once made, folded to one card so the rest of the record moves up. */
function PickedCard({ value, onChange }: { value: PickedTarget; onChange: () => void }) {
  const household = value.kind === 'household' ? value : null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 76, paddingHorizontal: 14, paddingVertical: 12, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, borderWidth: 2, borderColor: colors.primary }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.signTint, alignItems: 'center', justifyContent: 'center' }}>
        <Icon sf={household ? 'storefront.fill' : 'person.fill.questionmark'} md={household ? 'storefront' : 'person_search'} size={21} color={colors.sign} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontFamily: fonts.heavy, fontSize: 16, lineHeight: 21, color: colors.ink }}>{household ? household.name : 'Người vi phạm chưa đăng ký'}</Text>
        <Text style={[text.caption, { color: colors.muted }]}>
          {household
            ? `${household.ownerName} · ${household.phone}${household.slot ? ` · Ô ${household.slot.slotCode} (${household.slot.zoneName})` : ' · Không gắn ô cụ thể'}`
            : 'Ghi họ tên, đặc điểm nhận dạng vào phần mô tả hiện trường.'}
        </Text>
      </View>
      <Pressable onPress={onChange} accessibilityRole="button" accessibilityLabel="Đổi người vi phạm" hitSlop={8} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 14.5, color: colors.primary }}>Đổi</Text>
      </Pressable>
    </View>
  );
}
