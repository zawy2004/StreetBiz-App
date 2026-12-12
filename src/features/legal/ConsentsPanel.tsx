import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Text, View } from 'react-native';

import { Button } from '@/components/common/Button';
import { showToast } from '@/components/feedback/Toast';
import { consentApi, errorMessage, type ConsentPurpose } from '@/core/api';
import { useAuthStore } from '@/store/auth-store';
import { colors, fonts, radius, shadow, text } from '@/theme';
import { formatVietnamDate } from '@/utils/format';

const KEY = ['me', 'consents'];

/** Bước 10: the signed-in person's consents; each is granted or withdrawn on its own. */
export function ConsentsPanel() {
  const signedIn = useAuthStore((s) => s.user != null);
  const client = useQueryClient();
  const consents = useQuery({ queryKey: KEY, queryFn: consentApi.list, enabled: signedIn });
  const change = useMutation({
    mutationFn: ({ purpose, grant }: { purpose: ConsentPurpose; grant: boolean }) =>
      grant ? consentApi.grant(purpose) : consentApi.withdraw(purpose),
    onSuccess: (data, { grant }) => {
      client.setQueryData(KEY, data);
      showToast(grant ? 'Đã ghi nhận đồng ý' : 'Đã rút lại đồng ý');
    },
    onError: (err) => showToast(errorMessage(err)),
  });
  if (!signedIn || !consents.data) return null;

  return (
    <View style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: colors.card, boxShadow: shadow.card, padding: 16, gap: 12 }}>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.heavy, fontSize: 17, color: colors.ink }}>
        Đồng ý của bạn
      </Text>
      {consents.data.map((c) => (
        <View key={c.purpose} style={{ gap: 6 }}>
          <Text style={[text.callout, { color: colors.ink, fontFamily: fonts.semibold }]}>{c.label}</Text>
          <Text style={[text.footnote, { color: colors.muted }]}>
            {c.granted
              ? `Đã đồng ý ngày ${formatVietnamDate(c.grantedAt!)} (phiên bản ${c.version})`
              : c.withdrawnAt
                ? `Đã rút lại ngày ${formatVietnamDate(c.withdrawnAt)}`
                : 'Chưa đồng ý'}
          </Text>
          <Button
            label={c.granted ? 'Rút lại' : 'Đồng ý'}
            variant={c.granted ? 'secondary' : 'primary'}
            loading={change.isPending && change.variables?.purpose === c.purpose}
            onPress={() => change.mutate({ purpose: c.purpose, grant: !c.granted })}
          />
        </View>
      ))}
    </View>
  );
}
