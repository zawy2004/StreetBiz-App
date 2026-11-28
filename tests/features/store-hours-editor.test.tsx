import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ApiError } from '@/core/api';
import { sellerStoreApi, type StoreHours } from '@/core/api/seller-store-api';
import {
  copyDay,
  describeDay,
  describeRentalWindow,
  fitsRentalWindow,
  fromWeek,
  nextWindow,
  toWeek,
  validateWeek,
} from '@/features/storefronts/hours-view';
import { HoursScreen } from '@/features/storefronts/screens/HoursScreen';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ storefrontId: '7' }),
}));
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
// The native picker and switch have no runtime under Jest: plain stand-ins with the same contract.
jest.mock('@/components/forms/TimeField', () => {
  const { TextInput } = jest.requireActual('react-native');
  return {
    TimeField: ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} />
    ),
  };
});
jest.mock('@/components/native/Toggle', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    Toggle: ({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) => (
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} onPress={() => onChange(!value)}>
        <Text>{value ? 'on' : 'off'}</Text>
      </Pressable>
    ),
  };
});
jest.mock('@/core/api/seller-store-api', () => ({
  ...jest.requireActual('@/core/api/seller-store-api'),
  sellerStoreApi: { hours: jest.fn(), saveHours: jest.fn() },
}));

const api = sellerStoreApi as unknown as Record<'hours' | 'saveHours', jest.Mock>;
const WINDOW = { from: '06:00', to: '22:00', overnight: false };

