import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';

import { mapHtml } from '@/components/map/goong-map-html';
import { HotSpots, PatrolHeatmap, WeekGrid } from '@/features/ward-administration/components/PatrolHeatmap';
import { complianceApi, type WardPatrolHeatmapPoint } from '@/features/ward-administration/ward-api';

jest.mock('@/features/ward-administration/ward-api', () => ({
  ...jest.requireActual('@/features/ward-administration/ward-api'),
  complianceApi: { patrolHeatmap: jest.fn() },
}));

const heatmap = complianceApi.patrolHeatmap as jest.Mock;

// Busiest first, as the API sends them. dayOfWeek: 0 = Sunday.
const POINTS: WardPatrolHeatmapPoint[] = [
  { zoneId: 1, zoneName: 'Bạch Đằng', dayOfWeek: 6, hourOfDay: 18, violationCount: 6 },
  { zoneId: 2, zoneName: null, dayOfWeek: 6, hourOfDay: 18, violationCount: 2 },
  { zoneId: 1, zoneName: 'Bạch Đằng', dayOfWeek: 0, hourOfDay: 7, violationCount: 3 },
  { zoneId: 3, zoneName: 'Trần Phú', dayOfWeek: 1, hourOfDay: 19, violationCount: 1 },
  { zoneId: 3, zoneName: 'Trần Phú', dayOfWeek: 3, hourOfDay: 7, violationCount: 1 },
];

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((c) => c.clear()));
function renderHeatmap() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <PatrolHeatmap />
    </QueryClientProvider>,
  );
}

describe('patrol heatmap (7.5, web PatrolHeatmap + PatrolWeekGrid)', () => {
  it('shows when and where violations cluster, from the ward history', async () => {
    heatmap.mockResolvedValue(POINTS);
    await renderHeatmap();

    expect(await screen.findByText('Giờ và tuyến nên tuần tra')).toBeTruthy();
    expect(screen.getByText('Cả tuần theo giờ')).toBeTruthy();
    expect(heatmap).toHaveBeenCalledTimes(1);
  });

  it('shows nothing while the ward has no recorded violation', async () => {
    heatmap.mockResolvedValue([]);
    await renderHeatmap();
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText('Giờ và tuyến nên tuần tra')).toBeNull();
  });

  it('lists the four busiest spots with their hour, day and street', async () => {
    await render(<HotSpots points={POINTS} />);
    expect(screen.getAllByText('18:00 - 19:00')).toHaveLength(2);
    expect(screen.getAllByText('Thứ Bảy')).toHaveLength(2);
    expect(screen.getByText('6 vi phạm')).toBeTruthy();
    // No street name: the main street, as on the web.
    expect(screen.getByText('Tuyến phố chính')).toBeTruthy();
    // The fifth point is left out.
    expect(screen.getAllByText(/vi phạm$/)).toHaveLength(4);
  });

  it('adds up streets in the same hour on the week grid, Monday first', async () => {
    await render(<WeekGrid points={POINTS} />);
    expect(screen.getByTestId('heat-6-18').props.accessibilityLabel).toBe('Thứ Bảy 18 giờ: 8 vi phạm');
    expect(screen.getByTestId('heat-0-7').props.accessibilityLabel).toBe('Chủ nhật 7 giờ: 3 vi phạm');
    expect(screen.getByTestId('heat-2-19').props.accessibilityLabel).toBe('Thứ Ba 19 giờ: 0 vi phạm');
    for (const h of ['7h', '18h', '19h']) expect(screen.getByText(h)).toBeTruthy();
    expect(screen.getAllByText(/^Thứ |^Chủ nhật$/).map((t) => t.props.children)).toEqual([
      'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật',
    ]);
  });
});

describe('Goong map page', () => {
  it('draws Goong street tiles with the maptiles key', () => {
    const html = mapHtml('goong-key-123');
    expect(html).toContain('@goongmaps/goong-js@1.0.9/dist/goong-js.js');
    expect(html).toContain('var KEY="goong-key-123"');
    expect(html).toContain('https://tiles.goong.io/assets/goong_map_web.json');
    expect(html).not.toContain('leaflet');
  });

  it('falls back to keyless Esri street tiles without a key', () => {
    const html = mapHtml('');
    expect(html).toContain('var KEY=""');
    expect(html).toContain('World_Street_Map');
  });

  it('cannot be broken out of by a key with quotes', () => {
    expect(mapHtml('a"b')).toContain('var KEY="a\\"b"');
  });
});
