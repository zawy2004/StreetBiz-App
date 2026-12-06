import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import {
  ViolationTargetPicker,
  type PickedTarget,
} from '@/features/ward-administration/components/ViolationTargetPicker';
import { complianceApi, type WardViolationTarget } from '@/features/ward-administration/ward-api';

jest.mock('@/features/ward-administration/ward-api', () => ({
  ...jest.requireActual('@/features/ward-administration/ward-api'),
  complianceApi: { searchViolationTargets: jest.fn() },
}));

const search = complianceApi.searchViolationTargets as jest.Mock;

const LAN: WardViolationTarget = {
  vendorId: 11,
  ownerName: 'Trần Thị Lan',
  phone: '0905000101',
  storeNames: ['Bánh mì Cô Lan', 'Xôi Cô Lan'],
  slots: [
    { contractId: 501, slotId: 41, slotCode: 'BD-01', zoneName: 'Bạch Đằng', contractStatus: 'ACTIVE' },
    { contractId: 502, slotId: 42, slotCode: 'BD-02', zoneName: 'Bạch Đằng', contractStatus: 'SUSPENDED' },
  ],
};

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
});

let last: PickedTarget | null = null;
function Harness() {
  const [value, setValue] = useState<PickedTarget | null>(null);
  last = value;
  return (
    <>
      <ViolationTargetPicker value={value} onChange={setValue} />
      <Text>{value ? `picked:${value.kind}` : 'picked:none'}</Text>
    </>
  );
}

function renderPicker() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  last = null;
  search.mockReset().mockImplementation(async (q: string) =>
    q === '' ? { items: [LAN], total: 26 } : q.toLowerCase() === 'bd01' ? { items: [LAN], total: 1 } : { items: [], total: 0 },
  );
});

describe('ViolationTargetPicker (app)', () => {
  it('picks nobody by itself and says how many households are not shown', async () => {
    await renderPicker();
    expect(await screen.findByText('Hiện 1/26 hộ. Gõ thêm tên, số điện thoại hoặc mã ô để thu hẹp.', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText('picked:none')).toBeTruthy();
    expect(search).toHaveBeenCalledWith('');
  });

  it('searches on the server once typing stops, and says when nothing matches', async () => {
    await renderPicker();
    await screen.findByText(/Hiện 1\/26 hộ/, {}, { timeout: 5000 });

    await fireEvent.changeText(screen.getByPlaceholderText('Tên quán, chủ hộ, SĐT hoặc mã ô'), 'bd01');
    expect(await screen.findByText('1 hộ khớp “bd01”.', {}, { timeout: 5000 })).toBeTruthy();
    expect(search).toHaveBeenLastCalledWith('bd01');

    await fireEvent.changeText(screen.getByPlaceholderText('Tên quán, chủ hộ, SĐT hoặc mã ô'), 'không có');
    expect(await screen.findByText(/Không có hộ nào khớp “không có”/, {}, { timeout: 5000 })).toBeTruthy();
  });

  it('a slot names the contract, and the choice folds into one card that can be changed', async () => {
    await renderPicker();
    await fireEvent.press(await screen.findByLabelText('Ô BD-01 · Bạch Đằng — Bánh mì Cô Lan · Xôi Cô Lan', {}, { timeout: 5000 }));

    expect(last).toEqual({
      kind: 'household',
      vendorId: 11,
      name: 'Bánh mì Cô Lan · Xôi Cô Lan',
      ownerName: 'Trần Thị Lan',
      phone: '0905000101',
      slot: LAN.slots[0],
    });
    expect(screen.getByText('Trần Thị Lan · 0905000101 · Ô BD-01 (Bạch Đằng)')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Tên quán, chủ hộ, SĐT hoặc mã ô')).toBeNull();

    await fireEvent.press(screen.getByLabelText('Đổi người vi phạm'));
    await waitFor(() => expect(screen.getByText('picked:none')).toBeTruthy());
    expect(screen.getByPlaceholderText('Tên quán, chủ hộ, SĐT hoặc mã ô')).toBeTruthy();
  });

  it('records someone not registered as such, with no household', async () => {
    await renderPicker();
    await fireEvent.press(await screen.findByText('Người vi phạm chưa đăng ký với phường', {}, { timeout: 5000 }));
    expect(last).toEqual({ kind: 'unregistered' });
    expect(screen.getByText('Ghi họ tên, đặc điểm nhận dạng vào phần mô tả hiện trường.')).toBeTruthy();
  });
});
