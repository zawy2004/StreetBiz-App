import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Pressable } from 'react-native';

import { showToast } from '@/components/feedback/Toast';
import { colors } from '@/theme';
import { Icon } from './Icon';

/** Copies text and says so; a refusal is said too, since long-press still works. */
export async function copyText(value: string, what: string) {
  try {
    await Clipboard.setStringAsync(value);
    void Haptics.selectionAsync().catch(() => undefined);
    showToast(`Đã sao chép ${what}`);
  } catch {
    showToast(`Không sao chép được ${what}. Nhấn giữ vào chữ để sao chép.`, 'error');
  }
}

/**
 * A 44pt round button that copies one value (account number, transfer content, transaction
 * code…). `what` names the value in the label and the toast, lower case: "mã giao dịch".
 */
export function CopyButton({ value, what }: { value: string; what: string }) {
  return (
    <Pressable
      onPress={() => void copyText(value, what)}
      accessibilityRole="button"
      accessibilityLabel={`Sao chép ${what}`}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? colors.pressed : 'transparent',
      })}
    >
      <Icon sf="doc.on.doc" md="content_copy" size={18} color={colors.muted} />
    </Pressable>
  );
}
