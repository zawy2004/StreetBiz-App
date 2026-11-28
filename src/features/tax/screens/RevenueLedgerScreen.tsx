import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Segments } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { Banner } from '@/components/feedback/Banner';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { StateView } from '@/components/feedback/StateView';
import { showToast } from '@/components/feedback/Toast';
import { DateField } from '@/components/forms/DateField';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage, type RevenueChannel, type RevenueDayDto, type RevenueEntryDto } from '@/core/api';
import { colors, fonts, sign, tabular, text } from '@/theme';
import { formatVnd } from '@/utils/format';
import { CardTitle, MoneyField, TaxCard } from '../components/TaxParts';
import { CHANNEL_LABEL, CHANNEL_OPTIONS, FIRST_TAX_YEAR, formatDay, parseDigits, todayIso } from '../tax-format';
import { useAddRevenueEntry, useRevenueLedger, useVoidRevenueEntry } from '../useTax';

export const MAX_ENTRY = 10_000_000_000;

export const monthLabel = (year: number, month: number) => `Tháng ${month}/${year}`;

/** Moves a (year, month) pair by whole months. */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** "YYYY-MM-DD" → that day at local midnight (the date picker's bounds). */
const localDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1);
};

function EntryRow({ entry, onVoid }: { entry: RevenueEntryDto; onVoid: (entry: RevenueEntryDto) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.separator }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[text.callout, tabular, { fontFamily: fonts.bold, color: entry.voided ? colors.muted : colors.ink, textDecorationLine: entry.voided ? 'line-through' : 'none' }]}>{formatVnd(entry.amount)}</Text>
        <Text style={[text.footnote, { color: colors.muted }]}>
          {CHANNEL_LABEL[entry.channel]}
          {entry.note ? ` · ${entry.note}` : ''}
        </Text>
        {entry.voided ? <Text style={[text.footnote, { color: colors.onDanger }]}>Đã huỷ{entry.voidReason ? `: ${entry.voidReason}` : ''} · không tính vào doanh thu</Text> : null}
      </View>
      {entry.voided ? (
        <StatusPill label="Đã huỷ" tone="neutral" />
      ) : (
        <Pressable onPress={() => onVoid(entry)} accessibilityRole="button" accessibilityLabel={`Huỷ khoản ${formatVnd(entry.amount)}`} hitSlop={6} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.sunken : 'transparent' })}>
          <Icon sf="trash" md="delete" size={18} color={colors.muted} />
        </Pressable>
      )}
    </View>
  );
}

function DayCard({ day, onVoid }: { day: RevenueDayDto; onVoid: (entry: RevenueEntryDto) => void }) {
  return (
    <TaxCard style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
        <Text style={{ fontFamily: fonts.heavy, fontSize: 16, color: colors.ink }}>{formatDay(day.date)}</Text>
        <Text style={[sign.price, tabular, { color: colors.ink }]}>{formatVnd(day.total)}</Text>
      </View>
      {day.onlineOrders > 0 ? (
        <Text style={[text.footnote, tabular, { color: colors.muted }]}>
          {day.onlineOrders} đơn StreetBiz đã hoàn tất · {formatVnd(day.online)}
        </Text>
      ) : null}
      {day.entries.map((entry) => (
        <EntryRow key={entry.entryId} entry={entry} onVoid={onVoid} />
      ))}
    </TaxCard>
  );
}

