import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Card, SectionHeader } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { showToast } from '@/components/feedback/Toast';
import { DateField } from '@/components/forms/DateField';
import { TextField } from '@/components/forms/TextField';
import { errorMessage, REGISTRATION_FORM, vendorRegistrationApi, type ApiFoodSafety, type ApiRegistration } from '@/core/api';
import { colors, text } from '@/theme';
import { formatVietnamDate } from '@/utils/format';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Bước 7: ATTP-01 (street food signs a commitment) and ATTP-02 (other food holds a certificate). */
function FoodSafety({ registrationId, editable }: { registrationId: number; editable: boolean }) {
  const client = useQueryClient();
  const key = ['vendor-registrations', registrationId, 'food-safety'];
  const query = useQuery({ queryKey: key, queryFn: () => vendorRegistrationApi.getFoodSafety(registrationId) });
  const [number, setNumber] = useState('');
  const [issuedOn, setIssuedOn] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const done = (data: ApiFoodSafety, message: string) => {
    client.setQueryData(key, data);
    showToast(message);
  };
  const sign = useMutation({
    mutationFn: () => vendorRegistrationApi.signFoodSafetyCommitment(registrationId),
    onSuccess: (data) => done(data, 'Đã ký bản cam kết an toàn thực phẩm'),
    onError: (err) => showToast(errorMessage(err)),
  });
  const certify = useMutation({
    mutationFn: () =>
      vendorRegistrationApi.setFoodSafetyCertificate(registrationId, { certificateNumber: number.trim(), issuedOn, expiresOn }),
    onSuccess: (data) => done(data, 'Đã lưu giấy chứng nhận an toàn thực phẩm'),
    onError: (err) => showToast(errorMessage(err)),
  });
  const data = query.data;
  if (!data || data.mode === 'NOT_APPLICABLE') return null;

  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" style={[text.headline, { color: colors.ink }]}>
        An toàn thực phẩm — {data.modeLabel}
      </Text>
      {data.notices.map((n) => (
        <Text key={n.code} style={[text.footnote, { color: colors.ink }]}>
          {n.code}: {n.message}
        </Text>
      ))}
      {data.mode === 'COMMITMENT' ? (
        data.commitmentAt ? (
          <>
            <Text style={[text.callout, { color: colors.ink }]}>Đã ký cam kết ngày {formatVietnamDate(data.commitmentAt)}.</Text>
            <Button
              label="Tải bản cam kết (PDF)"
              variant="secondary"
              icon={{ sf: 'arrow.down.doc', md: 'download' }}
              onPress={() =>
                void shareProtectedFile(
                  `/vendor/registrations/${registrationId}/food-safety/commitment`,
                  `cam-ket-attp-${registrationId}.pdf`,
                  'application/pdf',
                )
              }
            />
          </>
        ) : (
          <>
            <Text style={[text.footnote, { color: colors.muted }]}>
              Chưa có mẫu thống nhất – Điều 17 NĐ 46/2026. StreetBiz lập bản cam kết theo nội dung chung; bạn ký ngay trong ứng dụng.
            </Text>
            {editable ? <Button label="Ký bản cam kết" variant="sign" loading={sign.isPending} onPress={() => sign.mutate()} /> : null}
          </>
        )
      ) : (
        <>
          {data.certificateNumber ? (
            <Text style={[text.callout, { color: colors.ink }]}>
              Giấy chứng nhận số {data.certificateNumber}, hết hạn {formatVietnamDate(data.certificateExpiresOn ?? '')}. Ảnh giấy tải lên ở phần giấy tờ.
            </Text>
          ) : null}
          {editable ? (
            <>
              <TextField label="Số giấy chứng nhận" value={number} onChangeText={setNumber} maxLength={50} />
              <DateField label="Ngày cấp" value={issuedOn} onChange={setIssuedOn} />
              <DateField label="Ngày hết hạn" value={expiresOn} onChange={setExpiresOn} />
              <Button
                label="Lưu giấy chứng nhận"
                variant="secondary"
                disabled={!number.trim() || !issuedOn || !expiresOn}
                loading={certify.isPending}
                onPress={() => certify.mutate()}
              />
            </>
          ) : null}
        </>
      )}
    </View>
  );
}

/** Bước 7: the filer (HKD-11) and, for a household, the authorisation template (HKD-10). */
export function RegistrationParties({ registration, editable }: { registration: ApiRegistration; editable: boolean }) {
  const id = registration.registrationId;
  const filer = useQuery({
    queryKey: ['vendor-registrations', id, 'filer'],
    queryFn: () => vendorRegistrationApi.getFiler(id),
  }).data;
  const household = registration.registrationForm === REGISTRATION_FORM.household;

  return (
    <Card style={{ gap: 14, padding: 18 }}>
      <SectionHeader title="Người nộp và điều kiện kèm theo" />
      <FoodSafety registrationId={id} editable={editable} />
      {filer ? (
        <Text style={[text.callout, { color: colors.ink }]}>
          Nộp thay chủ hộ {filer.ownerName} ({filer.ownerPhoneMasked}).{' '}
          {filer.ownerConfirmedAt
            ? `Chủ hộ đã xác nhận ngày ${formatVietnamDate(filer.ownerConfirmedAt)}.`
            : 'Chờ chủ hộ xác nhận trong tài khoản của mình (không gửi SMS).'}
        </Text>
      ) : null}
      {household && editable ? (
        <View style={{ gap: 8 }}>
          <Text style={[text.footnote, { color: colors.muted }]}>
            Hộ kinh doanh cần biên bản họp hoặc văn bản ủy quyền cho chủ hộ (HKD-10). Tải mẫu đã điền sẵn thành viên, in, ký rồi tải lên.
          </Text>
          <Button
            label="Tải mẫu ủy quyền (DOCX)"
            variant="secondary"
            icon={{ sf: 'arrow.down.doc', md: 'download' }}
            onPress={() => void shareProtectedFile(`/vendor/registrations/${id}/household-authorization-template`, `uy-quyen-chu-ho-${id}.docx`, DOCX)}
          />
        </View>
      ) : null}
    </Card>
  );
}

/** Bước 7 (HKD-11): files someone else made in the caller's name, confirmed here (no SMS). */
export function FilingConsents() {
  const client = useQueryClient();
  const key = ['vendor-registrations', 'filing-consents'];
  const query = useQuery({ queryKey: key, queryFn: vendorRegistrationApi.listFilingConsents });
  const confirm = useMutation({
    mutationFn: vendorRegistrationApi.confirmFiling,
    onSuccess: () => {
      showToast('Đã xác nhận. Người nộp thay có thể nộp hồ sơ.');
      void client.invalidateQueries({ queryKey: key });
    },
    onError: (err) => showToast(errorMessage(err)),
  });
  const pending = (query.data ?? []).filter((c) => !c.confirmedAt);
  if (pending.length === 0) return null;

  return (
    <Card style={{ gap: 12, padding: 18 }}>
      <SectionHeader title="Hồ sơ người khác nộp thay bạn" />
      {pending.map((c) => (
        <View key={c.registrationId} style={{ gap: 8 }}>
          <Text style={[text.callout, { color: colors.ink }]}>
            {c.displayName} — {c.filerName}
            {c.relationship ? ` (${c.relationship})` : ''} nộp thay, bạn là chủ hộ.
          </Text>
          <Button
            label="Xác nhận tôi là chủ hộ"
            loading={confirm.isPending && confirm.variables === c.registrationId}
            onPress={() => confirm.mutate(c.registrationId)}
          />
        </View>
      ))}
    </Card>
  );
}
