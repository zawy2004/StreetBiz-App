import { router, Stack, type Href } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { showToast } from '@/components/feedback/Toast';
import { DateField } from '@/components/forms/DateField';
import { useFilePicker } from '@/components/forms/FileSourceSheet';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage, type TaxPeriodDto } from '@/core/api';
import { vendorRegistrationApi } from '@/core/api/vendor-registration-api';
import { colors, fonts, radius, tabular, text } from '@/theme';
import { formatVnd } from '@/utils/format';
import { CardTitle, Disclaimer, MoneyField, TaxCard, YearTabs } from '../components/TaxParts';
import { FIRST_TAX_YEAR, PERIOD_STATUS_LABEL, PERIOD_STATUS_TONE, currentTaxYear, formatDay, parseDigits, todayIso } from '../tax-format';
import { useConfirmTaxFiling, useRetractTaxFiling, useTaxDeclarations } from '../useTax';

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

const localDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1);
};

function FilingForm({ period, year, onClose }: { period: TaxPeriodDto; year: number; onClose: () => void }) {
  const confirm = useConfirmTaxFiling();
  const picker = useFilePicker();
  const existing = period.filing;
  const [declared, setDeclared] = useState(String(existing?.revenueDeclared ?? period.systemRevenue ?? ''));
  const [filedOn, setFiledOn] = useState(existing?.filedOn ?? todayIso());
  const [reference, setReference] = useState(existing?.authorityReference ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [receiptUrl, setReceiptUrl] = useState<string | null>(existing?.receiptUrl ?? null);
  const [receiptName, setReceiptName] = useState<string | null>(existing?.receiptUrl ? 'Biên nhận đã đính kèm' : null);
  const [uploading, setUploading] = useState(false);

  const pick = async () => {
    const file = await picker.pick('Biên nhận của cơ quan thuế', true);
    if (!file) return;
    if (file.size != null && file.size > MAX_RECEIPT_BYTES) {
      showToast('Tệp tối đa 5 MB.', 'error');
      return;
    }
    setUploading(true);
    try {
      const uploaded = await vendorRegistrationApi.uploadEvidenceFile(file);
      setReceiptUrl(uploaded.fileUrl);
      setReceiptName(file.name);
    } catch (error) {
      showToast(errorMessage(error), 'error');
    } finally {
      setUploading(false);
    }
  };
  const submit = () =>
    confirm.mutate(
      {
        year,
        periodType: period.periodType,
        periodNo: period.periodNo,
        request: { revenueDeclared: parseDigits(declared), filedOn, authorityReference: reference.trim() || null, receiptUrl, note: note.trim() || null },
      },
      {
        onSuccess: () => {
          showToast('Đã ghi nhận bạn đã nộp kỳ này', 'success');
          onClose();
        },
        onError: (error) => showToast(errorMessage(error), 'error'),
      },
    );

  return (
    <TaxCard style={{ gap: 14, borderWidth: 2, borderColor: colors.cta }}>
      <CardTitle>{existing ? `Sửa xác nhận · ${period.label}` : `Xác nhận đã nộp · ${period.label}`}</CardTitle>
      <Text style={[text.footnote, { color: colors.muted }]}>Chỉ điền sau khi bạn đã nộp trên cổng của cơ quan thuế. StreetBiz không gửi gì đến cơ quan thuế.</Text>
      <MoneyField label="Doanh thu bạn đã khai (đồng)" value={declared} onChange={setDeclared} hint={`StreetBiz ghi nhận ${formatVnd(period.systemRevenue)} trong kỳ này.`} />
      <DateField label="Ngày nộp" value={filedOn} onChange={setFiledOn} minimumDate={localDay(`${FIRST_TAX_YEAR}-01-01`)} maximumDate={localDay(todayIso())} />
      <TextField label="Mã biên nhận / số tham chiếu" optional value={reference} onChangeText={setReference} maxLength={100} />
      <View style={{ gap: 6 }}>
        <Text style={[text.subhead, { color: colors.ink }]}>Ảnh hoặc PDF biên nhận (không bắt buộc)</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Button label={uploading ? 'Đang tải lên…' : receiptUrl ? 'Đổi tệp' : 'Chọn tệp'} variant="secondary" loading={uploading} onPress={() => void pick()} />
          {receiptName ? <Text numberOfLines={1} style={[text.footnote, { flexShrink: 1, color: colors.muted }]}>{receiptName}</Text> : null}
          {receiptUrl ? (
            <Pressable
              onPress={() => {
                setReceiptUrl(null);
                setReceiptName(null);
              }}
              accessibilityRole="button"
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.muted, textDecorationLine: 'underline' }}>Bỏ tệp</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <TextField label="Ghi chú" optional value={note} onChangeText={setNote} maxLength={500} multiline />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Huỷ" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
        <Button label={existing ? 'Lưu thay đổi' : 'Xác nhận đã nộp'} loading={confirm.isPending} disabled={uploading || filedOn === ''} onPress={submit} style={{ flex: 1.6 }} />
      </View>
      {picker.sheet}
    </TaxCard>
  );
}

function PeriodCard({ period, onFile, onRetract }: { period: TaxPeriodDto; onFile: (p: TaxPeriodDto) => void; onRetract: (p: TaxPeriodDto) => void }) {
  const filing = period.filing;
  return (
    <TaxCard>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: fonts.heavy, fontSize: 16.5, color: colors.ink }}>{period.label}</Text>
          <Text style={[text.footnote, tabular, { color: colors.muted }]}>
            {formatDay(period.start)} – {formatDay(period.end)} · hạn {formatDay(period.dueDate)}
          </Text>
        </View>
        <StatusPill label={PERIOD_STATUS_LABEL[period.status]} tone={PERIOD_STATUS_TONE[period.status]} />
      </View>
      <Text style={[text.callout, { color: colors.ink }]}>StreetBiz ghi nhận {formatVnd(period.systemRevenue)} trong kỳ.</Text>
      {filing ? (
        <View style={{ gap: 4, padding: 12, borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.sunken }}>
          <Text style={[text.footnote, { color: colors.ink }]}>
            Bạn xác nhận đã nộp ngày {formatDay(filing.filedOn)}, khai {formatVnd(filing.revenueDeclared)}
            {filing.revenueDeclared !== filing.revenueSystem ? ` (StreetBiz tính ${formatVnd(filing.revenueSystem)} lúc xác nhận)` : ''}.
          </Text>
          {filing.authorityReference ? <Text style={[text.footnote, { color: colors.muted }]}>Biên nhận: {filing.authorityReference}</Text> : null}
          {filing.note ? <Text style={[text.footnote, { color: colors.muted }]}>{filing.note}</Text> : null}
          {filing.receiptUrl ? (
            <Pressable onPress={() => void shareProtectedFile(filing.receiptUrl!, `bien-nhan-${period.periodType.toLowerCase()}-${period.periodNo}`)} accessibilityRole="button" style={{ minHeight: 40, justifyContent: 'center' }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.primary }}>Mở biên nhận đã đính kèm</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {filing ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Sửa" variant="secondary" onPress={() => onFile(period)} style={{ flex: 1 }} />
          <Button label="Gỡ xác nhận" variant="secondary" onPress={() => onRetract(period)} style={{ flex: 1 }} />
        </View>
      ) : period.canFile ? (
        <Button label="Xác nhận đã nộp" onPress={() => onFile(period)} />
      ) : null}
    </TaxCard>
  );
}

/**
 * Thông báo & kê khai: the yearly revenue notice and the four quarters. A household files with the
 * tax office itself; here it only confirms that it did (and may keep the receipt), which stops the
 * reminders and tells its ward the notice is done.
 */
export function TaxFilingsScreen() {
  const [year, setYear] = useState(currentTaxYear());
  const declarations = useTaxDeclarations(year);
  const retract = useRetractTaxFiling();
  const [filing, setFiling] = useState<TaxPeriodDto>();
  const data = declarations.data;
  const askRetract = (period: TaxPeriodDto) =>
    Alert.alert('Gỡ xác nhận đã nộp?', `${period.label} sẽ trở lại trạng thái chưa nộp và StreetBiz có thể nhắc lại. Việc này không ảnh hưởng gì đến hồ sơ bạn đã nộp cho cơ quan thuế.`, [
      { text: 'Quay lại', style: 'cancel' },
      {
        text: 'Gỡ xác nhận',
        style: 'destructive',
        onPress: () =>
          retract.mutate(
            { year, periodType: period.periodType, periodNo: period.periodNo },
            { onSuccess: () => showToast('Đã gỡ xác nhận'), onError: (error) => showToast(errorMessage(error), 'error') },
          ),
      },
    ]);

  return (
    <Screen gap={14} onRefresh={() => void declarations.refetch()} refreshing={declarations.isRefetching}>
      <Stack.Screen options={{ title: 'Thông báo & kê khai' }} />
      <Text style={[text.footnote, { color: colors.muted }]}>Các kỳ cần làm với cơ quan thuế và xác nhận bạn đã nộp.</Text>
      <Pressable onPress={() => router.push('/vendor/finance/tax/guide' as Href)} accessibilityRole="button" style={{ minHeight: 40, justifyContent: 'center' }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 14.5, color: colors.primary }}>Chưa biết khai thế nào? Xem số liệu và các bước</Text>
      </Pressable>
      <YearTabs year={year} onChange={setYear} />
      {declarations.isPending ? (
        <ListSkeleton rows={3} height={150} />
      ) : declarations.isError || !data ? (
        <ErrorState error={declarations.error} onRetry={() => void declarations.refetch()} />
      ) : (
        <>
          {data.periods.map((period) =>
            filing && filing.periodType === period.periodType && filing.periodNo === period.periodNo ? (
              <FilingForm key={`form-${period.periodType}-${period.periodNo}`} period={period} year={year} onClose={() => setFiling(undefined)} />
            ) : (
              <PeriodCard key={`${period.periodType}-${period.periodNo}`} period={period} onFile={setFiling} onRetract={askRetract} />
            ),
          )}
          <Disclaimer text={data.disclaimer} />
        </>
      )}
    </Screen>
  );
}
