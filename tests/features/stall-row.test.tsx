import { render, screen } from '@testing-library/react-native';

import type { StorefrontSummary } from '@/core/api/commerce-api';
import { StallRow } from '@/features/buyer-discovery/components/stall-parts';

const stall: StorefrontSummary = {
  storefrontId: 4,
  storefrontName: 'Bún chả Hải Châu',
  description: null,
  imageUrl: null,
  vendorId: 8,
  address: null,
  wardId: 1,
  wardName: 'Hải Châu',
  zoneName: 'Nguyễn Văn Linh',
  slotCode: 'NVL-07',
  latitude: 16.06,
  longitude: 108.21,
  distanceMeters: 320,
  isOpenNow: true,
  todayHours: [],
  communityRating: null,
  communityCount: 0,
  menuItemCount: 5,
  minPrice: 30_000,
  categories: [],
};

/** The slot code belongs to the stall's own page (and the map), not to every card in the list. */
describe('StallRow slot code', () => {
  it('leaves the slot code out of the list card by default', async () => {
    await render(<StallRow stall={stall} onPress={() => undefined} />);
    expect(screen.getByText('Bún chả Hải Châu')).toBeTruthy();
    expect(screen.queryByText('NVL-07')).toBeNull();
    expect(screen.getByLabelText(/Bún chả Hải Châu, đang mở/)).toBeTruthy();
  });

  it('shows the slot code where the buyer looks for the stall by its slot (the map)', async () => {
    await render(<StallRow stall={stall} showSlot onPress={() => undefined} />);
    expect(screen.getByText('NVL-07')).toBeTruthy();
    expect(screen.getByLabelText(/Bún chả Hải Châu, ô NVL-07, đang mở/)).toBeTruthy();
  });
});
