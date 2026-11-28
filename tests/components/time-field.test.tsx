import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { TimeField } from '@/components/forms/TimeField';

// The native picker has no runtime under Jest: a stand-in that "picks" 21:05 when pressed.
jest.mock('@expo/ui/community/datetime-picker', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    DateTimePicker: ({ value, onValueChange }: { value: Date; onValueChange: (e: unknown, d: Date) => void }) => (
      <Pressable accessibilityRole="button" accessibilityLabel="picker" onPress={() => onValueChange({}, new Date(2000, 0, 1, 21, 5))}>
        <Text>{`${value.getHours()}:${value.getMinutes()}`}</Text>
      </Pressable>
    ),
  };
});

const setOs = (os: 'ios' | 'android') => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const original = Platform.OS;
afterEach(() => setOs(original as 'ios'));

describe('time field', () => {
  it('on iPhone, shows the wheel inline and reports the picked time as HH:mm', async () => {
    setOs('ios');
    const onChange = jest.fn();
    await render(<TimeField label="Giờ mở" value="08:30" onChange={onChange} />);
    expect(screen.getByLabelText('Giờ mở: 08:30')).toBeTruthy();
    expect(screen.getByText('8:30')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'picker' }));
    expect(onChange).toHaveBeenCalledWith('21:05');
  });

  it('on Android, opens the clock dialog from the field and closes it after picking', async () => {
    setOs('android');
    const onChange = jest.fn();
    await render(<TimeField label="Giờ đóng" value="22:00" onChange={onChange} invalid />);
    expect(screen.queryByRole('button', { name: 'picker' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Giờ đóng: 22:00. Đổi giờ' }));
    await fireEvent.press(screen.getByRole('button', { name: 'picker' }));
    expect(onChange).toHaveBeenCalledWith('21:05');
    expect(screen.queryByRole('button', { name: 'picker' })).toBeNull();
  });
});
