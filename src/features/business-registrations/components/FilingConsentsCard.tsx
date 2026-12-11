import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { showToast } from '@/components/feedback/Toast';
import { errorMessage, vendorRegistrationApi } from '@/core/api';
import { colors, fonts, radius, text } from '@/theme';

export const filingConsentsKey = ['vendor-registrations', 'filing-consents'] as const;

/**
 * Bước 7 (HKD-11): files someone else made in the caller's name. The household head confirms here,
 * in their own account; nothing is sent by SMS. Same words as the web client.
 */
export function FilingConsentsCard() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: filingConsentsKey, queryFn: vendorRegistrationApi.listFilingConsents });
  const confirm = useMutation({
    mutationFn: vendorRegistrationApi.confirmFiling,
    onSuccess: () => {
      showToast('Đã xác nhận. Người nộp thay có thể nộp hồ sơ.');
      void client.invalidateQueries({ queryKey: filingConsentsKey });
    },
    onError: (err) => showToast(errorMessage(err), 'error'),
  });
  const pending = (query.data ?? []).filter((c) => !c.confirmedAt);
  if (pending.length === 0) return null;

  return (
    <View style={{ gap: 12, padding: 18, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.mangoTint, borderWidth: 1.5, borderColor: colors.sticker }}>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 19, lineHeight: 25, color: colors.onMango }}>
        Hồ sơ người khác nộp thay bạn
      </Text>
      {pending.map((c) => (
        <View key={c.registrationId} style={{ gap: 8 }}>
          <Text style={[text.callout, { color: colors.onMango }]}>
            <Text style={{ fontFamily: fonts.bold }}>{c.displayName}</Text> — {c.filerName}
            {c.relationship ? ` (${c.relationship})` : ''} nộp thay, bạn là chủ hộ.
          </Text>
          <Button
            label="Xác nhận tôi là chủ hộ"
            loading={confirm.isPending && confirm.variables === c.registrationId}
            onPress={() => confirm.mutate(c.registrationId)}
          />
        </View>
      ))}
    </View>
  );
}
