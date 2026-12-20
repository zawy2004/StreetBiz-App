import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { router, Stack, type Href } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, Text, View, type ScrollView } from 'react-native';

import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { PressableScale } from '@/components/common/PressableScale';
import { Sheet } from '@/components/common/Sheet';
import { showToast } from '@/components/feedback/Toast';
import { DateField } from '@/components/forms/DateField';
import { TextField } from '@/components/forms/TextField';
import { WardPickerList } from '@/components/forms/WardPickerList';
import { ResultView } from '@/components/native/ResultView';
import { SegmentedControl } from '@/components/native/SegmentedControl';
import { Toggle } from '@/components/native/Toggle';
import { StatusHeader } from '@/components/native/StatusHeader';
import { StepFooter } from '@/components/native/StepFlow';
import { AiTag } from '@/components/status/AiTag';
import {
  ApiError,
  errorMessage,
  ENTRY_ROUTE,
  EVIDENCE_TYPE,
  OWNER_GENDER,
  REGISTRATION_FORM,
  VAT_METHOD,
  VENDOR_TYPE,
  type ApiEvidenceType,
  type ApiOwnerGender,
  type ApiRegistrationForm,
  type ApiVendorType,
  WITH_WARD_STATUSES,
} from '@/core/api';
import { useWards } from '@/core/auth/useWards';
import { Checkbox } from '@/features/authentication/components/auth-parts';
import { LEGAL_ROUTES } from '@/features/legal/legal-content';
import { colors, fonts, radius, shadow, sign, tabular, text } from '@/theme';
import { Pass } from '@/ui';
import { formatVnd } from '@/utils/format';
import { BusinessLinesList, CommitmentsGroup, EntryRouteChoice, ExemptDeclaration, ExistingCertificateFields, HouseholdNamePreview, useNameCheck } from '../components/Form68Parts';
import { AI_FIELDS, IdCardCapture, type AiKey } from '../components/IdCardCapture';
import { commitments, FORM68_SECTIONS, filingProblems, householdBusinessName, stepOfField, vndInWords, type FilingProblem } from '../form68';
import { ControlLabel, DocTile, FieldGroup, goStep, PickerField, returnToStep, SignPreview, useCloseFlow, useDocPicker, WizardStep, type StepKey } from '../components/WizardParts';
import { EVIDENCE_LABELS, evidenceSlot, missingSlots, parseVndAmount, requiredSlots, useNewRegistrationStore, type EvidenceSlot } from '../new-registration-store';
import { submitRegistrationDraft } from '../submit-registration';
import { REGISTRATIONS_KEY, useRegistrations } from '../useRegistrations';
import { VoiceEntry } from '../voice/VoiceEntry';
import { afterWizardFiled } from '../voice/voice-filing';

type Errors = Record<string, string | undefined>;

/**
 * Remembers where each group sits in the step's scroll view, so a failed "Tiếp tục" can bring
 * the first group with a problem into view (the web scrolled and focused the first bad field).
 */
function useScrollToProblem<K extends string>(order: K[]) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const ys = useRef<Partial<Record<K, number>>>({});
  const at = (key: K) => (y: number) => {
    ys.current[key] = y;
  };
  const reveal = (bad: Partial<Record<K, boolean>>) => {
    const first = order.find((k) => bad[k]);
    if (first == null) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    scroll.current?.scrollTo({ y: Math.max(0, (ys.current[first] ?? 0) - 12), animated: true });
  };
  return { scroll, at, reveal };
}

const legalBasis = (section: string) => router.push(`${LEGAL_ROUTES.basis}?section=${section}` as Href);

/* ------------------------------------------------------------------ 1 · type */

const TYPES: { value: ApiVendorType; label: string; description: string; icon: { sf: string; md: string } }[] = [
  { value: VENDOR_TYPE.itinerant, label: 'Bán hàng lưu động', description: 'Không có chỗ cố định, chọn ô trống trên bản đồ vỉa hè.', icon: { sf: 'cart.fill', md: 'shopping_cart' } },
  { value: VENDOR_TYPE.fixedStorefront, label: 'Cửa hàng cố định', description: 'Có địa chỉ kinh doanh, thuê ô liền kề mặt tiền.', icon: { sf: 'storefront.fill', md: 'storefront' } },
];

