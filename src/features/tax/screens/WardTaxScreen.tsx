import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { Segments } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { Chip } from '@/components/common/Chip';
import { Icon } from '@/components/common/Icon';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { StateView } from '@/components/feedback/StateView';
import { showToast } from '@/components/feedback/Toast';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage, type TaxAnnouncementSegment, type TaxGroupCountsDto, type TaxReferralDto, type TaxReferralStatus, type WardTaxDashboardDto, type WardTaxHouseholdDto } from '@/core/api';
import { colors, fonts, radius, shadow, sign, tabular, text } from '@/theme';
import { formatVnd } from '@/utils/format';
import { CardTitle, Disclaimer, TaxCard } from '../components/TaxParts';
import { GROUP_LABEL, HOUSEHOLD_STATUS_LABEL, HOUSEHOLD_STATUS_TONE, REFERRAL_STATUS_LABEL, REFERRAL_STATUS_TONE, SEGMENT_LABEL, currentTaxYear, formatCompactVnd, formatDay, formatMoment, formatMomentDay } from '../tax-format';
import { useDismissTaxReferral, useRefreshTaxReferrals, useReportTaxReferral, useSendTaxAnnouncement, useTaxAnnouncements, useTaxReferrals, useWardTaxDashboard, useWardTaxHouseholds } from '../useTax';

export type WardTaxTab = 'overview' | 'households' | 'referrals' | 'announcements';

const TABS: { key: WardTaxTab; label: string }[] = [
  { key: 'overview', label: 'Tổng quan' },
  { key: 'households', label: 'Hộ' },
  { key: 'referrals', label: 'Đề nghị' },
  { key: 'announcements', label: 'Thông báo' },
];

// ------------------------------------------------------------------------------ overview

const GROUP_ROWS: { key: keyof TaxGroupCountsDto; label: string; hint: string }[] = [
  { key: 'g1', label: 'Nhóm 1', hint: 'dưới ngưỡng không chịu thuế' },
  { key: 'g2', label: 'Nhóm 2', hint: 'vượt ngưỡng, dưới mức nhóm 3' },
  { key: 'g3', label: 'Nhóm 3', hint: 'doanh thu lớn' },
  { key: 'g4', label: 'Nhóm 4', hint: 'doanh thu rất lớn' },
  { key: 'noRevenue', label: 'Chưa có doanh thu', hint: 'chưa bán hoặc chưa ghi' },
];