function AddEntryForm({ defaultDate, onDone }: { defaultDate: string; onDone: () => void }) {
  const add = useAddRevenueEntry();
  const [date, setDate] = useState(defaultDate);
  const [amount, setAmount] = useState('');
  const [channel, setChannel] = useState<RevenueChannel>('CASH');
  const [note, setNote] = useState('');
  const value = parseDigits(amount);
  const amountError = amount !== '' && value > MAX_ENTRY ? 'Một lần ghi tối đa 10 tỷ đồng.' : undefined;
  const valid = value > 0 && value <= MAX_ENTRY && date !== '';
  const submit = () =>
    add.mutate(
      { date, amount: value, channel, note: note.trim() || null },
      {
        onSuccess: () => {
          showToast('Đã ghi vào sổ doanh thu', 'success');
          onDone();
        },
        onError: (error) => showToast(errorMessage(error), 'error'),
      },
    );
  return (
    <TaxCard style={{ gap: 14, borderWidth: 2, borderColor: colors.cta }}>
      <CardTitle icon={{ sf: 'plus.circle.fill', md: 'add_circle' }}>Ghi doanh thu bán trực tiếp</CardTitle>
      <Text style={[text.footnote, { color: colors.muted }]}>Ghi tiền bán tại chỗ hoặc chuyển khoản vào tài khoản của hộ. Đơn đặt qua StreetBiz đã được ghi tự động, đừng ghi lại.</Text>
      <DateField label="Ngày bán" value={date} onChange={setDate} minimumDate={localDay(`${FIRST_TAX_YEAR}-01-01`)} maximumDate={localDay(todayIso())} />
      <MoneyField label="Số tiền (đồng)" value={amount} onChange={setAmount} error={amountError} hint="Ví dụ: 2.500.000" />
      <View style={{ gap: 8 }}>
        <Text style={[text.subhead, { color: colors.ink }]}>Hình thức nhận tiền</Text>
        <Segments<RevenueChannel> value={channel} onChange={setChannel} options={CHANNEL_OPTIONS.map((o) => ({ key: o.value, label: o.label }))} />
      </View>
      <TextField label="Ghi chú" optional value={note} onChangeText={setNote} maxLength={300} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Huỷ" variant="secondary" onPress={onDone} style={{ flex: 1 }} />
        <Button label="Ghi vào sổ" loading={add.isPending} disabled={!valid} onPress={submit} style={{ flex: 1.6 }} />
      </View>
    </TaxCard>
  );
}

/**
 * Sổ doanh thu for one month: StreetBiz orders (counted automatically, net of refunds) and the sales
 * the household records itself. A wrong entry is voided, not deleted, so the book keeps its history.
 */
