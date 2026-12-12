import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { PressableScale } from '@/components/common/PressableScale';
import { TextField } from '@/components/forms/TextField';
import { ENTRY_ROUTE, VENDOR_TYPE, vendorRegistrationApi, type ApiBusinessLine, type ApiBusinessNameCheck, type ApiEntryRoute, type ApiVendorType } from '@/core/api';
import { isLiveApi } from '@/core/config/env';
import { Checkbox } from '@/features/authentication/components/auth-parts';
import { colors, fonts, radius, shadow, text } from '@/theme';
import { commitments, householdBusinessName } from '../form68';
import type { DraftBusinessLine } from '../new-registration-store';

type Route = { value: ApiEntryRoute; title: string; text: string; basis: string };

/** The three ways in, the same words as the web's `EntryRouteParts`. */
const ENTRY_ROUTES: Route[] = [
  {
    value: ENTRY_ROUTE.existingCertificate,
    title: 'Tôi đã có Giấy chứng nhận hộ kinh doanh',
    text: 'Nhập mã số hộ kinh doanh và tải ảnh giấy chứng nhận; phường đối chiếu rồi xác nhận, không thu lệ phí.',
    basis: 'Giấy chứng nhận đã cấp theo Nghị định 168/2025/NĐ-CP',
  },
  {
    value: ENTRY_ROUTE.newRegistration,
    title: 'Đăng ký hộ kinh doanh mới',
    text: 'Kê khai theo Mẫu số 1; phường tiếp nhận, kiểm tra trong 03 ngày làm việc và cấp giấy chứng nhận.',
    basis: 'Điều 99 Nghị định 168/2025/NĐ-CP; Mẫu số 1 Phụ lục II Thông tư 68/2025/TT-BTC',
  },
  {
    value: ENTRY_ROUTE.exemptItinerant,
    title: 'Bán hàng rong, không phải đăng ký',
    text: 'Người bán rong, quà vặt, kinh doanh lưu động thu nhập thấp không phải đăng ký hộ kinh doanh; chỉ cần danh tính, ngành hàng và cam kết an toàn thực phẩm.',
    basis: 'Khoản 3 Điều 82 Nghị định 168/2025/NĐ-CP (trừ ngành, nghề kinh doanh có điều kiện)',
  },
];

const sectionTitle = { fontFamily: fonts.heavy, fontSize: 18, lineHeight: 24, letterSpacing: -0.2, color: colors.ink } as const;

/** Bước 0: which way in. The exempt route is offered only to an itinerant seller. */
export function EntryRouteChoice({ value, vendorType, onChange }: { value: ApiEntryRoute; vendorType: ApiVendorType; onChange: (route: ApiEntryRoute) => void }) {
  const routes = ENTRY_ROUTES.filter((r) => r.value !== ENTRY_ROUTE.exemptItinerant || vendorType === VENDOR_TYPE.itinerant);
  return (
    <View style={{ gap: 10 }} accessibilityRole="radiogroup">
      <Text accessibilityRole="header" style={sectionTitle}>
        Bạn đến StreetBiz theo đường nào?
      </Text>
      {routes.map((r) => {
        const on = r.value === value;
        return (
          <PressableScale
            key={r.value}
            onPress={() => {
              if (!on) void Haptics.selectionAsync();
              onChange(r.value);
            }}
            accessibilityRole="radio"
            selected={on}
            accessibilityLabel={`${r.title}. ${r.text}`}
            style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 2, borderColor: on ? colors.cta : 'transparent', backgroundColor: on ? colors.kerbPaint : colors.card, boxShadow: on ? shadow.glow : shadow.card }}
          >
            <Icon sf={on ? 'checkmark.circle.fill' : 'circle'} md={on ? 'check_circle' : 'radio_button_unchecked'} size={24} color={on ? colors.cta : colors.line} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontFamily: fonts.heavy, fontSize: 16.5, lineHeight: 22, color: colors.ink }}>{r.title}</Text>
              <Text style={[text.footnote, { color: colors.ink }]}>{r.text}</Text>
              <Text style={[text.footnote, { color: colors.muted }]}>{r.basis}</Text>
            </View>
          </PressableScale>
        );
      })}
    </View>
  );
}

/** Lối vào A: the certificate the household already holds, as printed on it. */
export function ExistingCertificateFields({
  code,
  issuedOn,
  issuer,
  errors,
  onChange,
}: {
  code: string;
  issuedOn: string;
  issuer: string;
  errors?: Partial<Record<'householdBusinessCode' | 'existingCertificateIssuedOn' | 'existingCertificateIssuer', string>>;
  onChange: (field: 'householdBusinessCode' | 'existingCertificateIssuedOn' | 'existingCertificateIssuer', value: string) => void;
}) {
  return (
    <View style={{ gap: 14, padding: 16, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 15.5, color: colors.ink }}>Thông tin trên Giấy chứng nhận đăng ký hộ kinh doanh</Text>
      <TextField label="Mã số hộ kinh doanh" value={code} onChangeText={(v) => onChange('householdBusinessCode', v)} error={errors?.householdBusinessCode} autoCapitalize="characters" />
      <TextField label="Ngày cấp" value={issuedOn} onChangeText={(v) => onChange('existingCertificateIssuedOn', v)} error={errors?.existingCertificateIssuedOn} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
      <TextField label="Cơ quan cấp" value={issuer} onChangeText={(v) => onChange('existingCertificateIssuer', v)} error={errors?.existingCertificateIssuer} placeholder="VD: Phòng Kinh tế UBND phường Hải Châu" />
      <Text style={[text.footnote, { color: colors.muted }]}>Ảnh giấy chứng nhận được tải ở bước cuối.</Text>
    </View>
  );
}

