import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { Skeleton } from '@/components/feedback/Skeleton';
import { ErrorState } from '@/components/feedback/States';
import { StatusPill } from '@/components/status/StatusPill';
import { colors, fonts, radius, shadow, tabular, text } from '@/theme';
import { contractStatusOf, dayText, daysBetween, remaining, sentDay, termText, todayInVietnam } from '../tenancy-format';
import { wardConfigApi, type WardSlot, type WardSlotContract, type WardSlotTenancy } from '../ward-config-api';

const go = (href: string) => router.push(href as Href);

function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.primary }}>{label}</Text>
      <Icon sf="chevron.right" md="chevron_right" size={14} color={colors.primary} />
    </Pressable>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.separator }}>
      <Text style={[text.footnote, { color: colors.muted }]}>{label}</Text>
      <View style={{ flexShrink: 1, alignItems: 'flex-end' }}>{typeof children === 'string' ? <Text style={[{ fontFamily: fonts.semibold, fontSize: 15, color: colors.ink, textAlign: 'right' }, tabular]}>{children}</Text> : children}</View>
    </View>
  );
}

function Callout({ tone, children }: { tone: 'pending' | 'neutral'; children: ReactNode }) {
  return <View style={{ gap: 6, padding: 12, borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: tone === 'pending' ? colors.mangoTint : colors.sunken }}>{children}</View>;
}

function Tenant({ contract }: { contract: WardSlotContract }) {
  const status = contractStatusOf(contract.contractStatus);
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontFamily: fonts.heavy, fontSize: 17, lineHeight: 22, color: colors.ink }}>{contract.vendorName}</Text>
        <StatusPill label={status.label} tone={status.tone} />
      </View>
      {contract.storefrontName ? <Text style={[text.footnote, { color: colors.muted }]}>{contract.storefrontName}</Text> : null}
      {contract.vendorPhone ? (
        <Pressable onPress={() => void Linking.openURL(`tel:${contract.vendorPhone}`)} accessibilityRole="link" accessibilityLabel={`Gọi ${contract.vendorPhone}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, alignSelf: 'flex-start' }}>
          <Icon sf="phone.fill" md="call" size={15} color={colors.primary} />
          <Text style={[{ fontFamily: fonts.bold, fontSize: 15, color: colors.primary }, tabular]}>{contract.vendorPhone}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Current({ tenancy, today }: { tenancy: WardSlotTenancy; today: string }) {
  const c = tenancy.current!;
  const left = remaining(c.endDate, today);
  const renewal = tenancy.openRenewal;
  return (
    <>
      <Tenant contract={c} />
      <View>
        <Fact label="Thời hạn thuê">{`${dayText(c.startDate)} – ${dayText(c.endDate)}`}</Fact>
        <Fact label="Thuê trong">{termText(daysBetween(c.startDate, c.endDate))}</Fact>
        <Fact label="Hết hạn">
          <StatusPill label={left.text} tone={left.tone} />
        </Fact>
        <Fact label="Gia hạn">{c.renewalCount > 0 ? `Đã gia hạn ${c.renewalCount} lần` : 'Chưa gia hạn'}</Fact>
      </View>
      {renewal ? (
        <Callout tone="pending">
          <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.ink }}>{`Đang xin gia hạn thêm ${termText(renewal.requestedTermDays)}`}</Text>
          <Text style={[text.footnote, tabular, { color: colors.ink }]}>{`Hết hạn mới nếu được duyệt: ${dayText(renewal.proposedEndDate)} (gửi ngày ${sentDay(renewal.createdAt)}).`}</Text>
          <LinkRow label="Xem hồ sơ gia hạn" onPress={() => go(`/ward/inbox/renewals/${renewal.renewalId}`)} />
        </Callout>
      ) : null}
      <LinkRow label="Xem hợp đồng và các khoản thu" onPress={() => go(`/ward/more/finance/${c.contractId}`)} />
    </>
  );
}

function Vacant({ slot, tenancy }: { slot: WardSlot; tenancy: WardSlotTenancy }) {
  const a = tenancy.openApplication;
  if (a) {
    return (
      <Callout tone="pending">
        <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.ink }}>{`Đơn thuê đang chờ duyệt: ${a.vendorName}`}</Text>
        <Text style={[text.footnote, tabular, { color: colors.ink }]}>{`Xin thuê ${termText(a.requestedTermDays)}, gửi ngày ${sentDay(a.createdAt)}.`}</Text>
        <LinkRow label="Xem đơn thuê" onPress={() => go(`/ward/inbox/rental-applications/${a.applicationId}`)} />
      </Callout>
    );
  }
  return (
    <Callout tone="neutral">
      <Text style={[text.callout, { color: colors.ink }]}>{slot.status === 'SUSPENDED' ? 'Ô đang tạm ngưng, không có ai thuê.' : 'Ô chưa có ai thuê. Hộ kinh doanh có thể xin thuê ô này trên bản đồ ô.'}</Text>
    </Callout>
  );
}

function Past({ past }: { past: WardSlotContract[] }) {
  const [all, setAll] = useState(false);
  if (!past.length) return null;
  const shown = all ? past : past.slice(0, 3);
  return (
    <View style={{ gap: 6 }}>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.muted }}>{`Người thuê trước (${past.length})`}</Text>
      {shown.map((c) => {
        const status = contractStatusOf(c.contractStatus);
        return (
          <Pressable key={c.contractId} onPress={() => go(`/ward/more/finance/${c.contractId}`)} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, minHeight: 52, backgroundColor: pressed ? colors.pressed : 'transparent' })}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontFamily: fonts.semibold, fontSize: 15, color: colors.ink }}>{c.vendorName}</Text>
              <Text style={[text.caption, tabular, { color: colors.muted }]}>{`${dayText(c.startDate)} – ${dayText(c.endDate)}`}</Text>
            </View>
            <StatusPill label={status.label} tone={status.tone} />
          </Pressable>
        );
      })}
      {past.length > 3 ? <Button label={all ? 'Thu gọn' : `Xem cả ${past.length} người thuê trước`} variant="secondary" onPress={() => setAll((v) => !v)} /> : null}
    </View>
  );
}

/** Thuê ô (as the web's SlotTenancyCard): who rents the slot now, what waits on it, and who rented it before. */
export function SlotTenancyCard({ slot, now }: { slot: WardSlot; now?: Date }) {
  const tenancy = useQuery({ queryKey: ['ward', 'slot-tenancy', slot.slotId], queryFn: () => wardConfigApi.slotTenancy(slot.slotId) });
  const today = todayInVietnam(now);
  return (
    <View accessibilityLabel="Người thuê" style={{ padding: 16, gap: 12, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 19, lineHeight: 25, color: colors.ink }}>Người thuê</Text>
      {tenancy.isPending ? (
        <View accessibilityLabel="Đang tải người thuê" style={{ gap: 8 }}>
          <Skeleton height={20} width="50%" />
          <Skeleton height={16} width="70%" />
        </View>
      ) : tenancy.isError ? (
        <ErrorState error={tenancy.error} onRetry={() => void tenancy.refetch()} />
      ) : (
        <>
          {tenancy.data.current ? <Current tenancy={tenancy.data} today={today} /> : <Vacant slot={slot} tenancy={tenancy.data} />}
          <Past past={tenancy.data.past} />
        </>
      )}
    </View>
  );
}
