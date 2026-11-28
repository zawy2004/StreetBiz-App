import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/common/Icon';
import { colors, fonts, radius, sign, tabular } from '@/theme';

/** "HH:mm" ⇄ a Date on an arbitrary day (only the clock matters). */
const toDate = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return new Date(2000, 0, 1, h ?? 8, m ?? 0);
};
const toTime = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

/**
 * A time of day with the platform's own picker, 24-hour: the compact wheel on iPhone, the Material
 * clock dialog on Android. Value and change are "HH:mm", the format the backend takes. `label` is
 * spoken only (the row it sits in names it on screen).
 */
export function TimeField({
  label,
  value,
  onChange,
  invalid,
}: {
  label: string;
  value: string;
  onChange: (time: string) => void;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const border = { borderWidth: invalid ? 1.5 : 1, borderColor: invalid ? colors.danger : colors.line };

  if (Platform.OS === 'ios') {
    return (
      <View accessibilityLabel={`${label}: ${value}`} style={[{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 4, borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.card }, border]}>
        <DateTimePicker
          value={toDate(value)}
          mode="time"
          display="compact"
          locale="vi-VN"
          accentColor={colors.cta}
          onValueChange={(_, d) => onChange(toTime(d))}
        />
      </View>
    );
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}. Đổi giờ`}
        style={({ pressed }) => [
          { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 12, borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: pressed ? colors.pressed : colors.card },
          border,
        ]}
      >
        <Icon sf="clock" md="schedule" size={16} color={colors.muted} />
        <Text style={[sign.price, tabular, { fontFamily: fonts.bold, color: colors.ink }]}>{value}</Text>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={toDate(value)}
          mode="time"
          presentation="dialog"
          is24Hour
          accentColor={colors.cta}
          positiveButton={{ label: 'Chọn' }}
          negativeButton={{ label: 'Huỷ' }}
          onValueChange={(_, d) => {
            setOpen(false);
            onChange(toTime(d));
          }}
          onDismiss={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