function Stat({ label, value, hint, onPress }: { label: string; value: string; hint: string; onPress?: () => void }) {
  const body = (
    <View style={{ flex: 1, minHeight: 104, padding: 14, gap: 4, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      <Text style={[text.footnote, { color: colors.muted }]}>{label}</Text>
      <Text maxFontSizeMultiplier={1.3} style={[sign.price, tabular, { fontSize: 24, lineHeight: 30, color: colors.ink }]}>{value}</Text>
      <Text style={[text.caption, { color: colors.muted }]}>{hint}</Text>
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value}. ${hint}`} style={{ flex: 1 }}>
      {body}
    </Pressable>
  ) : (
    <View accessible accessibilityLabel={`${label}: ${value}. ${hint}`} style={{ flex: 1 }}>
      {body}
    </View>
  );
}

function Overview({ data, onOpen }: { data: WardTaxDashboardDto; onOpen: (tab: WardTaxTab) => void }) {
  const noticeTotal = data.noticeFiled + data.noticeNotFiled;
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Stat label="Hộ kinh doanh" value={String(data.householdCount)} hint={`${data.activeCount} đang hoạt động · ${data.suspendedCount} tạm ngưng · ${data.endedCount} đã ngừng`} onPress={() => onOpen('households')} />
        <Stat label="Đã khai mã số thuế" value={`${data.withTaxCode}/${data.householdCount}`} hint={`${data.withoutTaxCode} hộ chưa khai`} onPress={() => onOpen('households')} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Stat label={`Đã thông báo doanh thu năm ${data.taxYear}`} value={`${data.noticeFiled}/${noticeTotal}`} hint={`Hạn ${formatDay(data.noticeDueDate)}`} onPress={() => onOpen('announcements')} />
        <Stat label="Gần hoặc vượt ngưỡng" value={String(data.nearThresholdCount + data.overThresholdCount)} hint={`${data.nearThresholdCount} gần ngưỡng · ${data.overThresholdCount} đã vượt`} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Stat label="Đề nghị chờ xử lý" value={String(data.pendingReferrals)} hint={`${data.reportedReferrals} đã báo cơ quan thuế`} onPress={() => onOpen('referrals')} />
        <Stat label="Cho phép phường xem doanh thu" value={`${data.sharingRevenue}/${data.householdCount}`} hint="Các hộ còn lại phường không thấy doanh thu" />
      </View>
      <TaxCard>
        <CardTitle icon={{ sf: 'chart.bar.fill', md: 'bar_chart' }}>Phân nhóm theo doanh thu</CardTitle>
        <Text style={[text.footnote, { color: colors.muted }]}>Số hộ mỗi nhóm theo ngưỡng {formatCompactVnd(data.policy.revenueThreshold)}/năm. Chỉ là số tổng hợp, không nêu tên hộ.</Text>
        {GROUP_ROWS.map((row) => {
          const count = data.groups[row.key];
          return (
            <View key={row.key} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={[text.footnote, { flex: 1, color: colors.ink }]}>
                  {row.label} <Text style={{ color: colors.muted }}>· {row.hint}</Text>
                </Text>
                <Text style={[text.footnote, tabular, { fontFamily: fonts.bold, color: colors.ink }]}>{count}</Text>
              </View>
              <View accessible accessibilityRole="image" accessibilityLabel={`${row.label}: ${count} trên ${data.householdCount} hộ`} style={{ height: 8, borderRadius: 4, backgroundColor: colors.sunken, overflow: 'hidden' }}>
                <View style={{ height: '100%', width: data.householdCount > 0 ? `${(count / data.householdCount) * 100}%` : '0%', backgroundColor: colors.primary }} />
              </View>
            </View>
          );
        })}
      </TaxCard>
      <Text style={[text.caption, { color: colors.muted }]}>
        Căn cứ: {data.policy.legalBasis} · phiên bản {data.policy.versionNo}. Phường không thu thuế; danh sách này để hỗ trợ hộ và cung cấp thông tin cho cơ quan thuế.
      </Text>
      <Disclaimer text={data.disclaimer} />
    </>
  );
}

function OverviewTab({ onOpen }: { onOpen: (tab: WardTaxTab) => void }) {
  const dashboard = useWardTaxDashboard();
  if (dashboard.isPending) return <ListSkeleton rows={3} height={104} />;
  if (dashboard.isError || !dashboard.data) return <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />;
  return <Overview data={dashboard.data} onOpen={onOpen} />;
}

// ---------------------------------------------------------------------------- households

type HouseholdFilter = 'ALL' | 'NO_CODE' | 'NOT_FILED' | 'ACTIVE' | 'ENDED';

/** Lower-case and strip Vietnamese marks so “banh mi” finds “Bánh mì”. */
export function fold(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
}

const MATCHES: Record<HouseholdFilter, (h: WardTaxHouseholdDto) => boolean> = {
  ALL: () => true,
  NO_CODE: (h) => !h.hasTaxCode,
  NOT_FILED: (h) => !h.noticeFiled,
  ACTIVE: (h) => h.status === 'ACTIVE',
  ENDED: (h) => h.status === 'ENDED',
};

function HouseholdCard({ h }: { h: WardTaxHouseholdDto }) {
  return (
    <TaxCard style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 15.5, color: colors.ink }}>{h.displayName}</Text>
          <Text style={[text.footnote, { color: colors.muted }]}>
            {h.ownerName}
            {h.phone ? ` · ${h.phone}` : ''}
            {h.slotCodes.length ? ` · Ô ${h.slotCodes.join(', ')}` : ''}
          </Text>
        </View>
        <StatusPill label={HOUSEHOLD_STATUS_LABEL[h.status]} tone={HOUSEHOLD_STATUS_TONE[h.status]} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <StatusPill label={h.hasTaxCode ? `MST ${h.taxCodeMasked}` : 'Chưa khai MST'} tone={h.hasTaxCode ? 'neutral' : 'pending'} />
        <StatusPill label={h.noticeFiled ? 'Đã thông báo năm' : 'Chưa thông báo năm'} tone={h.noticeFiled ? 'ok' : 'neutral'} />
      </View>
      {h.sharesRevenue && h.revenue !== null ? (
        <Text style={[text.callout, tabular, { color: colors.ink }]}>
          Doanh thu năm {formatVnd(h.revenue)}
          {h.group ? ` · ${GROUP_LABEL[h.group]}` : ''}
        </Text>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon sf="lock.fill" md="lock" size={13} color={colors.muted} />
          <Text style={[text.footnote, { color: colors.muted }]}>Hộ không chia sẻ doanh thu</Text>
        </View>
      )}
    </TaxCard>
  );
}

function HouseholdsTab() {
  const households = useWardTaxHouseholds();
  const [filter, setFilter] = useState<HouseholdFilter>('ALL');
  const [search, setSearch] = useState('');
  const rows = useMemo(() => households.data?.households ?? [], [households.data]);
  const visible = useMemo(() => {
    const needle = fold(search.trim());
    return rows.filter((h) => MATCHES[filter](h) && (needle === '' || fold(`${h.displayName} ${h.ownerName} ${h.slotCodes.join(' ')}`).includes(needle)));
  }, [rows, filter, search]);
  if (households.isError) return <ErrorState error={households.error} onRetry={() => void households.refetch()} />;
  const count = (f: HouseholdFilter) => rows.filter(MATCHES[f]).length;
  const filters: { key: HouseholdFilter; label: string }[] = [
    { key: 'ALL', label: `Tất cả (${rows.length})` },
    { key: 'ACTIVE', label: `Đang hoạt động (${count('ACTIVE')})` },
    { key: 'NO_CODE', label: `Chưa có MST (${count('NO_CODE')})` },
    { key: 'NOT_FILED', label: `Chưa thông báo năm (${count('NOT_FILED')})` },
    { key: 'ENDED', label: `Đã ngừng (${count('ENDED')})` },
  ];
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {filters.map((f) => (
          <Chip key={f.key} label={f.label} selected={filter === f.key} accessibilityRole="radio" onPress={() => setFilter(f.key)} />
        ))}
      </ScrollView>
      <View style={{ minHeight: 52, borderRadius: radius.full, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, boxShadow: shadow.card }}>
        <Icon sf="magnifyingglass" md="search" size={18} color={colors.primary} />
        <TextInput value={search} onChangeText={setSearch} placeholder="Tìm theo tên hộ, chủ hộ hoặc ô" placeholderTextColor={colors.muted} accessibilityLabel="Tìm theo tên hộ, chủ hộ hoặc ô" maxLength={60} style={{ flex: 1, minHeight: 46, fontFamily: fonts.medium, fontSize: 16, color: colors.ink }} />
      </View>
      {households.isPending ? (
        <ListSkeleton rows={3} height={120} />
      ) : visible.length === 0 ? (
        <StateView icon={{ sf: 'storefront', md: 'storefront' }} tone="neutral" title="Không có hộ nào khớp bộ lọc" body="Đổi bộ lọc hoặc từ khoá tìm." />
      ) : (
        visible.map((h) => <HouseholdCard key={h.vendorId} h={h} />)
      )}
    </>
  );
}

// ----------------------------------------------------------------------------- referrals

type ReferralFilter = TaxReferralStatus | 'ALL';
type ReferralAction = { kind: 'report' | 'dismiss'; referral: TaxReferralDto };

function ReferralForm({ action, onClose }: { action: ReferralAction; onClose: () => void }) {
  const report = useReportTaxReferral();
  const dismiss = useDismissTaxReferral();
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const reporting = action.kind === 'report';
  const pending = report.isPending || dismiss.isPending;
  const done = (message: string) => ({
    onSuccess: () => {
      showToast(message, 'success');
      onClose();
    },
    onError: (error: unknown) => showToast(errorMessage(error), 'error'),
  });
  const submit = () =>
    reporting
      ? report.mutate({ referralId: action.referral.referralId, reference: reference.trim() || null, note: note.trim() || null }, done('Đã ghi nhận: đã báo cơ quan thuế'))
      : dismiss.mutate({ referralId: action.referral.referralId, reason: reason.trim() }, done('Đã ghi nhận không cần báo'));
  return (
    <View style={{ gap: 10, padding: 12, borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.sunken }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 14.5, color: colors.ink }}>{reporting ? 'Đã báo cho cơ quan thuế' : 'Không cần báo cơ quan thuế'}</Text>
      {reporting ? (
        <>
          <TextField label="Số công văn / tham chiếu" optional value={reference} onChangeText={setReference} maxLength={100} />
          <TextField label="Ghi chú" optional value={note} onChangeText={setNote} maxLength={500} multiline />
        </>
      ) : (
        <TextField label="Lý do không cần báo" value={reason} onChangeText={setReason} maxLength={500} multiline />
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Huỷ" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
        <Button label={reporting ? 'Ghi nhận đã báo' : 'Ghi nhận không cần báo'} variant={reporting ? 'sign' : 'primary'} loading={pending} disabled={!reporting && reason.trim() === ''} onPress={submit} style={{ flex: 1.6 }} />
      </View>
    </View>
  );
}

function ReferralCard({ referral, action, onAct }: { referral: TaxReferralDto; action?: ReferralAction; onAct: (a: ReferralAction | undefined) => void }) {
  const pending = referral.status === 'PENDING';
  return (
    <TaxCard>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 15.5, color: colors.ink }}>{referral.reasonLabel}</Text>
          <Text style={[text.footnote, { color: colors.muted }]}>
            {referral.vendorName ?? 'Chưa xác định chủ hộ'} · phát hiện {formatMomentDay(referral.detectedAt)}
          </Text>
        </View>
        <StatusPill label={REFERRAL_STATUS_LABEL[referral.status]} tone={REFERRAL_STATUS_TONE[referral.status]} />
      </View>
      <Text style={[text.callout, { color: colors.ink }]}>{referral.summary}</Text>
      {!pending ? (
        <Text style={[text.footnote, { color: colors.muted }]}>
          {referral.handledAt ? `Xử lý ${formatMoment(referral.handledAt)}` : ''}
          {referral.handledByName ? ` bởi ${referral.handledByName}` : ' (hệ thống tự đóng)'}
          {referral.authorityReference ? ` · ${referral.authorityReference}` : ''}
          {referral.handlingNote ? ` · ${referral.handlingNote}` : ''}
        </Text>
      ) : action ? (
        <ReferralForm key={action.kind} action={action} onClose={() => onAct(undefined)} />
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Đã báo cơ quan thuế" variant="sign" onPress={() => onAct({ kind: 'report', referral })} style={{ flex: 1.3 }} />
          <Button label="Không cần báo" variant="secondary" onPress={() => onAct({ kind: 'dismiss', referral })} style={{ flex: 1 }} />
        </View>
      )}
    </TaxCard>
  );
}

function ReferralsTab() {
  const [filter, setFilter] = useState<ReferralFilter>('PENDING');
  const referrals = useTaxReferrals(filter === 'ALL' ? undefined : filter);
  const refresh = useRefreshTaxReferrals();
  const [action, setAction] = useState<ReferralAction>();
  const rows = referrals.data ?? [];
  const lookForNew = () =>
    refresh.mutate(undefined, {
      onSuccess: (r) =>
        showToast(r.created > 0 ? `Tìm thấy ${r.created} trường hợp mới` : r.autoClosed > 0 ? `Không có trường hợp mới; ${r.autoClosed} trường hợp đã tự đóng vì hộ đã khai mã số thuế` : 'Không có trường hợp mới'),
      onError: (error) => showToast(errorMessage(error), 'error'),
    });
  const filters: { key: ReferralFilter; label: string }[] = [
    { key: 'PENDING', label: 'Chờ xử lý' },
    { key: 'REPORTED', label: 'Đã báo' },
    { key: 'DISMISSED', label: 'Không cần báo' },
    { key: 'ALL', label: 'Tất cả' },
  ];
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {filters.map((f) => (
          <Chip key={f.key} label={f.label} selected={filter === f.key} accessibilityRole="radio" onPress={() => setFilter(f.key)} />
        ))}
      </ScrollView>
      <Button label="Tìm trường hợp mới" variant="secondary" icon={{ sf: 'magnifyingglass', md: 'search' }} loading={refresh.isPending} onPress={lookForNew} />
      <Text style={[text.footnote, { color: colors.muted }]}>
        Hệ thống tự rà soát biên bản, kiểm tra thực địa, đổi địa điểm, hợp đồng kết thúc và hộ mới mỗi ngày. Phường quyết định có báo cơ quan thuế hay không và ghi lại tại đây.
      </Text>
      {referrals.isPending ? (
        <ListSkeleton rows={2} height={150} />
      ) : referrals.isError ? (
        <ErrorState error={referrals.error} onRetry={() => void referrals.refetch()} />
      ) : rows.length === 0 ? (
        <StateView icon={{ sf: 'checkmark.circle', md: 'check_circle' }} tone="neutral" title={filter === 'PENDING' ? 'Không có trường hợp nào chờ xử lý' : 'Chưa có trường hợp nào'} body="Bấm “Tìm trường hợp mới” để rà soát lại." />
      ) : (
        rows.map((r) => <ReferralCard key={r.referralId} referral={r} action={action?.referral.referralId === r.referralId ? action : undefined} onAct={setAction} />)
      )}
    </>
  );
}

// -------------------------------------------------------------------------- announcements

const TEMPLATES: { segment: TaxAnnouncementSegment; title: string; body: string }[] = [
  {
    segment: 'NOT_FILED',
    title: 'Nhắc thông báo doanh thu năm',
    body: 'Phường nhắc các hộ kinh doanh thông báo doanh thu thực tế của năm cho cơ quan thuế đúng hạn. Sau khi nộp, hộ xác nhận trong mục Thuế & doanh thu trên StreetBiz.',
  },
  {
    segment: 'NO_TAX_CODE',
    title: 'Khai mã số thuế của hộ',
    body: 'Các hộ chưa khai mã số thuế vui lòng cập nhật trong mục Thuế & doanh thu để phường hỗ trợ hướng dẫn khi cần.',
  },
];

function AnnouncementsTab() {
  const history = useTaxAnnouncements();
  const send = useSendTaxAnnouncement();
  const [segment, setSegment] = useState<TaxAnnouncementSegment>('NOT_FILED');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [confirming, setConfirming] = useState(false);
  const valid = title.trim() !== '' && body.trim() !== '';
  const submit = () =>
    send.mutate(
      { segment, taxYear: currentTaxYear(), title: title.trim(), body: body.trim() },
      {
        onSuccess: (sent) => {
          showToast(`Đã gửi cho ${sent.recipientCount} hộ`, 'success');
          setTitle('');
          setBody('');
          setConfirming(false);
        },
        onError: (error) => {
          setConfirming(false);
          showToast(errorMessage(error), 'error');
        },
      },
    );
  return (
    <>
      <TaxCard style={{ gap: 14 }}>
        <CardTitle icon={{ sf: 'paperplane.fill', md: 'send' }}>Gửi thông báo cho hộ kinh doanh</CardTitle>
        <Text style={[text.footnote, { color: colors.muted }]}>Hộ nhận thông báo trong ứng dụng StreetBiz.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {TEMPLATES.map((t) => (
            <Chip
              key={t.segment}
              label={`Mẫu: ${t.title}`}
              onPress={() => {
                setSegment(t.segment);
                setTitle(t.title);
                setBody(t.body);
              }}
            />
          ))}
        </View>
        <View style={{ gap: 8 }}>
          <Text style={[text.subhead, { color: colors.ink }]}>Gửi cho</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(Object.keys(SEGMENT_LABEL) as TaxAnnouncementSegment[]).map((s) => (
              <Chip key={s} label={SEGMENT_LABEL[s]} selected={segment === s} accessibilityRole="radio" onPress={() => setSegment(s)} />
            ))}
          </View>
        </View>
        <TextField label="Tiêu đề" value={title} onChangeText={setTitle} maxLength={150} />
        <TextField label="Nội dung" value={body} onChangeText={setBody} maxLength={800} multiline />
        {confirming ? (
          <View style={{ gap: 10, padding: 12, borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.sunken }}>
            <Text style={[text.callout, { color: colors.ink }]}>
              Gửi “{title.trim()}” cho {SEGMENT_LABEL[segment].toLowerCase()}? Không thể thu hồi sau khi gửi.
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label="Huỷ" variant="secondary" onPress={() => setConfirming(false)} style={{ flex: 1 }} />
              <Button label="Gửi" loading={send.isPending} onPress={submit} style={{ flex: 1.4 }} />
            </View>
          </View>
        ) : (
          <Button label="Gửi thông báo" disabled={!valid} onPress={() => setConfirming(true)} />
        )}
      </TaxCard>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 18, color: colors.ink }}>
        Đã gửi
      </Text>
      {history.isPending ? (
        <ListSkeleton rows={2} height={110} />
      ) : history.isError ? (
        <ErrorState error={history.error} onRetry={() => void history.refetch()} />
      ) : (history.data ?? []).length === 0 ? (
        <StateView icon={{ sf: 'paperplane', md: 'send' }} tone="neutral" title="Phường chưa gửi thông báo thuế nào" body="Thông báo đã gửi sẽ hiện ở đây." />
      ) : (
        (history.data ?? []).map((item) => (
          <TaxCard key={item.announcementId} style={{ gap: 6 }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 15.5, color: colors.ink }}>{item.title}</Text>
            <Text style={[text.footnote, { color: colors.muted }]}>
              {SEGMENT_LABEL[item.segment]} · {item.recipientCount} hộ · {formatMoment(item.createdAt)}
              {item.createdByName ? ` · ${item.createdByName}` : ''}
            </Text>
            <Text style={[text.callout, { color: colors.ink }]}>{item.body}</Text>
          </TaxCard>
        ))
      )}
    </>
  );
}

/**
 * Thuế hộ kinh doanh (ward): how its households stand, the list it keeps for the tax office, the
 * cases to pass on, and reminders to households. The ward collects no tax and sees revenue only
 * with the household's consent.
 */
export function WardTaxScreen() {
  const [tab, setTab] = useState<WardTaxTab>('overview');
  const [exporting, setExporting] = useState(false);
  const exportWorkbook = async () => {
    setExporting(true);
    const year = currentTaxYear();
    await shareProtectedFile(`/ward/tax/export?year=${year}`, `ho-kinh-doanh-thue-${year}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    setExporting(false);
  };
  return (
    <Screen gap={14}>
      <Stack.Screen options={{ title: 'Thuế hộ kinh doanh' }} />
      <Text style={[text.footnote, { color: colors.muted }]}>Phường hỗ trợ hộ và cung cấp thông tin cho cơ quan thuế. Phường không thu thuế.</Text>
      <Segments<WardTaxTab> value={tab} onChange={setTab} options={TABS} />
      {tab === 'overview' ? <OverviewTab onOpen={setTab} /> : null}
      {tab === 'households' ? <HouseholdsTab /> : null}
      {tab === 'referrals' ? <ReferralsTab /> : null}
      {tab === 'announcements' ? <AnnouncementsTab /> : null}
      <Button label="Xuất danh sách cho cơ quan thuế (Excel)" variant="secondary" icon={{ sf: 'tablecells', md: 'table_view' }} loading={exporting} onPress={() => void exportWorkbook()} />
    </Screen>
  );
}