export function RevenueLedgerScreen({ now = new Date() }: { now?: Date }) {
  const [period, setPeriod] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const [adding, setAdding] = useState(false);
  const [voiding, setVoiding] = useState<RevenueEntryDto>();
  const [reason, setReason] = useState('');
  const [exporting, setExporting] = useState(false);
  const ledger = useRevenueLedger(period.year, period.month);
  const voidEntry = useVoidRevenueEntry();
  const data = ledger.data;
  const thisMonth = period.year === now.getFullYear() && period.month === now.getMonth() + 1;
  const canGoBack = period.year * 12 + period.month > FIRST_TAX_YEAR * 12 + 1;
  const defaultDate = thisMonth ? todayIso(now) : `${period.year}-${String(period.month).padStart(2, '0')}-01`;

  const confirmVoid = () => {
    if (!voiding) return;
    voidEntry.mutate(
      { entryId: voiding.entryId, reason: reason.trim() || null },
      {
        onSuccess: () => {
          showToast('Đã huỷ khoản này');
          setVoiding(undefined);
          setReason('');
        },
        onError: (error) => showToast(errorMessage(error), 'error'),
      },
    );
  };
  const exportBook = async () => {
    setExporting(true);
    await shareProtectedFile(`/vendor/tax/revenue-book/export?year=${period.year}`, `so-doanh-thu-${period.year}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    setExporting(false);
  };

  return (
    <Screen
      gap={14}
      onRefresh={() => void ledger.refetch()}
      refreshing={ledger.isRefetching}
      footer={adding ? undefined : <Button label="Ghi doanh thu" size={56} icon={{ sf: 'plus', md: 'add' }} onPress={() => setAdding(true)} />}
    >
      <Stack.Screen options={{ title: 'Sổ doanh thu' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <MonthButton label="Tháng trước" icon={{ sf: 'chevron.left', md: 'chevron_left' }} disabled={!canGoBack} onPress={() => setPeriod((p) => shiftMonth(p.year, p.month, -1))} />
        <Text accessibilityLiveRegion="polite" style={{ flex: 1, textAlign: 'center', fontFamily: fonts.heavy, fontSize: 18, color: colors.ink }}>
          {monthLabel(period.year, period.month)}
        </Text>
        <MonthButton label="Tháng sau" icon={{ sf: 'chevron.right', md: 'chevron_right' }} disabled={thisMonth} onPress={() => setPeriod((p) => shiftMonth(p.year, p.month, 1))} />
      </View>
      {adding ? <AddEntryForm key={defaultDate} defaultDate={defaultDate} onDone={() => setAdding(false)} /> : null}
      {voiding ? (
        <TaxCard style={{ gap: 12, borderWidth: 2, borderColor: colors.danger }}>
          <CardTitle>Huỷ khoản doanh thu này?</CardTitle>
          <Text style={[text.footnote, { color: colors.ink }]}>
            {formatVnd(voiding.amount)} ngày {formatDay(voiding.date)} sẽ không còn được tính, nhưng vẫn nằm trong sổ (gạch ngang) để đối chiếu.
          </Text>
          <TextField label="Lý do" optional value={reason} onChangeText={setReason} maxLength={300} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label="Giữ lại"
              variant="secondary"
              onPress={() => {
                setVoiding(undefined);
                setReason('');
              }}
              style={{ flex: 1 }}
            />
            <Button label="Huỷ khoản này" variant="danger" loading={voidEntry.isPending} onPress={confirmVoid} style={{ flex: 1.4 }} />
          </View>
        </TaxCard>
      ) : null}
      {ledger.isPending ? (
        <ListSkeleton rows={3} height={110} />
      ) : ledger.isError || !data ? (
        <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />
      ) : (
        <>
          <TaxCard>
            <Text style={[text.footnote, { color: colors.muted }]}>Doanh thu {monthLabel(data.year, data.month).toLowerCase()}</Text>
            <Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1} style={[sign.figure, tabular, { color: colors.ink }]}>
              {formatVnd(data.totals.total)}
            </Text>
            <View style={{ flexDirection: 'row', gap: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.separator }}>
              <View style={{ flex: 1 }}>
                <Text style={[text.caption, { color: colors.muted }]}>Đơn hàng StreetBiz</Text>
                <Text style={[text.callout, tabular, { fontFamily: fonts.bold, color: colors.ink }]}>{formatVnd(data.totals.online)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[text.caption, { color: colors.muted }]}>Bán trực tiếp</Text>
                <Text style={[text.callout, tabular, { fontFamily: fonts.bold, color: colors.ink }]}>{formatVnd(data.totals.recorded)}</Text>
              </View>
            </View>
          </TaxCard>
          {data.days.length === 0 ? (
            <StateView icon={{ sf: 'book.closed', md: 'menu_book' }} tone="neutral" title="Tháng này chưa có doanh thu" body="Đơn hàng hoàn tất sẽ tự vào sổ. Tiền bán trực tiếp bạn ghi bằng nút “Ghi doanh thu”." />
          ) : (
            data.days.map((day) => <DayCard key={day.date} day={day} onVoid={setVoiding} />)
          )}
          <Button label="Tải sổ cả năm (Excel)" variant="secondary" icon={{ sf: 'tablecells', md: 'table_view' }} loading={exporting} onPress={() => void exportBook()} />
          <Banner tone="neutral">Sổ chỉ để bạn đối chiếu. StreetBiz không gửi số liệu này cho cơ quan thuế.</Banner>
        </>
      )}
    </Screen>
  );
}

function MonthButton({ label, icon, disabled, onPress }: { label: string; icon: { sf: string; md: string }; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.brandTint : colors.card, opacity: disabled ? 0.4 : 1 })}>
      <Icon sf={icon.sf} md={icon.md} size={16} color={colors.primary} />
    </Pressable>
  );
}
