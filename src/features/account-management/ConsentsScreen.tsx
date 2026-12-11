import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, type Href } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Card } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { ErrorState, ListSkeleton } from '@/components/feedback/States';
import { showToast } from '@/components/feedback/Toast';
import { Screen } from '@/components/layout/Screen';
import { consentApi, errorMessage, type ApiConsent, type ConsentPurpose } from '@/core/api';
import { DATA_POLICY_ROUTE } from '@/features/legal/legal-content';
import { colors, fonts, text } from '@/theme';
import { formatVietnamDate } from '@/utils/format';

const KEY = ['me', 'consents'] as const;

/** The line under a consent: when it was given (and which policy version) or withdrawn. */
export function consentLine(c: ApiConsent): string {
  if (c.granted) return `Đã đồng ý ngày ${formatVietnamDate(c.grantedAt)} (phiên bản ${c.version})`;
  if (c.withdrawnAt) return `Đã rút lại ngày ${formatVietnamDate(c.withdrawnAt)}`;
  return 'Chưa đồng ý';
}

/**
 * Bước 10 "Đồng ý của bạn": each purpose (xử lý hồ sơ, lưu ảnh CCCD, dân tộc, ảnh chân dung)
 * granted or withdrawn on its own. Withdrawing "Dân tộc" clears the value, "Ảnh chân dung" deletes
 * the portrait. Same as the web's panel under the data policy.
 */
export function ConsentsScreen() {
  const client = useQueryClient();
  const consents = useQuery({ queryKey: KEY, queryFn: consentApi.list });
  const change = useMutation({
    mutationFn: ({ purpose, grant }: { purpose: ConsentPurpose; grant: boolean }) =>
      grant ? consentApi.grant(purpose) : consentApi.withdraw(purpose),
    onSuccess: (data, { grant }) => {
      client.setQueryData(KEY, data);
      showToast(grant ? 'Đã ghi nhận đồng ý.' : 'Đã rút lại đồng ý.');
    },
    onError: (err) => showToast(errorMessage(err), 'error'),
  });

  return (
    <Screen gap={16}>
      <Stack.Screen options={{ title: 'Đồng ý xử lý dữ liệu' }} />
      <Pressable accessibilityRole="link" onPress={() => router.push(DATA_POLICY_ROUTE as Href)}>
        <Text style={[text.callout, { color: colors.primary, fontFamily: fonts.bold }]}>Đọc Chính sách xử lý dữ liệu cá nhân</Text>
      </Pressable>
      {consents.isPending ? (
        <ListSkeleton rows={4} height={72} />
      ) : consents.isError ? (
        <ErrorState title="Không tải được" error={consents.error} onRetry={() => void consents.refetch()} />
      ) : (
        <Card style={{ gap: 0, padding: 0 }}>
          {consents.data.map((c, i) => (
            <View key={c.purpose} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: colors.separator }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[text.callout, { fontFamily: fonts.bold, color: colors.ink }]}>{c.label}</Text>
                <Text style={[text.footnote, { color: colors.muted }]}>{consentLine(c)}</Text>
              </View>
              <Button
                label={c.granted ? 'Rút lại' : 'Đồng ý'}
                variant={c.granted ? 'secondary' : 'primary'}
                loading={change.isPending && change.variables?.purpose === c.purpose}
                onPress={() => change.mutate({ purpose: c.purpose, grant: !c.granted })}
              />
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
