import { useMutation } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { SheetOption } from '@/components/common/SheetOption';
import { Banner } from '@/components/feedback/Banner';
import { StateView } from '@/components/feedback/StateView';
import { showToast } from '@/components/feedback/Toast';
import { TextField } from '@/components/forms/TextField';
import { Screen } from '@/components/layout/Screen';
import { ApiError, commerceApi, errorMessage, type ContentReportReason } from '@/core/api';
import { signInHref } from '@/features/authentication/sign-in-return';
import { useAuthStore } from '@/store/auth-store';
import { colors, radius, text } from '@/theme';

export const CONTENT_REPORT_REASONS: { value: ContentReportReason; label: string }[] = [
  { value: 'MISLEADING', label: 'Thông tin hoặc hình ảnh sai sự thật' },
  { value: 'INAPPROPRIATE', label: 'Nội dung phản cảm, xúc phạm' },
  { value: 'UNSAFE_OR_ILLEGAL', label: 'Món hàng không an toàn hoặc bị cấm' },
  { value: 'COUNTERFEIT', label: 'Hàng giả, gian lận' },
  { value: 'OTHER', label: 'Lý do khác' },
];

const DETAIL_MAX = 400;
const OTHER_MIN = 10;

/** The customer's words for each refusal the server can give; anything else is the server's own message. */
export function contentReportError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) {
      const minutes = Math.max(1, Math.ceil((error.retryAfterSeconds ?? 60) / 60));
      return `Bạn đã gửi quá nhiều báo cáo. Hãy thử lại sau khoảng ${minutes} phút.`;
    }
    if (error.status === 409) return 'Bạn đã báo cáo nội dung này, báo cáo đang được xem xét.';
    if (error.status === 404) return 'Nội dung này không còn hiển thị nên không thể báo cáo.';
  }
  return errorMessage(error);
}

/** Opens the report page for a stall or a dish (REV-03). */
export function openContentReport(contentType: 'STOREFRONT' | 'MENU_ITEM', targetId: number, name: string) {
  router.push({ pathname: '/customer/explore/content-report', params: { contentType, targetId: String(targetId), name } } as unknown as Href);
}

/**
 * REV-03 Báo cáo nội dung: a stall or dish whose listing is false, offensive, unsafe or fake, sent
 * to the platform's moderators (not the ward: a sidewalk violation is "Phản ánh"). Signed-in only,
 * so a report can be checked and is not repeated.
 */
export function ContentReportScreen() {
  const params = useLocalSearchParams<{ contentType?: string; targetId?: string; name?: string }>();
  const user = useAuthStore((s) => s.user);
  const contentType = params.contentType;
  const targetId = Number(params.targetId);
  const name = params.name?.trim() ?? '';
  const [reason, setReason] = useState<ContentReportReason>();
  const [detail, setDetail] = useState('');
  const valid = (contentType === 'STOREFRONT' || contentType === 'MENU_ITEM') && Number.isSafeInteger(targetId) && targetId > 0;
  const what = contentType === 'STOREFRONT' ? 'quán' : 'món';

  const submit = useMutation({
    mutationFn: () => {
      const input = { reasonCode: reason!, detail: detail.trim() || null };
      return contentType === 'STOREFRONT' ? commerceApi.reportStorefront(targetId, input) : commerceApi.reportMenuItem(targetId, input);
    },
    onSuccess: () => {
      showToast('Đã gửi báo cáo tới quản trị viên');
      router.back();
    },
  });

  if (!valid) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Báo cáo nội dung' }} />
        <StateView icon={{ sf: 'flag', md: 'flag' }} title="Không xác định được nội dung cần báo cáo" body="Hãy mở quán hoặc món muốn báo cáo rồi chọn “Báo cáo”." />
      </Screen>
    );
  }
  if (!user) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Báo cáo nội dung' }} />
        <StateView
          icon={{ sf: 'person.crop.circle', md: 'account_circle' }}
          title="Đăng nhập để báo cáo"
          body="Báo cáo gắn với tài khoản của bạn để quản trị viên có thể xác minh và tránh báo cáo lặp."
          action={{ label: 'Đăng nhập', onPress: () => router.push(signInHref(true) as Href) }}
        />
      </Screen>
    );
  }

  const needsDetail = reason === 'OTHER';
  const detailError = needsDetail && detail.trim().length < OTHER_MIN ? `Hãy mô tả lý do, tối thiểu ${OTHER_MIN} ký tự.` : undefined;
  const canSend = Boolean(reason) && !detailError && !submit.isPending;

  return (
    <Screen
      gap={18}
      footer={<Button label="Gửi báo cáo" variant="danger" size={56} disabled={!canSend} loading={submit.isPending} onPress={() => submit.mutate()} />}
    >
      <Stack.Screen options={{ title: `Báo cáo ${what}` }} />
      <View style={{ gap: 4 }}>
        <Text style={[text.caption, { color: colors.muted }]}>{contentType === 'STOREFRONT' ? 'Quán' : 'Món'}</Text>
        <Text accessibilityRole="header" style={[text.title2, { color: colors.ink }]}>{name || `#${targetId}`}</Text>
      </View>
      <View style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={[text.headline, { color: colors.ink }]}>Vì sao bạn báo cáo?</Text>
        <View accessibilityRole="radiogroup" style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, overflow: 'hidden' }}>
          {CONTENT_REPORT_REASONS.map((r, i) => (
            <SheetOption
              key={r.value}
              title={r.label}
              selected={reason === r.value}
              last={i === CONTENT_REPORT_REASONS.length - 1}
              onPress={() => {
                submit.reset();
                setReason(r.value);
              }}
            />
          ))}
        </View>
      </View>
      <TextField
        label={needsDetail ? 'Mô tả lý do (bắt buộc)' : 'Mô tả thêm'}
        optional={!needsDetail}
        value={detail}
        onChangeText={(v) => {
          submit.reset();
          setDetail(v.slice(0, DETAIL_MAX));
        }}
        placeholder="VD: Ảnh trên trang không đúng món đang bán."
        multiline
        maxLength={DETAIL_MAX}
        hint={reason && detailError ? detailError : `${detail.length}/${DETAIL_MAX} ký tự`}
      />
      {submit.isError ? (
        <Text accessibilityRole="alert" style={[text.subhead, { color: colors.onDanger }]}>{contentReportError(submit.error)}</Text>
      ) : null}
      <Banner tone="neutral">
        Báo cáo này gửi quản trị viên nền tảng. Nếu quán lấn chiếm vỉa hè hay bán sai giờ, hãy dùng “Phản ánh” để gửi phường.
      </Banner>
    </Screen>
  );
}