/** Lối vào C: the seller declares the low-income exemption and no conditional line. */
export function ExemptDeclaration({ checked, onChange, error }: { checked: boolean; onChange: (value: boolean) => void; error?: string }) {
  return (
    <Checkbox checked={checked} onChange={onChange} error={error}>
      <Text style={{ fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21, color: colors.ink }}>
        Tôi bán hàng rong, quà vặt hoặc kinh doanh lưu động có thu nhập thấp theo mức Ủy ban nhân dân thành phố quy định, và không kinh doanh ngành, nghề có điều kiện. Kết quả là{' '}
        <Text style={{ fontFamily: fonts.bold }}>hồ sơ người bán</Text>, không phải hộ kinh doanh.
      </Text>
    </Checkbox>
  );
}

/** Mục 1: the server's check of the name (forbidden word, same name in the ward), debounced like the web. */
export function useNameCheck(name: string, wardUnitId: number | null, excludeId: number | null, household: boolean) {
  // The answer is kept with the question it answers, so a stale one is never shown.
  const [answer, setAnswer] = useState<{ key: string; check: ApiBusinessNameCheck } | null>(null);
  const key = `${wardUnitId}|${excludeId}|${name.trim()}`;
  const asks = household && isLiveApi && !!wardUnitId && name.trim().length >= 2;
  useEffect(() => {
    if (!asks || !wardUnitId) return;
    let live = true;
    const handle = setTimeout(() => {
      vendorRegistrationApi
        .checkName(name.trim(), wardUnitId, excludeId)
        .then((check) => {
          if (live) setAnswer({ key, check });
        })
        .catch(() => undefined);
    }, 500);
    return () => {
      live = false;
      clearTimeout(handle);
    };
  }, [asks, key, name, wardUnitId, excludeId]);
  return asks && answer?.key === key ? answer.check : null;
}

