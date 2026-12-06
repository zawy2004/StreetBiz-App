import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { KeyValueList, Segments } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { Chip } from '@/components/common/Chip';
import { Icon } from '@/components/common/Icon';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { Banner } from '@/components/feedback/Banner';
import { Skeleton } from '@/components/feedback/Skeleton';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { StateView } from '@/components/feedback/StateView';
import { showToast } from '@/components/feedback/Toast';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { StatusPill } from '@/components/status/StatusPill';
import { errorMessage, wardReportApi, type WardReceiptDto } from '@/core/api';
import { pickFile } from '@/services/upload/pick-file';
import { colors, fonts, radius, shadow, sign, tabular, text, type StatusTone } from '@/theme';
import { formatVietnamDate, formatVietnamDateTime, formatVnd } from '@/utils/format';
import { periodOf, PRESETS, type Preset } from '../report-period';
import { filterReceipts, methodLabel, methodOptions, receiptState, receiptTotals, referenceLabel, shiftMonth, type ReceiptKindFilter } from '../receipt-view';
import { TREASURY_TEMPLATE_PATH, wardFinanceApi, type TreasuryImportSummary, type TreasuryLine, type TreasuryMatchResult } from '../ward-finance-api';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function Card({ children }: { children: React.ReactNode }) {
  return <View style={{ padding: 16, gap: 12, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>{children}</View>;
}

function CardTitle({ icon, title, right }: { icon: { sf: string; md: string }; title: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.signTint, alignItems: 'center', justifyContent: 'center' }}>
        <Icon sf={icon.sf} md={icon.md} size={19} color={colors.sign} />
      </View>
      <Text accessibilityRole="header" style={{ flex: 1, fontFamily: fonts.heavy, fontSize: 17, lineHeight: 22, color: colors.ink }}>
        {title}
      </Text>
      {right}
    </View>
  );
}

export const TREASURY_RESULT: Record<TreasuryMatchResult, { label: string; tone: StatusTone }> = {
  RECEIPT_ACCEPTED: { label: 'Đã ghi nhận biên lai', tone: 'ok' },
  RECEIPT_CONFIRMED: { label: 'Kho bạc xác nhận', tone: 'ok' },
  PAID_WITHOUT_RECEIPT: { label: 'Đã nộp, hộ chưa gửi biên lai', tone: 'ok' },
  ALREADY_CHECKED: { label: 'Đã đối chiếu trước đó', tone: 'neutral' },
  AMOUNT_MISMATCH: { label: 'Thiếu tiền', tone: 'danger' },
  NOT_FOUND: { label: 'Không khớp khoản phạt nào', tone: 'danger' },
};

const TREASURY_KEY = ['ward', 'finance', 'treasury-account'] as const;
const STATEMENTS_KEY = ['ward', 'finance', 'treasury-statements'] as const;

/**
 * Kho bạc Nhà nước (as the web's TreasuryPanel): the account the ward's sanction decisions name,
 * and the Treasury's own list of collected fines. A household's receipt is only a claim; the list
 * is the proof. Importing it (.xlsx) matches each line to a fine by the Treasury document number,
 * then by the decision number, accepts the receipts it confirms, and lists what does not match.
 */