const saved = (over: Partial<StoreHours> = {}): StoreHours => ({
  storefrontId: 7,
  hours: [{ dayOfWeek: 1, opensAt: '08:00', closesAt: '12:00' }],
  allowedWindow: WINDOW,
  availabilityStatus: 'OPEN',
  isOpenNow: true,
  ...over,
});

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((c) => c.clear()));
function renderWith(node: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

beforeEach(() => {
  api.hours.mockReset();
  api.saveHours.mockReset();
});

describe('opening hours logic', () => {
  it('reads the server week Monday first, sorted, trimming seconds, and writes it back', () => {
    const week = toWeek([
      { dayOfWeek: 1, opensAt: '17:00:00', closesAt: '22:00:00' },
      { dayOfWeek: 1, opensAt: '06:00', closesAt: '10:00' },
      { dayOfWeek: 7, opensAt: '08:00', closesAt: '11:00' },
    ]);
    expect(week[0]).toEqual([
      { opensAt: '06:00', closesAt: '10:00' },
      { opensAt: '17:00', closesAt: '22:00' },
    ]);
    expect(week[6]).toHaveLength(1);
    const { hours, origin } = fromWeek(week);
    expect(hours[1]).toEqual({ dayOfWeek: 1, opensAt: '17:00', closesAt: '22:00' });
    expect(origin[2]).toEqual({ day: 6, index: 0 });
  });

  it('checks each window: complete, in order, inside the rental hours, not overlapping', () => {
    const week = toWeek([]);
    week[0] = [{ opensAt: '', closesAt: '10:00' }];
    week[1] = [{ opensAt: '12:00', closesAt: '09:00' }];
    week[2] = [{ opensAt: '05:00', closesAt: '09:00' }];
    week[3] = [
      { opensAt: '08:00', closesAt: '12:00' },
      { opensAt: '11:00', closesAt: '14:00' },
      { opensAt: '14:00', closesAt: '16:00' },
    ];
    const errors = validateWeek(week, WINDOW);
    expect(errors['0.0']).toBe('Nhập giờ mở và đóng cửa.');
    expect(errors['1.0']).toMatch(/^Giờ mở phải trước giờ đóng/);
    expect(errors['2.0']).toBe('Ngoài giờ cho thuê của khu vực (06:00–22:00).');
    expect(errors['3.1']).toBe('Chồng lên một khung giờ khác trong ngày.');
    expect(errors['3.2']).toBeUndefined();
    expect(validateWeek(week.slice(3), null)['0.1']).toBeDefined();
  });

  it('fits an overnight rental window from either side of midnight', () => {
    const night = { from: '18:00:00', to: '02:00:00', overnight: true };
    expect(fitsRentalWindow({ opensAt: '19:00', closesAt: '23:59' }, night)).toBe(true);
    expect(fitsRentalWindow({ opensAt: '00:00', closesAt: '01:30' }, night)).toBe(true);
    expect(fitsRentalWindow({ opensAt: '10:00', closesAt: '12:00' }, night)).toBe(false);
    expect(fitsRentalWindow({ opensAt: '10:00', closesAt: '12:00' }, null)).toBe(true);
    expect(describeRentalWindow(night)).toBe('18:00–02:00 (qua đêm)');
  });

  it('copies a day, suggests the next window, and describes a day', () => {
    const week = toWeek([{ dayOfWeek: 1, opensAt: '08:00', closesAt: '12:00' }]);
    const copied = copyDay(week, 0, [0, 2, 4]);
    expect(copied[2]).toEqual(week[0]);
    expect(copied[4]).not.toBe(week[0]);
    expect(copied[0]).toBe(week[0]);
    expect(nextWindow(week[0]!)).toEqual({ opensAt: '12:00', closesAt: '23:59' });
    expect(nextWindow([{ opensAt: '20:00', closesAt: '23:30' }])).toEqual({ opensAt: '08:00', closesAt: '12:00' });
    expect(nextWindow([])).toEqual({ opensAt: '08:00', closesAt: '12:00' });
    expect(describeDay([])).toBe('Nghỉ cả ngày');
    expect(describeDay(copied[2]!)).toBe('08:00–12:00');
  });
});

describe('opening hours screen', () => {
  it('shows the rental window and whether the stall is open, and saves a new day', async () => {
    api.hours.mockResolvedValue(saved());
    api.saveHours.mockImplementation(async (_id: number, hours: unknown) => saved({ hours: hours as StoreHours['hours'] }));
    await renderWith(<HoursScreen />);

    expect(await screen.findByText(/Khung giờ cho thuê của khu vực: 06:00–22:00/)).toBeTruthy();
    expect(screen.getByText('Đang mở')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lưu giờ mở cửa' })).toBeDisabled();

    // Thứ Ba (index 1) on, then change its closing time.
    await fireEvent.press(screen.getAllByRole('switch')[1]!);
    await fireEvent.changeText(screen.getByLabelText('Thứ Ba, khung 1, giờ đóng'), '11:00');
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu giờ mở cửa' }));

    await waitFor(() => expect(api.saveHours).toHaveBeenCalledWith(7, [
      { dayOfWeek: 1, opensAt: '08:00', closesAt: '12:00' },
      { dayOfWeek: 2, opensAt: '08:00', closesAt: '11:00' },
    ]));
  });

  it('blocks a window outside the rental hours, and undoes changes', async () => {
    api.hours.mockResolvedValue(saved());
    await renderWith(<HoursScreen />);

    await fireEvent.changeText(await screen.findByLabelText('Thứ Hai, khung 1, giờ mở'), '05:00');
    expect(screen.getByText('Ngoài giờ cho thuê của khu vực (06:00–22:00).')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lưu giờ mở cửa' })).toBeDisabled();

    await fireEvent.press(screen.getByRole('button', { name: 'Hoàn tác' }));
    expect(screen.getByLabelText('Thứ Hai, khung 1, giờ mở').props.value).toBe('08:00');
    expect(screen.queryByRole('button', { name: 'Hoàn tác' })).toBeNull();
  });

  it('adds and removes windows, and copies Monday onto other days', async () => {
    api.hours.mockResolvedValue(saved());
    api.saveHours.mockResolvedValue(saved());
    await renderWith(<HoursScreen />);

    await fireEvent.press(await screen.findByRole('button', { name: '+ Thêm khung giờ' }));
    expect(screen.getByLabelText('Thứ Hai, khung 2, giờ mở').props.value).toBe('12:00');
    await fireEvent.press(screen.getByRole('button', { name: 'Xoá khung 2 của Thứ Hai' }));
    expect(screen.queryByLabelText('Thứ Hai, khung 2, giờ mở')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Sao chép sang ngày khác' }));
    expect(screen.getByRole('button', { name: 'Chọn ngày để sao chép' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Thứ Tư' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Thứ Sáu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sao chép sang 2 ngày' }));
    expect(screen.getByLabelText('Thứ Tư, khung 1, giờ mở')).toBeTruthy();
    expect(screen.getByLabelText('Thứ Sáu, khung 1, giờ đóng').props.value).toBe('12:00');

    await fireEvent.press(screen.getByRole('button', { name: 'Lưu giờ mở cửa' }));
    await waitFor(() => expect(api.saveHours.mock.calls[0]![1]).toHaveLength(3));
  });

  it('puts a server complaint on its line, or as a general message', async () => {
    api.hours.mockResolvedValue(saved());
    api.saveHours
      .mockRejectedValueOnce(new ApiError('validation_error', 400, 'Sai', { 'Hours[0]': ['Thứ Hai: khung trùng.'] }))
      .mockRejectedValueOnce(new ApiError('server_error', 500, 'Máy chủ lỗi'));
    await renderWith(<HoursScreen />);

    await fireEvent.changeText(await screen.findByLabelText('Thứ Hai, khung 1, giờ đóng'), '11:00');
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu giờ mở cửa' }));
    expect(await screen.findByText('Thứ Hai: khung trùng.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Lưu giờ mở cửa' }));
    expect(await screen.findByText('Máy chủ lỗi')).toBeTruthy();
  });

  it('explains a stall with no hours and no rental limit, and a failed load', async () => {
    api.hours.mockResolvedValueOnce(saved({ hours: [], allowedWindow: null, isOpenNow: false }));
    await renderWith(<HoursScreen />);
    expect(await screen.findByText(/Chưa đặt giờ: gian hàng mở hay đóng theo công tắc/)).toBeTruthy();
    expect(screen.getByText(/không giới hạn khung giờ cho thuê/)).toBeTruthy();
    expect(screen.getByText('Đã đóng')).toBeTruthy();
    expect(screen.getAllByText('Nghỉ cả ngày')).toHaveLength(7);
  });

  it('offers a retry when the hours fail to load', async () => {
    api.hours.mockRejectedValueOnce(new ApiError('server_error', 500, 'Không tải được')).mockResolvedValueOnce(saved());
    await renderWith(<HoursScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByText(/Khung giờ cho thuê/)).toBeTruthy();
  });
});