/** Mục 1: the name as the form prints it ("HỘ KINH DOANH …") with the check's findings. */
export function HouseholdNamePreview({ name, check }: { name: string; check: ApiBusinessNameCheck | null }) {
  const problem = check?.forbiddenWord
    ? `HKD-04: Tên không được dùng từ "${check.forbiddenWord}".`
    : check?.taken
      ? 'HKD-04: Phường đã có hộ kinh doanh mang tên này. Vui lòng chọn tên khác.'
      : null;
  return (
    <View style={{ gap: 6 }}>
      <Text style={[text.footnote, { color: colors.muted }]}>Tên in trên giấy chứng nhận</Text>
      <Text style={{ fontFamily: fonts.heavy, fontSize: 16, lineHeight: 22, color: colors.ink }}>{householdBusinessName(name)}</Text>
      {problem ? (
        <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: 8, padding: 10, borderRadius: radius.control, backgroundColor: colors.mangoTint }}>
          <Icon sf="exclamationmark.triangle.fill" md="warning" size={16} color={colors.onMango} />
          <Text style={[text.footnote, { flex: 1, color: colors.onMango }]}>{problem}</Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Mục 3 as cards (the table is too wide for a phone): Tên ngành, Mã ngành, Ngành chính. The main
 * line is picked from the catalogue; a conditional line shows the yellow HKD-07 warning.
 */
export function BusinessLinesList({ lines, onChange, error }: { lines: DraftBusinessLine[]; onChange: (lines: DraftBusinessLine[]) => void; error?: string }) {
  const update = (index: number, patch: Partial<DraftBusinessLine>) => onChange(lines.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  const setMain = (index: number) => onChange(lines.map((l, i) => ({ ...l, isMain: i === index })));
  const remove = (index: number) => {
    const rest = lines.filter((_, i) => i !== index);
    if (rest.length > 0 && !rest.some((l) => l.isMain)) rest[0] = { ...rest[0]!, isMain: true };
    onChange(rest.length > 0 ? rest : [{ lineCode: '', lineName: '', isMain: true }]);
  };
  return (
    <View style={{ gap: 12 }}>
      {lines.map((line, index) => (
        <LineCard key={index} index={index} line={line} onChange={(patch) => update(index, patch)} onMain={() => setMain(index)} onRemove={() => remove(index)} />
      ))}
      {lines.some((l) => l.isConditional) ? (
        <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: 8, padding: 12, borderRadius: radius.control, backgroundColor: colors.mangoTint }}>
          <Icon sf="exclamationmark.triangle.fill" md="warning" size={16} color={colors.onMango} />
          <Text style={[text.footnote, { flex: 1, color: colors.onMango }]}>
            HKD-07: Có ngành, nghề kinh doanh có điều kiện. Được đăng ký, nhưng chỉ được hoạt động khi đã có giấy phép con (ví dụ an toàn thực phẩm).
          </Text>
        </View>
      ) : null}
      {error ? <Text style={[text.footnote, { color: colors.onDanger }]}>{error}</Text> : null}
      <Button label="Thêm ngành" variant="secondary" icon={{ sf: 'plus', md: 'add' }} onPress={() => onChange([...lines, { lineCode: '', lineName: '', isMain: false }])} />
    </View>
  );
}

function LineCard({ index, line, onChange, onMain, onRemove }: { index: number; line: DraftBusinessLine; onChange: (patch: Partial<DraftBusinessLine>) => void; onMain: () => void; onRemove: () => void }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; items: ApiBusinessLine[] } | null>(null);
  const q = query.trim();
  const searching = line.isMain && isLiveApi && q.length >= 2;
  const results = searching && found?.query === q ? found.items : [];

  // The main line is chosen from the catalogue: search as the name is typed (debounced).
  useEffect(() => {
    if (!searching) return;
    const handle = setTimeout(() => {
      vendorRegistrationApi
        .searchBusinessLines(q)
        .then((items) => setFound({ query: q, items: items.slice(0, 6) }))
        .catch(() => setFound({ query: q, items: [] }));
    }, 300);
    return () => clearTimeout(handle);
  }, [q, searching]);

  return (
    <View style={{ gap: 12, padding: 16, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ flex: 1, fontFamily: fonts.bold, fontSize: 15, color: colors.ink }}>Ngành {index + 1}</Text>
        <Pressable onPress={onMain} accessibilityRole="radio" accessibilityState={{ selected: line.isMain }} accessibilityLabel={`Ngành chính: ngành ${index + 1}`} hitSlop={8} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon sf={line.isMain ? 'checkmark.circle.fill' : 'circle'} md={line.isMain ? 'check_circle' : 'radio_button_unchecked'} size={20} color={line.isMain ? colors.cta : colors.line} />
          <Text style={{ fontFamily: fonts.semibold, fontSize: 14.5, color: colors.ink }}>Ngành chính</Text>
        </Pressable>
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Xoá ngành ${index + 1}`} hitSlop={8} style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Icon sf="trash" md="delete" size={18} color={colors.muted} />
        </Pressable>
      </View>
      <TextField
        label="Tên ngành"
        value={line.lineName}
        onChangeText={(v) => {
          // A typed name no longer matches the code picked from the catalogue.
          onChange({ lineName: v, ...(line.isMain ? { lineCode: '', isConditional: false } : {}) });
          setQuery(v);
        }}
        placeholder={line.isMain ? 'Gõ để tìm trong danh mục ngành' : 'Ngành khác (gõ tự do)'}
      />
      {results.length > 0 ? (
        <View accessibilityLabel="Ngành trong danh mục" style={{ borderRadius: radius.control, borderWidth: 1, borderColor: colors.separator, overflow: 'hidden' }}>
          {results.map((r, i) => (
            <Pressable
              key={r.code}
              onPress={() => {
                onChange({ lineCode: r.code, lineName: r.name, isConditional: r.isConditional });
                setQuery('');
              }}
              accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 10, minHeight: 44, borderTopWidth: i ? 1 : 0, borderTopColor: colors.separator, backgroundColor: pressed ? colors.pressed : 'transparent' })}
            >
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.ink }}>{r.code}</Text>
              <Text style={{ flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.ink }}>{r.name}</Text>
              {r.isConditional ? <Text style={[text.footnote, { color: colors.onMango }]}>có điều kiện</Text> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      <TextField label="Mã ngành" optional={!line.isMain} value={line.lineCode} onChangeText={(v) => onChange({ lineCode: v.replace(/\D/g, '').slice(0, 4) })} keyboardType="number-pad" maxLength={4} placeholder={line.isMain ? '4 số' : ''} />
    </View>
  );
}

/** The four commitments of the form ((c) only when trading at the premises), each its own tick. */
export function CommitmentsGroup({
  household,
  noFixedLocation,
  values,
  onChange,
  error,
}: {
  household: boolean;
  noFixedLocation: boolean;
  values: Record<'commitDataSharing' | 'commitEligibility' | 'commitPremises' | 'commitTruthful', boolean>;
  onChange: (key: 'commitDataSharing' | 'commitEligibility' | 'commitPremises' | 'commitTruthful', value: boolean) => void;
  error?: string;
}) {
  return (
    <View style={{ gap: 12 }}>
      {commitments(household, noFixedLocation).map((c, i) => (
        <Checkbox key={c.key} checked={values[c.key]} onChange={(v) => onChange(c.key, v)}>
          <Text style={{ fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21, color: colors.ink }}>
            {String.fromCharCode(97 + i)}) {c.text}
          </Text>
        </Checkbox>
      ))}
      {error ? <Text style={[text.footnote, { color: colors.onDanger }]}>{error}</Text> : null}
    </View>
  );
}
