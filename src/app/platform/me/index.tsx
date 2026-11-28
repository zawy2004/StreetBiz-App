import { router, type Href } from 'expo-router';

import { ListGroup, ListRow } from '@/components/common/ListGroup';
import { AccountScreen } from '@/features/account-management/AccountScreens';
import { colors } from '@/theme';

/** The administrator's own tab: the shared account screen plus the platform settings it owns. */
export default function AccountTab() {
  return (
    <AccountScreen>
      <ListGroup title="Cấu hình nền tảng">
        <ListRow title="Chính sách thuế" subtitle="Ngưỡng, tỷ lệ, hạn thông báo của phần thuế" icon={{ sf: 'percent', md: 'percent' }} tint={colors.sign} tileColor={colors.signTint} onPress={() => router.push('/platform/me/tax-policies' as Href)} />
      </ListGroup>
    </AccountScreen>
  );
}