export function WardTreasuryScreen() {
  const cache = useQueryClient();
  const account = useQuery({ queryKey: TREASURY_KEY, queryFn: wardFinanceApi.treasuryAccount });
  const imports = useQuery({ queryKey: STATEMENTS_KEY, queryFn: wardFinanceApi.treasuryStatements });
  const [editing, setEditing] = useState(false);
  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [bank, setBank] = useState('');
  const [result, setResult] = useState<TreasuryImportSummary | null>(null);
  const [openImport, setOpenImport] = useState<number | null>(null);
  const refresh = () => cache.invalidateQueries({ queryKey: ['ward', 'finance'] });

  const save = useMutation({
    mutationFn: () => wardFinanceApi.saveTreasuryAccount({ accountNumber: number.trim(), accountName: name.trim(), bankName: bank.trim() || null }),
    onSuccess: async () => {
      showToast('Đã lưu tài khoản Kho bạc. Các quyết định xử phạt từ nay ghi tài khoản này.');
      setEditing(false);
      await refresh();
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
  });
  const upload = useMutation({
    mutationFn: async () => {
      const file = await pickFile('document', { documentTypes: [XLSX] });
      if (!file) return null;
      if (!/\.xlsx$/i.test(file.name) && file.type !== XLSX) throw new Error('Chọn tệp Excel (.xlsx) Kho bạc gửi phường.');
      return wardFinanceApi.importTreasuryStatement(file);
    },
    onSuccess: async (summary) => {
      if (!summary) return;
      setResult(summary);
      showToast(`Đã nhập ${summary.lineCount} dòng từ bảng kê.`);
      await refresh();
    },
    onError: (e) => showToast(errorMessage(e), 'error'),
  });

  const acc = account.data;
  const hasAccount = Boolean(acc?.accountNumber);
  const unchecked = imports.data?.uncheckedAcceptedCount ?? 0;

  return (
    <Screen onRefresh={() => void Promise.all([account.refetch(), imports.refetch()])} refreshing={account.isRefetching}>
      <Stack.Screen options={{ title: 'Kho bạc Nhà nước' }} />
      <Text style={[text.callout, { color: colors.muted }]}>Tài khoản thu tiền phạt ghi trên quyết định, và bảng kê các khoản Kho bạc đã thu để đối chiếu với biên lai của hộ.</Text>

      {account.isPending ? (
        <Skeleton height={190} radius={radius.card} />
      ) : account.isError || !acc ? (
        <ErrorState error={account.error} onRetry={() => void account.refetch()} />
      ) : (
        <Card>
          <CardTitle icon={{ sf: 'building.columns.fill', md: 'account_balance' }} title="Tài khoản trên quyết định xử phạt" right={<StatusPill label={hasAccount ? 'Đã khai' : 'Chưa khai'} tone={hasAccount ? 'ok' : 'danger'} />} />
          {hasAccount ? (
            <KeyValueList rows={[{ label: 'Số tài khoản', value: acc.accountNumber ?? '' }, { label: 'Đơn vị', value: acc.accountName ?? '' }, acc.bankName ? { label: 'Ngân hàng', value: acc.bankName } : null]} />
          ) : (
            <Text style={[text.body, { color: colors.ink }]}>Chưa khai tài khoản. Hộ sẽ phải tự đọc quyết định giấy để biết nộp vào đâu.</Text>
          )}
          {editing ? (
            <View style={{ gap: 12, padding: 12, borderRadius: radius.control, backgroundColor: colors.sunken }}>
              <TextField label="Số tài khoản thu ngân sách" value={number} onChangeText={setNumber} maxLength={50} keyboardType="number-pad" />
              <TextField label="Tên đơn vị Kho bạc" value={name} onChangeText={setName} maxLength={150} placeholder="Kho bạc Nhà nước khu vực …" />
              <TextField label="Ngân hàng (nếu nộp chuyển khoản)" optional value={bank} onChangeText={setBank} maxLength={150} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button label="Huỷ" variant="secondary" onPress={() => setEditing(false)} style={{ flex: 1 }} />
                <Button label="Lưu tài khoản" variant="sign" loading={save.isPending} disabled={!number.trim() || !name.trim()} onPress={() => save.mutate()} style={{ flex: 1.4 }} />
              </View>
            </View>
          ) : acc.canEdit ? (
            <Button
              label={hasAccount ? 'Đổi tài khoản' : 'Khai tài khoản Kho bạc'}
              variant="secondary"
              onPress={() => {
                setNumber(acc.accountNumber ?? '');
                setName(acc.accountName ?? '');
                setBank(acc.bankName ?? '');
                setEditing(true);
              }}
            />
          ) : (
            <Text style={[text.footnote, { color: colors.muted }]}>Chỉ Chủ tịch, Phó Chủ tịch UBND phường (hoặc người được giao) khai hoặc đổi tài khoản này; mọi cán bộ trong phường được báo khi có thay đổi.</Text>
          )}
        </Card>
      )}

      <Card>
        <CardTitle icon={{ sf: 'square.and.arrow.down.fill', md: 'upload_file' }} title="Nhập bảng kê của Kho bạc" />
        <Text style={[text.footnote, { color: colors.muted }]}>Tệp Excel (.xlsx) Kho bạc gửi phường: mỗi dòng một khoản thu, có số tiền và số chứng từ hoặc số quyết định. Biên lai khớp được ghi nhận tự động; khoản nộp mà hộ chưa gửi biên lai cũng được ghi nhận.</Text>
        {unchecked > 0 ? <Banner tone="warning">{`${unchecked} biên lai đã ghi nhận nhưng chưa có trong bảng kê nào của Kho bạc.`}</Banner> : null}
        <Button label="Chọn tệp bảng kê" variant="sign" icon={{ sf: 'doc.badge.plus', md: 'upload_file' }} loading={upload.isPending} onPress={() => upload.mutate()} />
        <Button label="Tải tệp mẫu" variant="secondary" icon={{ sf: 'arrow.down.doc', md: 'download' }} onPress={() => void shareProtectedFile(TREASURY_TEMPLATE_PATH, 'Bang-ke-thu-phat-Kho-bac.xlsx', XLSX)} />
      </Card>

      {result ? (
        <Card>
          <CardTitle icon={{ sf: 'checklist', md: 'fact_check' }} title="Kết quả đối chiếu" />
          <Text accessibilityRole="summary" style={[text.body, tabular, { color: colors.ink }]}>
            {`${result.lineCount} dòng · ${result.acceptedCount} biên lai được ghi nhận · ${result.confirmedCount} đã được Kho bạc xác nhận · ${result.paidWithoutReceiptCount} khoản hộ chưa gửi biên lai · `}
            <Text style={{ fontFamily: fonts.bold, color: result.unmatchedCount > 0 ? colors.danger : colors.ink }}>{`${result.unmatchedCount} dòng không khớp`}</Text>
          </Text>
          <Lines rows={result.lines} onlyProblems />
        </Card>
      ) : null}

      {imports.isPending ? (
        <ListSkeleton rows={2} height={72} />
      ) : imports.isError ? (
        <ErrorState error={imports.error} onRetry={() => void imports.refetch()} />
      ) : imports.data.imports.length ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 19, lineHeight: 25, color: colors.ink }}>Các bảng kê đã nhập</Text>
          {imports.data.imports.map((row) => (
            <View key={row.importId} style={{ padding: 14, gap: 8, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
              <Pressable onPress={() => setOpenImport(openImport === row.importId ? null : row.importId)} accessibilityRole="button" accessibilityState={{ expanded: openImport === row.importId }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.ink }}>{row.fileName}</Text>
                  <Text style={[text.footnote, tabular, { color: colors.muted }]}>
                    {[row.periodFrom && row.periodTo ? `${formatVietnamDate(row.periodFrom)} – ${formatVietnamDate(row.periodTo)}` : null, `${row.matchedCount}/${row.lineCount} dòng khớp`, formatVietnamDate(row.importedAt), row.importedByName].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Icon sf={openImport === row.importId ? 'chevron.up' : 'chevron.down'} md={openImport === row.importId ? 'expand_less' : 'expand_more'} size={16} color={colors.muted} />
              </Pressable>
              {openImport === row.importId ? <ImportLines importId={row.importId} /> : null}
            </View>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

function ImportLines({ importId }: { importId: number }) {
  const lines = useQuery({ queryKey: [...STATEMENTS_KEY, importId], queryFn: () => wardFinanceApi.treasuryStatement(importId) });
  if (lines.isPending) return <ListSkeleton rows={2} height={56} />;
  if (lines.isError) return <ErrorState error={lines.error} onRetry={() => void lines.refetch()} />;
  return <Lines rows={lines.data} />;
}

function Lines({ rows, onlyProblems }: { rows: TreasuryLine[]; onlyProblems?: boolean }) {
  const shown = onlyProblems ? rows.filter((r) => r.result === 'AMOUNT_MISMATCH' || r.result === 'NOT_FOUND') : rows;
  if (!shown.length) return <Text style={[text.footnote, { color: colors.muted }]}>Mọi dòng đều khớp với khoản phạt của phường.</Text>;
  return (
    <View style={{ gap: 0 }}>
      {shown.map((r, i) => {
        const state = TREASURY_RESULT[r.result];
        return (
          <View key={r.lineNo} style={{ paddingVertical: 10, gap: 4, borderTopWidth: i ? 1 : 0, borderTopColor: colors.separator }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[text.caption, tabular, { color: colors.muted, minWidth: 48 }]}>{`Dòng ${r.lineNo}`}</Text>
              <Text style={[{ flex: 1, fontFamily: fonts.heavy, fontSize: 15.5, color: colors.ink, textAlign: 'right' }, tabular]}>{formatVnd(r.amount)}</Text>
            </View>
            <Text style={[text.footnote, { color: colors.ink }]}>{[r.reference ?? '—', r.decisionNumber ? `QĐ ${r.decisionNumber}` : null].filter(Boolean).join(' · ')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <StatusPill label={state.label} tone={state.tone} />
              {r.vendorName ? <Text style={[text.caption, { color: colors.muted }]}>{r.vendorName}</Text> : null}
            </View>
            {r.note ? <Text style={[text.caption, { color: colors.muted }]}>{r.note}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

const KIND_OPTIONS: { key: ReceiptKindFilter; label: string }[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'FEE', label: 'Phí thuê ô' },
  { key: 'PENALTY', label: 'Tiền phạt' },
];

/**
 * Lịch sử thu (as the web's WardReceiptsScreen): every receipt of the ward in a period, newest
 * first: who paid, for what, how (payOS, the Treasury, in person) and the reference to check it
 * against, with the receipt's PDF. Money owed back or returned stays on the list but outside the total.
 */
export function WardReceiptsScreen() {
  const [preset, setPreset] = useState<Preset>('thisMonth');
  const period = useMemo(() => periodOf(preset), [preset]);
  const receipts = useQuery({ queryKey: ['ward', 'reports', 'receipts', period.from, period.to], queryFn: () => wardReportApi.receipts(period.from, period.to) });
  const [kind, setKind] = useState<ReceiptKindFilter>('ALL');
  const [method, setMethod] = useState('ALL');
  const [query, setQuery] = useState('');
  const items = receipts.data?.items ?? [];
  const methods = methodOptions(items);
  const shown = filterReceipts(items, { kind, method, query });
  const totals = receiptTotals(shown);
  const filtered = kind !== 'ALL' || method !== 'ALL' || query.trim() !== '';

  return (
    <Screen onRefresh={() => void receipts.refetch()} refreshing={receipts.isRefetching}>
      <Stack.Screen options={{ title: 'Lịch sử thu' }} />
      <Segments<Preset> value={preset} onChange={setPreset} options={PRESETS} />
      {receipts.isPending ? (
        <>
          <Skeleton height={120} radius={radius.card} />
          <ListSkeleton rows={4} height={96} />
        </>
      ) : receipts.isError ? (
        <ErrorState error={receipts.error} onRetry={() => void receipts.refetch()} />
      ) : (
        <>
          <View accessible accessibilityLabel={`${filtered ? 'Đã thu theo bộ lọc' : 'Đã thu trong kỳ'} ${formatVnd(totals.collected)}, ${totals.count} khoản`} style={{ padding: 18, gap: 4, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.muted }}>{filtered ? 'Đã thu (theo bộ lọc)' : 'Đã thu trong kỳ'}</Text>
            <Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1} style={[sign.figure, tabular, { color: colors.onLeaf }]}>{formatVnd(totals.collected)}</Text>
            <Text style={[text.footnote, tabular, { color: colors.ink }]}>{`${totals.count} khoản · ${formatVietnamDate(receipts.data.from)} – ${formatVietnamDate(receipts.data.to)}`}</Text>
            {totals.returnedCount > 0 ? <Text style={[text.caption, tabular, { color: colors.muted }]}>{`Không tính ${formatVnd(totals.returned)} của ${totals.returnedCount} khoản đang hoặc đã hoàn trả cho hộ.`}</Text> : null}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {KIND_OPTIONS.map((o) => (
              <Chip key={o.key} label={o.label} selected={kind === o.key} onPress={() => setKind(o.key)} />
            ))}
          </View>
          {methods.length > 1 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="Mọi hình thức" selected={method === 'ALL'} onPress={() => setMethod('ALL')} />
              {methods.map((m) => (
                <Chip key={m.value} label={`${m.label} (${m.count})`} selected={method === m.value} onPress={() => setMethod(m.value)} />
              ))}
            </View>
          ) : null}
          <TextField label="Tìm" optional value={query} onChangeText={setQuery} placeholder="Tên hộ, số điện thoại, mã ô, số hoá đơn…" icon={{ sf: 'magnifyingglass', md: 'search' }} autoCorrect={false} />
          {shown.length ? (
            <View style={{ gap: 10 }}>
              {shown.map((r) => (
                <ReceiptRow key={r.invoiceId} receipt={r} />
              ))}
            </View>
          ) : (
            <StateView icon={{ sf: 'doc.text.magnifyingglass', md: 'receipt_long' }} title={items.length ? 'Không có khoản nào khớp bộ lọc' : 'Chưa có khoản thu nào trong kỳ'} body={items.length ? 'Bỏ bớt bộ lọc hoặc đổi từ khoá.' : 'Chọn kỳ khác để xem các khoản đã thu.'} />
          )}
        </>
      )}
    </Screen>
  );
}

function ReceiptRow({ receipt: r }: { receipt: WardReceiptDto }) {
  const [opening, setOpening] = useState(false);
  const state = receiptState(r);
  const ref = referenceLabel(r.provider, r.providerReference);
  const pdf = async () => {
    setOpening(true);
    await shareProtectedFile(wardReportApi.receiptPdfPath(r.invoiceId), `${r.invoiceNumber}.pdf`, 'application/pdf');
    setOpening(false);
  };
  return (
    <View style={{ padding: 14, gap: 8, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: r.kind === 'PENALTY' ? colors.dangerTint : colors.leafTint, alignItems: 'center', justifyContent: 'center' }}>
          <Icon sf={r.kind === 'PENALTY' ? 'exclamationmark.octagon.fill' : 'banknote.fill'} md={r.kind === 'PENALTY' ? 'report' : 'payments'} size={19} color={r.kind === 'PENALTY' ? colors.danger : colors.onLeaf} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.ink }} numberOfLines={1}>{r.payerName ?? 'Hộ kinh doanh'}</Text>
          <Text style={[text.footnote, { color: colors.ink }]}>{r.description}</Text>
          <Text style={[text.caption, tabular, { color: colors.muted }]}>{[r.slotCode ? `Ô ${r.slotCode}` : null, r.invoiceNumber, formatVietnamDateTime(r.issuedAt)].filter(Boolean).join(' · ')}</Text>
        </View>
        <Text style={[{ fontFamily: fonts.heavy, fontSize: 16, color: state.tone === 'ok' ? colors.ink : colors.muted }, tabular]}>{formatVnd(r.amount)}</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <StatusPill label={state.label} tone={state.tone} />
        <Text style={[text.caption, { color: colors.muted }]}>{[methodLabel(r.provider), ref].filter(Boolean).join(' · ')}</Text>
      </View>
      <Button label="Biên lai PDF" variant="secondary" icon={{ sf: 'doc.richtext', md: 'picture_as_pdf' }} loading={opening} onPress={() => void pdf()} />
    </View>
  );
}

/**
 * Bảng kê nộp ngân sách (TT 74/2022/TT-BTC): the month's sidewalk fees, fee and deposit apart,
 * by payment method, with signature lines, as an .xlsx the officer prints. Fines are not in it.
 */
export function RemittanceExportCard({ now = new Date() }: { now?: Date }) {
  const latest = { year: now.getFullYear(), month: now.getMonth() + 1 };
  const [month, setMonth] = useState(latest);
  const [exporting, setExporting] = useState(false);
  const atLatest = month.year === latest.year && month.month === latest.month;
  const label = `${String(month.month).padStart(2, '0')}/${month.year}`;
  const download = async () => {
    setExporting(true);
    await shareProtectedFile(wardReportApi.remittanceExportPath(month.year, month.month), `bang-ke-nop-ngan-sach_${month.year}-${String(month.month).padStart(2, '0')}.xlsx`, XLSX);
    setExporting(false);
  };
  return (
    <Card>
      <CardTitle icon={{ sf: 'building.columns', md: 'account_balance' }} title="Bảng kê nộp ngân sách" />
      <Text style={[text.footnote, { color: colors.muted }]}>Phí thuê ô của tháng để nộp vào ngân sách: tách phí và tiền cọc, theo hình thức thu, có chỗ ký. Tiền phạt không nằm trong bảng kê này.</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable onPress={() => setMonth((m) => shiftMonth(m, -1))} accessibilityRole="button" accessibilityLabel="Tháng trước" hitSlop={6} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sunken }}>
          <Icon sf="chevron.left" md="chevron_left" size={18} color={colors.ink} />
        </Pressable>
        <Text accessibilityLabel={`Tháng ${label}`} style={[{ flex: 1, textAlign: 'center', fontFamily: fonts.heavy, fontSize: 18, color: colors.ink }, tabular]}>{`Tháng ${label}`}</Text>
        <Pressable onPress={() => setMonth((m) => shiftMonth(m, 1))} disabled={atLatest} accessibilityRole="button" accessibilityLabel="Tháng sau" accessibilityState={{ disabled: atLatest }} hitSlop={6} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sunken, opacity: atLatest ? 0.4 : 1 }}>
          <Icon sf="chevron.right" md="chevron_right" size={18} color={colors.ink} />
        </Pressable>
      </View>
      <Button label={`Tải bảng kê tháng ${label}`} variant="secondary" icon={{ sf: 'tablecells', md: 'table_view' }} loading={exporting} onPress={() => void download()} />
    </Card>
  );
}