/** V04 (REG-01, step 1/5): how the household sells decides what the next steps ask (BR-07). */
export function RegistrationTypeStep() {
  const draft = useNewRegistrationStore();
  const { vendorType, registrationId, setField, entryRoute } = draft;
  const close = useCloseFlow();
  const { registrations } = useRegistrations();
  const [errors, setErrors] = useState<Errors>({});
  const pending = registrationId ? undefined : registrations.find((r) => WITH_WARD_STATUSES.includes(r.registrationStatus));
  const fixed = vendorType === VENDOR_TYPE.fixedStorefront;

  const submit = () => {
    const n: Errors = {};
    if (entryRoute === ENTRY_ROUTE.existingCertificate && !draft.householdBusinessCode.trim()) n.householdBusinessCode = 'Nhập mã số hộ kinh doanh trên giấy chứng nhận.';
    if (entryRoute === ENTRY_ROUTE.exemptItinerant && !draft.lowIncomeDeclared) n.lowIncomeDeclared = 'Đánh dấu lời khai bán hàng rong, thu nhập thấp.';
    setErrors(n);
    if (Object.values(n).some(Boolean)) return void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    goStep('owner');
  };

  return (
    <WizardStep step="type" hint="Lựa chọn này quyết định các bước sau hỏi gì." footer={<StepFooter next={{ label: 'Tiếp tục', onPress: submit }} />}>
      {registrationId ? null : <VoiceEntry />}
      {pending ? (
        <StatusHeader
          tone="pending"
          title={`Hồ sơ ${pending.displayName} đang chờ phường xét`}
          detail="Muốn sửa hồ sơ đó, mở hồ sơ rồi chọn Cập nhật hồ sơ."
          action={{
            label: 'Mở hồ sơ',
            onPress: () => {
              close();
              router.push(`/vendor/home/registrations/${pending.registrationId}` as Href);
            },
          }}
        />
      ) : null}
      <View style={{ gap: 12 }} accessibilityRole="radiogroup">
        {TYPES.map((t) => {
          const on = t.value === vendorType;
          return (
            <PressableScale
              key={t.value}
              onPress={() => {
                if (!on) void Haptics.selectionAsync();
                setField('vendorType', t.value);
                // "Không kinh doanh tại trụ sở" goes with an itinerant seller; the exempt route is theirs only.
                setField('noFixedLocation', t.value === VENDOR_TYPE.itinerant);
                if (t.value !== VENDOR_TYPE.itinerant && entryRoute === ENTRY_ROUTE.exemptItinerant) setField('entryRoute', ENTRY_ROUTE.newRegistration);
              }}
              accessibilityRole="radio"
              selected={on}
              accessibilityLabel={`${t.label}. ${t.description}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18, minHeight: 104, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 2, borderColor: on ? colors.cta : 'transparent', backgroundColor: on ? colors.kerbPaint : colors.card, boxShadow: on ? shadow.glow : shadow.card }}
            >
              <View style={{ width: 60, height: 60, borderRadius: radius.full, backgroundColor: on ? colors.cta : colors.brandTint, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.white }}>
                <Icon sf={t.icon.sf} md={t.icon.md} size={27} color={on ? colors.white : colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ fontFamily: fonts.heavy, fontSize: 17.5, lineHeight: 23, color: colors.ink }}>{t.label}</Text>
                <Text style={[text.footnote, { color: colors.muted }]}>{t.description}</Text>
              </View>
              <Icon sf={on ? 'checkmark.circle.fill' : 'circle'} md={on ? 'check_circle' : 'radio_button_unchecked'} size={26} color={on ? colors.cta : colors.line} />
            </PressableScale>
          );
        })}
      </View>

      <EntryRouteChoice value={entryRoute} vendorType={vendorType} onChange={(r) => setField('entryRoute', r)} />
      {entryRoute === ENTRY_ROUTE.existingCertificate ? (
        <ExistingCertificateFields
          code={draft.householdBusinessCode}
          issuedOn={draft.existingCertificateIssuedOn}
          issuer={draft.existingCertificateIssuer}
          errors={errors}
          onChange={(field, value) => {
            setField(field, value);
            setErrors((e) => ({ ...e, [field]: undefined }));
          }}
        />
      ) : null}
      {entryRoute === ENTRY_ROUTE.exemptItinerant ? (
        <ExemptDeclaration
          checked={draft.lowIncomeDeclared}
          error={errors.lowIncomeDeclared}
          onChange={(v) => {
            setField('lowIncomeDeclared', v);
            setErrors((e) => ({ ...e, lowIncomeDeclared: undefined }));
          }}
        />
      ) : null}

      <StatusHeader
        tone={fixed ? 'pending' : 'ok'}
        icon={{ sf: 'building.columns.fill', md: 'account_balance' }}
        title={fixed ? 'Cần đăng ký hộ kinh doanh' : 'Thường được miễn đăng ký hộ kinh doanh'}
        detail={fixed ? 'Bán đồ ăn, thức uống thì thêm cam kết an toàn thực phẩm.' : 'Bán đồ ăn, thức uống vẫn phải cam kết an toàn thực phẩm.'}
        action={{ label: 'Căn cứ pháp lý', onPress: () => legalBasis('kinh-doanh') }}
      />

      <ListGroup title="Chuẩn bị trước" footer="Đóng giữa chừng vẫn giữ bản nháp. Thoát hẳn ứng dụng thì bản nháp mất.">
        {requiredSlots([]).map((s) => (
          <ListRow key={s.slot} title={s.label} subtitle="Bắt buộc" icon={{ sf: 'person.text.rectangle', md: 'badge' }} chevron={false} />
        ))}
        {/* Hồ sơ đăng ký hộ kinh doanh, items ii-iv: only when family members register together (no business licence: it is what this procedure issues). */}
        <ListRow title="CCCD của từng thành viên hộ gia đình" subtitle="Nếu có thành viên cùng đăng ký" icon={{ sf: 'person.2.fill', md: 'group' }} chevron={false} />
        <ListRow title={`${EVIDENCE_LABELS.HOUSEHOLD_MEETING_MINUTES} và ${EVIDENCE_LABELS.HOUSEHOLD_AUTHORIZATION.toLowerCase()}`} subtitle="Nếu có thành viên cùng đăng ký" icon={{ sf: 'doc.text.fill', md: 'description' }} chevron={false} />
        <ListRow title="Ảnh chân dung" subtitle="Không bắt buộc, chụp bằng camera trước để kiểm tra người thật" icon={{ sf: 'person.crop.square', md: 'portrait' }} tint={colors.muted} tileColor={colors.sunken} chevron={false} />
      </ListGroup>
    </WizardStep>
  );
}

/* ------------------------------------------------------------------ 2 · details */

type DetailsKey = 'name' | 'ward' | 'address';

/** V05 (REG-01, step 2/5): the sign's name, the managing ward, the address (required for a shop), the position. */
export function RegistrationDetailsStep() {
  const draft = useNewRegistrationStore();
  const { wards, loading: wardsLoading, error: wardsError, refetch } = useWards();
  const [errors, setErrors] = useState<Errors>({});
  const [wardSheet, setWardSheet] = useState(false);
  const [locating, setLocating] = useState(false);
  const needsAddress = draft.vendorType === VENDOR_TYPE.fixedStorefront;
  const ward = wards.find((w) => w.unitId === draft.wardUnitId);
  const place = useScrollToProblem<DetailsKey>(['name', 'ward', 'address']);
  const household = draft.entryRoute !== ENTRY_ROUTE.exemptItinerant;
  const fullForm = draft.entryRoute === ENTRY_ROUTE.newRegistration;
  const itinerant = draft.vendorType === VENDOR_TYPE.itinerant;
  const nameCheck = useNameCheck(draft.displayName, draft.wardUnitId, draft.registrationId ?? draft.createdRegistrationId, household);

  const submit = () => {
    const next: Errors = {};
    if (!draft.displayName.trim()) next.displayName = 'Nhập tên hộ kinh doanh.';
    else if (nameCheck?.forbiddenWord) next.displayName = `HKD-04: Tên hộ kinh doanh không được dùng từ "${nameCheck.forbiddenWord}".`;
    if (!draft.wardUnitId) next.ward = 'Chọn phường/xã quản lý.';
    if (needsAddress && !draft.declaredAddress.trim()) next.address = 'Cửa hàng cố định cần địa chỉ kinh doanh.';
    setErrors(next);
    if (Object.values(next).some(Boolean)) return place.reveal({ name: !!next.displayName, ward: !!next.ward, address: !!next.address });
    goStep('business');
  };

  const locateHere = async () => {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        showToast('Chưa có quyền vị trí. Bạn có thể bỏ qua toạ độ.', 'info');
        return;
      }
      const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      draft.setField('addressLatitude', Number(fix.coords.latitude.toFixed(6)));
      draft.setField('addressLongitude', Number(fix.coords.longitude.toFixed(6)));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      showToast('Không lấy được vị trí. Thử lại sau.', 'error');
    } finally {
      setLocating(false);
    }
  };
  const hasPoint = draft.addressLatitude != null && draft.addressLongitude != null;

  return (
    <WizardStep step="details" hint="Tên này in trên biển hiệu và giấy phép." scrollRef={place.scroll} footer={<StepFooter next={{ label: 'Tiếp tục', onPress: submit }} />}>
      {/* The household's sign, painted as the name is typed */}
      <SignPreview name={draft.displayName} />
      <FieldGroup title={FORM68_SECTIONS.name} onLayout={place.at('name')}>
        <TextField
          label="Tên hộ kinh doanh"
          value={draft.displayName}
          onChangeText={(v) => {
            draft.setField('displayName', v);
            setErrors((e) => ({ ...e, displayName: undefined }));
          }}
          maxLength={180}
          error={errors.displayName}
          placeholder="Ví dụ: Bánh mì Cô Hoa"
          hint={`${draft.displayName.length}/180 ký tự`}
          autoCapitalize="words"
          returnKeyType="done"
        />
        {household ? <HouseholdNamePreview name={draft.displayName} check={nameCheck} /> : null}
        {fullForm ? (
          <>
            <TextField label="Tên viết bằng tiếng nước ngoài" optional value={draft.businessNameForeign} onChangeText={(v) => draft.setField('businessNameForeign', v)} />
            <TextField label="Tên viết tắt" optional value={draft.businessNameShort} onChangeText={(v) => draft.setField('businessNameShort', v)} maxLength={60} />
          </>
        ) : null}
      </FieldGroup>

      <FieldGroup title={FORM68_SECTIONS.premises} onLayout={place.at('ward')}>
        <ControlLabel label="Phường/xã quản lý" error={errors.ward ?? wardsError}>
          <PickerField
            onPress={() => (wardsError ? void refetch() : setWardSheet(true))}
            loading={wardsLoading}
            error={!!errors.ward}
            accessibilityLabel={`Phường/xã quản lý: ${ward?.unitName ?? 'chưa chọn'}`}
            icon={{ sf: 'building.columns.fill', md: 'account_balance' }}
            value={ward?.unitName}
            placeholder={wardsLoading ? 'Đang tải danh sách…' : wardsError ? 'Bấm để tải lại' : 'Chọn phường/xã'}
          />
        </ControlLabel>
        <View onLayout={(e) => place.at('address')(e.nativeEvent.layout.y)}>
          <TextField
            label="Địa chỉ kinh doanh"
            optional={!needsAddress}
            value={draft.declaredAddress}
            onChangeText={(v) => {
              draft.setField('declaredAddress', v);
              setErrors((e) => ({ ...e, address: undefined }));
            }}
            error={errors.address}
            placeholder="Số nhà, tên đường"
            autoCapitalize="words"
          />
        </View>
        <TextField label="Điện thoại trụ sở" optional value={draft.hqPhone} onChangeText={(v) => draft.setField('hqPhone', v)} keyboardType="phone-pad" />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 15, color: colors.ink }}>Không kinh doanh tại trụ sở</Text>
            {itinerant ? <Text style={[text.footnote, { color: colors.muted }]}>Bán hàng lưu động luôn chọn mục này.</Text> : null}
          </View>
          <Toggle value={itinerant || draft.noFixedLocation} disabled={itinerant} onChange={(v) => draft.setField('noFixedLocation', v)} />
        </View>
      </FieldGroup>

      <ListGroup title="Vị trí bán" footer="Đứng tại chỗ bán rồi lấy vị trí. Phường dùng để đối chiếu địa điểm.">
        <ListRow
          title={hasPoint ? `${draft.addressLatitude}, ${draft.addressLongitude}` : 'Dùng vị trí hiện tại'}
          subtitle={hasPoint ? 'Bấm để lấy lại' : 'Không bắt buộc'}
          icon={{ sf: hasPoint ? 'mappin.circle.fill' : 'location.fill', md: hasPoint ? 'where_to_vote' : 'my_location' }}
          tint={hasPoint ? colors.white : colors.primary}
          tileColor={hasPoint ? colors.cta : colors.brandTint}
          onPress={() => void locateHere()}
          disabled={locating}
          chevron={false}
          accessory={
            locating ? (
              <ActivityIndicator color={colors.cta} />
            ) : hasPoint ? (
              <Pressable
                onPress={() => {
                  draft.setField('addressLatitude', null);
                  draft.setField('addressLongitude', null);
                }}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Xoá toạ độ"
                style={{ minHeight: 44, justifyContent: 'center' }}
              >
                <Text style={{ fontFamily: fonts.semibold, fontSize: 15, color: colors.primary }}>Xoá</Text>
              </Pressable>
            ) : undefined
          }
        />
      </ListGroup>

      <Sheet visible={wardSheet} onClose={() => setWardSheet(false)} title="Phường/xã quản lý" subtitle="Hồ sơ tới cán bộ phường này xét duyệt.">
        <WardPickerList
          wards={wards}
          selectedId={draft.wardUnitId}
          icon={{ sf: 'building.columns.fill', md: 'account_balance' }}
          onPick={(w) => {
            draft.setField('wardUnitId', w.unitId);
            setErrors((e) => ({ ...e, ward: undefined }));
            setWardSheet(false);
          }}
        />
      </Sheet>
    </WizardStep>
  );
}

/* ------------------------------------------------------------------ 3 · owner + CCCD */

/**
 * V06 (REG-01, step 3/5): the owner as on the CCCD (Mẫu số 01). Scanning the card with [AI]
 * only fills fields that are empty-able suggestions, each tagged [AI] until the person edits it.
 */
export function RegistrationOwnerStep() {
  const draft = useNewRegistrationStore();
  const [errors, setErrors] = useState<Errors>({});
  const [ai, setAi] = useState<Set<AiKey>>(() => new Set());
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const place = useScrollToProblem<'owner' | 'members' | 'commit'>(['owner', 'members', 'commit']);

  // Mẫu số 1 mục 6: one person, or the members of a household (ghi chú 5: the owner is row 1).
  const chooseForm = (form: ApiRegistrationForm) => {
    set('registrationForm', form, undefined);
    setErrors((e) => ({ ...e, registrationForm: undefined }));
    if (form === REGISTRATION_FORM.household && draft.householdMembers.length === 0) {
      const s = useNewRegistrationStore.getState();
      s.addHouseholdMember();
      s.updateHouseholdMember(0, {
        dateOfBirth: s.ownerDateOfBirth,
        gender: s.ownerGender,
        nationality: s.ownerNationality,
        ethnicity: s.ownerEthnicity,
        permanentAddress: s.permanentAddress,
        currentAddress: s.currentAddress,
        relationshipToOwner: 'Chủ hộ',
      });
      setOpenIdx(0);
    }
  };

  const clearAi = (k: AiKey) =>
    setAi((cur) => {
      if (!cur.has(k)) return cur;
      const next = new Set(cur);
      next.delete(k);
      return next;
    });
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K], aiKey?: AiKey) => {
    draft.setField(key as never, value as never);
    setErrors((e) => ({ ...e, [key as string]: undefined }));
    if (aiKey) clearAi(aiKey);
  };

  const submit = () => {
    const n: Errors = {};
    if (!draft.ownerDateOfBirth) n.ownerDateOfBirth = 'Chọn ngày sinh của chủ hộ.';
    if (!draft.ownerGender) n.ownerGender = 'Chọn giới tính.';
    if (!draft.ownerNationality.trim()) n.ownerNationality = 'Nhập quốc tịch.';
    if (!draft.idExpiryDate) n.idExpiryDate = 'Chọn ngày hết hạn của thẻ căn cước.';
    if (!draft.permanentAddress.trim()) n.permanentAddress = 'Nhập nơi thường trú theo căn cước.';
    if (ai.size > 0 && !draft.ocrConfirmed) n.ocrConfirmed = 'HKD-01: Soát lại và xác nhận các ô đã điền sẵn từ ảnh căn cước.';
    if (draft.ownerEthnicity.trim() && !draft.ethnicityConsent) n.ethnicityConsent = 'Dân tộc là dữ liệu cá nhân nhạy cảm: đồng ý hoặc để trống ô dân tộc.';
    if (draft.registrationForm === REGISTRATION_FORM.household && draft.householdMembers.filter((m) => m.fullName.trim()).length < 2)
      n.registrationForm = 'HKD-09: Hộ gia đình cùng đăng ký cần ít nhất 2 người trong bảng thành viên (dòng đầu là chủ hộ).';
    if (!draft.foodSafetyCommitment) n.foodSafetyCommitment = 'Đánh dấu cam kết an toàn thực phẩm.';
    setErrors(n);
    if (Object.values(n).some(Boolean))
      return place.reveal({ owner: !!(n.ownerDateOfBirth || n.ownerGender || n.ownerNationality || n.idExpiryDate || n.permanentAddress || n.ocrConfirmed || n.ethnicityConsent), members: !!n.registrationForm, commit: !!n.foodSafetyCommitment });
    // The legacy contact address mirrors "Nơi ở hiện tại".
    draft.setField('contactAddress', draft.currentAddress);
    draft.setField('idType', 'CCCD');
    goStep('details');
  };

  const tag = (k: AiKey) => (ai.has(k) ? <AiTag label="đọc từ CCCD" /> : null);
  const filledCount = AI_FIELDS.filter((k) => ai.has(k)).length;

  return (
    <WizardStep step="owner" hint="Điền đúng như trên CCCD của chủ hộ." scrollRef={place.scroll} footer={<StepFooter next={{ label: 'Tiếp tục', onPress: submit }} />}>
      {/* [AI] scan: optional help, never required to go on */}
      <IdCardCapture
        filledCount={filledCount}
        onFilled={(filled) => {
          setAi((cur) => new Set([...cur, ...filled]));
          setErrors((e) => ({ ...e, ...Object.fromEntries(filled.map((k) => [k, undefined])) }));
        }}
      />

      <FieldGroup title={FORM68_SECTIONS.owner} note="Theo Mẫu số 1, khớp với thẻ căn cước." onLayout={place.at('owner')}>
        <View style={{ gap: 6 }}>
          {tag('ownerDateOfBirth')}
          <DateField label="Ngày sinh" value={draft.ownerDateOfBirth} onChange={(v) => set('ownerDateOfBirth', v, 'ownerDateOfBirth')} error={errors.ownerDateOfBirth} maximumDate={new Date()} />
        </View>
        <ControlLabel label="Giới tính" tag={tag('ownerGender')} error={errors.ownerGender}>
          <SegmentedControl<ApiOwnerGender>
            value={draft.ownerGender || null}
            options={[
              { key: OWNER_GENDER.male, label: 'Nam' },
              { key: OWNER_GENDER.female, label: 'Nữ' },
            ]}
            onChange={(v) => set('ownerGender', v, 'ownerGender')}
          />
        </ControlLabel>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1, gap: 6 }}>
            {tag('ownerEthnicity')}
            <TextField label="Dân tộc" optional value={draft.ownerEthnicity} onChangeText={(v) => set('ownerEthnicity', v, 'ownerEthnicity')} placeholder="Kinh" />
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            {tag('ownerNationality')}
            <TextField label="Quốc tịch" value={draft.ownerNationality} onChangeText={(v) => set('ownerNationality', v, 'ownerNationality')} error={errors.ownerNationality} />
          </View>
        </View>
        {draft.ownerEthnicity.trim() ? (
          <Checkbox checked={draft.ethnicityConsent} onChange={(v) => set('ethnicityConsent', v)} error={errors.ethnicityConsent}>
            <Text style={{ fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21, color: colors.ink }}>Tôi đồng ý cho ghi dân tộc (dữ liệu nhạy cảm), chỉ dùng để in đúng Mẫu số 1.</Text>
          </Checkbox>
        ) : null}
        <DateField label="Có giá trị đến (ngày hết hạn căn cước)" value={draft.idExpiryDate} onChange={(v) => set('idExpiryDate', v)} error={errors.idExpiryDate} minimumDate={new Date()} />
        <View style={{ gap: 6 }}>
          {tag('permanentAddress')}
          <TextField label="Nơi thường trú (theo căn cước)" value={draft.permanentAddress} onChangeText={(v) => set('permanentAddress', v, 'permanentAddress')} error={errors.permanentAddress} multiline />
        </View>
        <TextField label="Nơi ở hiện tại" optional value={draft.currentAddress} onChangeText={(v) => set('currentAddress', v)} placeholder="Nếu khác nơi thường trú" />
        {ai.size > 0 || draft.ocrConfirmed ? (
          <View style={{ gap: 8, padding: 12, borderRadius: radius.control, backgroundColor: colors.mangoTint }}>
            <Text style={[text.footnote, { color: colors.onMango }]}>Các ô có nhãn “đọc từ CCCD” được điền từ ảnh căn cước. Soát từng ô với thẻ của bạn.</Text>
            <Button
              label={draft.ocrConfirmed ? 'Đã xác nhận thông tin đúng' : 'Tôi đã kiểm tra đúng'}
              variant={draft.ocrConfirmed ? 'secondary' : 'primary'}
              icon={{ sf: 'checkmark', md: 'check' }}
              onPress={() => set('ocrConfirmed', true)}
            />
            {errors.ocrConfirmed ? <Text style={[text.footnote, { color: colors.onDanger }]}>{errors.ocrConfirmed}</Text> : null}
          </View>
        ) : null}
      </FieldGroup>

      <FieldGroup title="6–7. Chủ thể thành lập và thành viên hộ" onLayout={place.at('members')}>
        <ControlLabel label={FORM68_SECTIONS.form} error={errors.registrationForm}>
          <SegmentedControl<ApiRegistrationForm>
            value={draft.registrationForm}
            options={[
              { key: REGISTRATION_FORM.individual, label: 'Cá nhân' },
              { key: REGISTRATION_FORM.household, label: 'Các thành viên hộ gia đình' },
            ]}
            onChange={chooseForm}
          />
        </ControlLabel>
        {draft.registrationForm === REGISTRATION_FORM.household ? <HouseholdMembersList openIdx={openIdx} setOpenIdx={setOpenIdx} /> : null}
      </FieldGroup>

      <FieldGroup title="Cam kết an toàn thực phẩm" onLayout={place.at('commit')}>
        <Checkbox checked={draft.foodSafetyCommitment} onChange={(v) => set('foodSafetyCommitment', v)} error={errors.foodSafetyCommitment}>
          <Text style={{ fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21, color: colors.ink }}>
            Tôi cam kết bảo đảm điều kiện an toàn thực phẩm khi kinh doanh đồ ăn, thức uống, theo quy định cho hộ kinh doanh nhỏ lẻ.
          </Text>
        </Checkbox>
      </FieldGroup>
    </WizardStep>
  );
}

/* ------------------------------------------------------------------ 4 · business */

/** V06 (REG-01, step 4/5): Mẫu số 1 mục 3–5, the business lines, the capital and the tax details. */
export function RegistrationBusinessStep() {
  const draft = useNewRegistrationStore();
  const [errors, setErrors] = useState<Errors>({});
  const place = useScrollToProblem<'lines' | 'capital' | 'tax'>(['lines', 'capital', 'tax']);
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => {
    draft.setField(key as never, value as never);
    setErrors((e) => ({ ...e, [key as string]: undefined }));
  };
  const capital = parseVndAmount(draft.capitalAmount);
  const fullForm = draft.entryRoute === ENTRY_ROUTE.newRegistration;

  const submit = () => {
    const n: Errors = {};
    const named = draft.businessLines.filter((l) => l.lineName.trim());
    const main = named.filter((l) => l.isMain);
    if (named.length === 0) n.businessLines = 'HKD-06: Kê khai ít nhất một ngành, nghề kinh doanh.';
    else if (fullForm && (main.length !== 1 || !/^\d{4}$/.test(main[0]!.lineCode))) n.businessLines = 'HKD-06: Chọn đúng một ngành chính từ danh mục (mã ngành cấp 4).';
    if (fullForm && capital == null) n.capitalAmount = 'Nhập vốn kinh doanh.';
    if (draft.laborCount.trim() && !/^\d+$/.test(draft.laborCount.trim())) n.laborCount = 'HKD-08: Số lao động phải là số nguyên không âm.';
    setErrors(n);
    if (Object.values(n).some(Boolean)) return place.reveal({ lines: !!n.businessLines, capital: !!n.capitalAmount, tax: !!n.laborCount });
    goStep('documents');
  };

  return (
    <WizardStep step="business" hint="Theo mục 3–5 của Mẫu số 1." scrollRef={place.scroll} footer={<StepFooter next={{ label: 'Tiếp tục', onPress: submit }} />}>
      <View style={{ gap: 12 }} onLayout={(e) => place.at('lines')(e.nativeEvent.layout.y)}>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 18, lineHeight: 24, letterSpacing: -0.2, color: colors.ink }}>
          {FORM68_SECTIONS.lines}
        </Text>
        <BusinessLinesList lines={draft.businessLines} onChange={(lines) => set('businessLines', lines)} error={errors.businessLines} />
      </View>

      {fullForm ? (
        <>
          <FieldGroup title={FORM68_SECTIONS.capital} onLayout={place.at('capital')}>
            <TextField
              label="Tổng số vốn"
              value={draft.capitalAmount}
              onChangeText={(v) => set('capitalAmount', v.replace(/[^\d]/g, ''))}
              error={errors.capitalAmount}
              keyboardType="number-pad"
              trailing={<Text style={{ fontFamily: fonts.semibold, color: colors.muted }}>đ</Text>}
              hint={capital != null ? undefined : 'Số tiền, không dấu chấm'}
            />
            {capital != null && !errors.capitalAmount ? (
              <View accessible accessibilityLabel={`Vốn kinh doanh ${formatVnd(capital)}, bằng chữ: ${vndInWords(capital)}`} style={{ marginTop: -8, gap: 4 }}>
                <Text maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit style={[sign.title, tabular, { color: colors.primary }]}>
                  {formatVnd(capital)}
                </Text>
                <Text style={[text.footnote, { color: colors.muted }]}>Bằng chữ: {vndInWords(capital)}</Text>
              </View>
            ) : null}
          </FieldGroup>

          <FieldGroup title={FORM68_SECTIONS.tax} onLayout={place.at('tax')}>
            <TextField label="5.1. Địa chỉ nhận thông báo thuế" optional value={draft.taxNoticeAddress} onChangeText={(v) => set('taxNoticeAddress', v)} placeholder="Nếu khác trụ sở" />
            <DateField label="5.2. Ngày bắt đầu hoạt động" optional value={draft.plannedStartDate} onChange={(v) => set('plannedStartDate', v)} />
            <TextField label="5.3. Tổng số lao động (dự kiến)" optional value={draft.laborCount} onChangeText={(v) => set('laborCount', v.replace(/[^\d]/g, ''))} error={errors.laborCount} keyboardType="number-pad" />
            <View style={{ gap: 4 }}>
              <Text style={{ fontFamily: fonts.semibold, fontSize: 15, color: colors.ink }}>5.4. Phương pháp tính thuế GTGT: {draft.vatMethod === VAT_METHOD.presumptive ? 'Phương pháp khoán' : 'Phương pháp kê khai'}</Text>
              <Text style={[text.footnote, { color: colors.muted }]}>Phương pháp khoán chỉ áp dụng khi phường cho phép theo quy định thuế hiện hành.</Text>
            </View>
          </FieldGroup>
        </>
      ) : null}
    </WizardStep>
  );
}

/** Mẫu số 1 mục 7: the members table as folding rows (the owner first), the ten columns as fields. */
function HouseholdMembersList({ openIdx, setOpenIdx }: { openIdx: number | null; setOpenIdx: (i: number | null) => void }) {
  const draft = useNewRegistrationStore();
  return (
    <View style={{ gap: 12 }}>
      {draft.householdMembers.length > 0 ? (
        <View style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.sunken, overflow: 'hidden' }}>
          {draft.householdMembers.map((m, i) => {
            const open = openIdx === i;
            const upd = (patch: Parameters<typeof draft.updateHouseholdMember>[1]) => draft.updateHouseholdMember(i, patch);
            return (
              <View key={i} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: colors.separator }}>
                <ListRow
                  title={m.fullName.trim() || (i === 0 ? 'Chủ hộ (dòng 1)' : `Thành viên ${i + 1}`)}
                  subtitle={[m.relationshipToOwner, m.capitalContribution ? formatVnd(parseVndAmount(m.capitalContribution) ?? 0) : null].filter(Boolean).join(', ') || 'Chưa điền'}
                  icon={{ sf: 'person.fill', md: 'person' }}
                  onPress={() => setOpenIdx(open ? null : i)}
                  chevron={false}
                  accessory={<Icon sf={open ? 'chevron.up' : 'chevron.down'} md={open ? 'expand_less' : 'expand_more'} size={14} color={colors.muted} />}
                />
                {open ? (
                  <View style={{ gap: 14, paddingHorizontal: 16, paddingBottom: 16 }}>
                    <TextField label="Họ tên" value={m.fullName} onChangeText={(v) => upd({ fullName: v })} autoCapitalize="words" />
                    <DateField label="Ngày sinh" optional value={m.dateOfBirth} onChange={(v) => upd({ dateOfBirth: v })} maximumDate={new Date()} />
                    <ControlLabel label="Giới tính">
                      <SegmentedControl<ApiOwnerGender>
                        value={m.gender || null}
                        options={[
                          { key: OWNER_GENDER.male, label: 'Nam' },
                          { key: OWNER_GENDER.female, label: 'Nữ' },
                        ]}
                        onChange={(v) => upd({ gender: v })}
                      />
                    </ControlLabel>
                    <TextField label="Quan hệ với chủ hộ" optional value={m.relationshipToOwner} onChangeText={(v) => upd({ relationshipToOwner: v })} placeholder="Ví dụ: Vợ, Con" />
                    <TextField label="Số định danh cá nhân" optional value={m.idNumber} onChangeText={(v) => upd({ idNumber: v.replace(/[^\d]/g, '') })} keyboardType="number-pad" maxLength={12} />
                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <View style={{ flex: 1 }}>
                        <TextField label="Quốc tịch" optional value={m.nationality} onChangeText={(v) => upd({ nationality: v })} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <TextField label="Dân tộc" optional value={m.ethnicity} onChangeText={(v) => upd({ ethnicity: v })} />
                      </View>
                    </View>
                    <TextField label="Nơi thường trú" optional value={m.permanentAddress} onChangeText={(v) => upd({ permanentAddress: v })} multiline />
                    <TextField label="Nơi ở hiện tại" optional value={m.currentAddress} onChangeText={(v) => upd({ currentAddress: v })} multiline />
                    <TextField label="Vốn góp" optional value={m.capitalContribution} onChangeText={(v) => upd({ capitalContribution: v.replace(/[^\d]/g, '') })} keyboardType="number-pad" trailing={<Text style={{ fontFamily: fonts.semibold, color: colors.muted }}>đ</Text>} />
                    <Pressable
                      onPress={() => {
                        draft.removeHouseholdMember(i);
                        setOpenIdx(null);
                      }}
                      accessibilityRole="button"
                      style={{ alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }}
                    >
                      <Icon sf="trash" md="delete" size={16} color={colors.danger} />
                      <Text style={{ fontFamily: fonts.semibold, fontSize: 15, color: colors.danger }}>Bỏ dòng này</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
      <Button
        label="Thêm thành viên hộ gia đình"
        variant="secondary"
        icon={{ sf: 'person.badge.plus', md: 'person_add' }}
        onPress={() => {
          draft.addHouseholdMember();
          setOpenIdx(draft.householdMembers.length);
        }}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ 5 · documents + review + submit */

/** V07 (REG-01/02/04, step 5/5): the remaining documents, a last look at everything, then submit. */
export function RegistrationDocumentsStep() {
  const draft = useNewRegistrationStore();
  const queryClient = useQueryClient();
  const close = useCloseFlow();
  const { wards } = useWards();
  const docs = useDocPicker(false);
  const [sending, setSending] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string>();
  // Every finding of a refused filing (HKD-xx), each a link to the step holding its field.
  const [problems, setProblems] = useState<FilingProblem[]>([]);
  const [done, setDone] = useState<{ id: number; edited: boolean; ward: string; feeDue: number | null } | null>(null);
  const household = draft.entryRoute !== ENTRY_ROUTE.exemptItinerant;
  const commitmentList = household ? commitments(draft.registrationForm === REGISTRATION_FORM.household, draft.noFixedLocation) : [];
  const required: EvidenceSlot[] = [
    ...requiredSlots(draft.householdMembers, draft.registrationForm === REGISTRATION_FORM.household),
    // Lối vào A: the photo of the certificate the household already holds.
    ...(draft.entryRoute === ENTRY_ROUTE.existingCertificate ? [{ slot: EVIDENCE_TYPE.businessCertificate, type: EVIDENCE_TYPE.businessCertificate, label: EVIDENCE_LABELS[EVIDENCE_TYPE.businessCertificate] }] : []),
  ];
  const missing = missingSlots(required, (slot) => draft.evidence.some((e) => evidenceSlot(e) === slot));
  const editing = draft.registrationId != null;
  const optional: EvidenceSlot[] = ([EVIDENCE_TYPE.addressProof, EVIDENCE_TYPE.other] as ApiEvidenceType[]).map((t) => ({ slot: t, type: t, label: EVIDENCE_LABELS[t] }));
  const ward = wards.find((w) => w.unitId === draft.wardUnitId);

  usePreventRemove(sending, () => showToast('Đang gửi hồ sơ, chờ một chút.', 'info'));

  if (done) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <ResultView
          title={done.feeDue ? 'Còn bước nộp lệ phí' : done.edited ? 'Đã gửi lại hồ sơ' : 'Đã nộp hồ sơ'}
          body={
            done.feeDue
              ? `${done.ward} thu lệ phí đăng ký ${formatVnd(done.feeDue)}. Hồ sơ được gửi tới phường ngay khi bạn thanh toán bằng mã QR.`
              : `${done.ward} sẽ xét và báo kết quả cho bạn qua thông báo.`
          }
          primary={{
            label: done.feeDue ? 'Nộp lệ phí' : 'Xem hồ sơ',
            onPress: () => {
              close();
              router.push(`/vendor/home/registrations/${done.id}` as Href);
            },
          }}
          secondary={{ label: 'Về trang chủ', onPress: close }}
        />
      </>
    );
  }

  const submit = async () => {
    setTried(true);
    if (!editing && missing.length) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(`Còn thiếu: ${missing.map((s) => s.label).join('; ')}.`);
      return;
    }
    if (commitmentList.some((c) => !draft[c.key])) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError('HKD-13: Xác nhận đủ các cam kết trong Giấy đề nghị đăng ký hộ kinh doanh.');
      return;
    }
    setError(undefined);
    setProblems([]);
    setSending(true);
    try {
      const reg = await submitRegistrationDraft();
      // Began as a voice interview? Keep the officer's [AI] label (no-op otherwise).
      await afterWizardFiled(reg);
      void queryClient.invalidateQueries({ queryKey: REGISTRATIONS_KEY });
      const result = { id: reg.registrationId, edited: editing, ward: ward?.unitName ?? 'Phường', feeDue: reg.feeDue?.amount ?? null };
      draft.reset();
      setDone(result);
    } catch (err) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      // Only once the application exists can a retry duplicate it; say that the retry is safe.
      const created = useNewRegistrationStore.getState().createdRegistrationId != null;
      setProblems(filingProblems(err));
      setError(`${err instanceof ApiError || err instanceof Error ? errorMessage(err) : 'Không nộp được hồ sơ.'}${created ? ' Hồ sơ đã được tạo: bấm nộp lần nữa để gửi nốt giấy tờ, không bị tạo hai lần.' : ''}`);
    } finally {
      setSending(false);
    }
  };

  const ownerFields = [draft.ownerDateOfBirth, draft.ownerGender, draft.ownerNationality.trim(), draft.idExpiryDate, draft.permanentAddress.trim()];
  const ownerMissing = ownerFields.filter((v) => !v).length;
  const capital = parseVndAmount(draft.capitalAmount);
  const members = draft.householdMembers.filter((m) => m.fullName.trim()).length;
  const mainLine = draft.businessLines.find((l) => l.isMain && l.lineName.trim()) ?? draft.businessLines.find((l) => l.lineName.trim());
  const lineCount = draft.businessLines.filter((l) => l.lineName.trim()).length;
  const routeLabel = draft.entryRoute === ENTRY_ROUTE.existingCertificate ? 'Đã có giấy chứng nhận' : draft.entryRoute === ENTRY_ROUTE.exemptItinerant ? 'Bán hàng rong, miễn đăng ký' : 'Đăng ký mới';
  const review: { title: string; value: string; step: StepKey; warn?: boolean }[] = [
    { title: 'Lối vào', value: `${routeLabel}, ${draft.vendorType === VENDOR_TYPE.fixedStorefront ? 'cửa hàng cố định' : 'lưu động'}`, step: 'type' },
    { title: 'Chủ hộ', value: ownerMissing ? `Thiếu ${ownerMissing} mục` : `Đủ ${ownerFields.length}/${ownerFields.length} mục`, step: 'owner', warn: ownerMissing > 0 },
    { title: 'Chủ thể', value: draft.registrationForm === REGISTRATION_FORM.household ? `Hộ gia đình, ${members} người` : 'Cá nhân', step: 'owner' },
    { title: 'Cam kết ATTP', value: draft.foodSafetyCommitment ? 'Đã cam kết' : 'Chưa cam kết', step: 'owner', warn: !draft.foodSafetyCommitment },
    { title: 'Tên hộ', value: draft.displayName.trim() ? (household ? householdBusinessName(draft.displayName) : draft.displayName.trim()) : 'Chưa điền', step: 'details', warn: !draft.displayName.trim() },
    { title: 'Phường/xã', value: ward?.unitName ?? 'Chưa chọn', step: 'details', warn: !ward },
    { title: 'Ngành chính', value: mainLine ? `${mainLine.lineCode ? `${mainLine.lineCode} ` : ''}${mainLine.lineName.trim()}${lineCount > 1 ? ` (+${lineCount - 1})` : ''}` : 'Chưa điền', step: 'business', warn: !mainLine },
    { title: 'Vốn', value: capital != null ? formatVnd(capital) : 'Chưa điền', step: 'business', warn: capital == null && draft.entryRoute === ENTRY_ROUTE.newRegistration },
  ];

  return (
    <WizardStep
      step="documents"
      hint={editing ? 'Giấy tờ đã nộp vẫn được giữ. Chỉ thêm nếu phường yêu cầu.' : 'Ảnh rõ, đủ bốn góc. JPG, PNG, WEBP hoặc PDF, tối đa 5 MB.'}
      footer={
        <StepFooter
          extra={
            error ? (
              <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: 12, borderRadius: radius.control, backgroundColor: colors.dangerTint }}>
                <Icon sf="exclamationmark.circle.fill" md="error" size={16} color={colors.danger} style={{ marginTop: 1 }} />
                <Text style={[text.footnote, { flex: 1, color: colors.onDanger }]}>{problems.length > 1 ? `Phường cần sửa ${problems.length} mục, xem danh sách bên trên.` : error}</Text>
              </View>
            ) : undefined
          }
          next={{ label: sending ? 'Đang gửi hồ sơ…' : editing ? 'Cập nhật và gửi lại' : 'Nộp hồ sơ', onPress: () => void submit(), loading: sending, disabled: sending }}
        />
      }
    >
      {problems.length > 0 ? (
        <ListGroup title="Phường cần sửa" footer="Bấm từng mục để mở bước có ô đó.">
          {problems.map((p, i) => (
            <ListRow
              key={`${p.field}-${i}`}
              title={p.message}
              subtitle={p.code ?? undefined}
              icon={{ sf: 'exclamationmark.circle.fill', md: 'error' }}
              tint={colors.danger}
              tileColor={colors.dangerTint}
              onPress={() => {
                const step = stepOfField(p.field);
                if (step !== 'documents') returnToStep(step);
              }}
            />
          ))}
        </ListGroup>
      ) : null}

      {commitmentList.length > 0 ? (
        <FieldGroup title={FORM68_SECTIONS.commitments} note={household && draft.registrationForm === REGISTRATION_FORM.household ? 'Thay mặt các thành viên hộ gia đình.' : undefined}>
          <CommitmentsGroup
            household={draft.registrationForm === REGISTRATION_FORM.household}
            noFixedLocation={draft.noFixedLocation}
            values={{ commitDataSharing: draft.commitDataSharing, commitEligibility: draft.commitEligibility, commitPremises: draft.commitPremises, commitTruthful: draft.commitTruthful }}
            onChange={(k, v) => draft.setField(k, v)}
          />
        </FieldGroup>
      ) : null}

      <View style={{ gap: 12 }}>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 18, lineHeight: 24, letterSpacing: -0.2, color: colors.ink }}>
          Giấy tờ
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {[...required, ...optional].map((s) => (
            <DocTile key={s.slot} label={s.oneOf ? `${s.label} (1 trong 2)` : s.label} type={s.type} slot={s.slot} required={required.includes(s)} missing={tried && !editing && missing.includes(s)} onPick={() => void docs.choose(s.type, true, s)} />
          ))}
        </View>
        {docs.error ? <Text style={[text.footnote, { color: colors.onDanger }]}>{docs.error}</Text> : null}
      </View>

      {/* The application as the slip that goes to the ward: the sign's name on top, every answer under the tear line */}
      <View style={{ gap: 12 }}>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 18, lineHeight: 24, letterSpacing: -0.2, color: colors.ink }}>
          Xem lại trước khi nộp
        </Text>
        <Pass
          head={
            <View style={{ gap: 4 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 13.5, color: colors.muted }}>{household ? 'Giấy đề nghị đăng ký hộ kinh doanh (Mẫu số 1)' : 'Hồ sơ người bán'} gửi {ward?.unitName ?? 'phường'}</Text>
              <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={[sign.title, { color: draft.displayName.trim() ? colors.ink : colors.line }]}>
                {draft.displayName.trim() ? (household ? householdBusinessName(draft.displayName) : draft.displayName.trim().toLocaleUpperCase('vi-VN')) : 'CHƯA CÓ TÊN'}
              </Text>
            </View>
          }
          stub={
            <View style={{ marginHorizontal: -20, marginBottom: -18 }}>
              {review.map((r, i) => (
                <Pressable
                  key={r.title}
                  onPress={() => returnToStep(r.step)}
                  accessibilityRole="button"
                  accessibilityLabel={`${r.title}: ${r.value}${r.warn ? ', cần xem lại' : ''}. Sửa`}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: pressed ? colors.pressed : 'transparent', borderTopWidth: i ? 1 : 0, borderTopColor: colors.separator })}
                >
                  <Text style={[text.subhead, { width: '36%', fontFamily: fonts.regular, color: colors.muted }]}>{r.title}</Text>
                  <Text style={[text.subhead, tabular, { flex: 1, textAlign: 'right', color: r.warn ? colors.onMango : colors.ink }]}>{r.value}</Text>
                  {r.warn ? <Icon sf="exclamationmark.circle.fill" md="error" size={16} color={colors.mango} /> : null}
                  <Icon sf="chevron.right" md="chevron_right" size={12} color={colors.muted} />
                </Pressable>
              ))}
            </View>
          }
        />
        <Text style={[text.footnote, { color: colors.muted }]}>Mục còn thiếu vẫn nộp được; phường có thể yêu cầu bổ sung.</Text>
      </View>
      {docs.sheet}
    </WizardStep>
  );
}
