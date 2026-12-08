import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState, type ReactElement } from 'react';

import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { taxApi, type TaxDeclarationsDto, type TaxFilingSheetDto } from '@/core/api';
import { aiApi, type SearchIntent } from '@/core/api/ai-api';
import { applyIntent, looksLikeASentence, radiusLabel, type IntentApplication } from '@/features/buyer-discovery/ai-search';
import { AiSearchAssist } from '@/features/buyer-discovery/components/AiSearchAssist';
import { DishDescriptionAssist, DishRecognitionAssist } from '@/features/storefronts/components/DishAiAssist';
import { pickPeriod, TaxFilingGuideScreen } from '@/features/tax/screens/TaxFilingGuideScreen';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({}),
}));
jest.mock('@react-native-community/netinfo', () => jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('@/components/common/ProtectedFile', () => ({ shareProtectedFile: jest.fn(async () => undefined) }));

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((c) => c.clear());
  jest.restoreAllMocks();
});
function renderWith(node: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

const intent: SearchIntent = {
  available: true,
  source: 'AI',
  query: 'bún chả',
  categoryId: 4,
  categoryName: 'Bún',
  minPrice: null,
  maxPrice: 50_000,
  openNow: true,
  minRating: null,
  nearMe: true,
  radiusMeters: null,
  sort: 'distance',
  explanation: 'Bún chả, đang mở, gần bạn, dưới 50.000 đ.',
};

describe('reading a search sentence', () => {
  it('applies what the stall list can do and says what it cannot', () => {
    expect(applyIntent(intent, true)).toEqual({
      text: 'bún chả',
      filters: { categoryId: 4, openNow: true, radiusMeters: 2000 },
      sort: 'distance',
      notes: ['Danh sách quán chưa lọc theo giá; mở quán để xem giá từng món.'],
    });
    const away = applyIntent({ ...intent, maxPrice: null, sort: 'price_asc', minRating: 4 }, false);
    expect(away.filters).toEqual({ categoryId: 4, openNow: true });
    expect(away.sort).toBe('rating');
    expect(away.notes).toEqual([
      'Chưa lọc được theo số sao; quán được khen nhiều được xếp lên trước.',
      'Bật vị trí của bạn để lọc theo khoảng cách.',
      'Danh sách quán không xếp theo giá.',
    ]);
  });

  it('asks the model only for a sentence', () => {
    expect(looksLikeASentence('phở')).toBe(false);
    expect(looksLikeASentence('bún dưới 30k')).toBe(true);
    expect(radiusLabel(2000)).toBe('2 km');
    expect(radiusLabel(500)).toBe('500 m');
  });

  it('reads the sentence once, applies it and explains it', async () => {
    jest.spyOn(aiApi, 'searchIntent').mockResolvedValue(intent);
    const applied: IntentApplication[] = [];
    function Harness() {
      const [query, setQuery] = useState('bún chả dưới 50k gần đây');
      return (
        <AiSearchAssist
          query={query}
          hasPosition
          onApply={(a) => {
            applied.push(a);
            setQuery(a.text);
          }}
        />
      );
    }
    await renderWith(<Harness />);
    await fireEvent.press(screen.getByRole('button', { name: 'Dùng AI hiểu câu tìm kiếm' }));
    expect(await screen.findByText('Gợi ý AI: Bún chả, đang mở, gần bạn, dưới 50.000 đ.')).toBeTruthy();
    expect(aiApi.searchIntent).toHaveBeenCalledWith('bún chả dưới 50k gần đây');
    expect(applied[0]?.filters).toEqual({ categoryId: 4, openNow: true, radiusMeters: 2000 });
    expect(screen.getByText('Danh sách quán chưa lọc theo giá; mở quán để xem giá từng món.')).toBeTruthy();
  });
});

describe('AI help for a dish', () => {
  it('recognizes the dish from its photo; each part is used only on a tap', async () => {
    jest.spyOn(aiApi, 'dishRecognition').mockResolvedValue({
      available: true,
      recognized: true,
      dishName: 'Bánh mì thịt',
      categoryId: 2,
      categoryName: 'Bánh mì',
      confidence: 92,
      referencePrice: { dishCount: 8, lowest: 15_000, median: 22_000, highest: 35_000 },
      message: '',
      aiLogId: 5,
    });
    const imageUrl = jest.fn(async () => '/api/uploads/menu/1/a.jpg');
    const onUseName = jest.fn();
    const onUseCategory = jest.fn();
    const onUsePrice = jest.fn();
    await renderWith(<DishRecognitionAssist hasPhoto imageUrl={imageUrl} onUseName={onUseName} onUseCategory={onUseCategory} onUsePrice={onUsePrice} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Nhận diện món từ ảnh' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Dùng giá này' }, { timeout: 15000 }));
    expect(aiApi.dishRecognition).toHaveBeenCalledWith('/api/uploads/menu/1/a.jpg');
    expect(onUsePrice).toHaveBeenCalledWith(22_000);
    expect(onUseName).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Dùng tên' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Dùng danh mục' }));
    expect(onUseName).toHaveBeenCalledWith('Bánh mì thịt');
    expect(onUseCategory).toHaveBeenCalledWith(2);
  });

  it('waits for a photo before recognizing', async () => {
    const recognize = jest.spyOn(aiApi, 'dishRecognition');
    await renderWith(<DishRecognitionAssist hasPhoto={false} imageUrl={async () => null} onUseName={jest.fn()} onUseCategory={jest.fn()} onUsePrice={jest.fn()} />);
    expect(screen.getByText('Chọn ảnh món trước để dùng gợi ý này.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Nhận diện món từ ảnh' }));
    expect(recognize).not.toHaveBeenCalled();
  });

  it('drafts a description, and records the choice when the vendor uses it', async () => {
    jest.spyOn(aiApi, 'dishDescription').mockResolvedValue({ available: true, description: 'Bánh mì giòn, pa-tê nhà làm.', message: '', aiLogId: 9 });
    const accept = jest.spyOn(aiApi, 'acceptDishDescription').mockResolvedValue(undefined);
    const onUse = jest.fn();
    await renderWith(<DishDescriptionAssist name=" Bánh mì " imageUrl={async () => null} hasDescription onUse={onUse} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Gợi ý mô tả bằng AI' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Thay mô tả hiện tại' }, { timeout: 15000 }));
    expect(aiApi.dishDescription).toHaveBeenCalledWith('Bánh mì', null);
    expect(onUse).toHaveBeenCalledWith('Bánh mì giòn, pa-tê nhà làm.');
    expect(accept).toHaveBeenCalledWith(9);
  });
});

describe('tax filing guide', () => {
  const declarations: TaxDeclarationsDto = {
    taxYear: 2026,
    today: '2026-11-29',
    group: 'G2',
    disclaimer: 'Tham khảo.',
    periods: [
      { periodType: 'QUARTER', periodNo: 2, label: 'Quý 2/2026', start: '2026-04-01', end: '2026-06-30', dueDate: '2026-07-31', status: 'FILED', required: true, canFile: true, systemRevenue: 1, filing: null },
      { periodType: 'QUARTER', periodNo: 3, label: 'Quý 3/2026', start: '2026-07-01', end: '2026-09-30', dueDate: '2026-10-31', status: 'OVERDUE', required: true, canFile: true, systemRevenue: 150_000_000, filing: null },
      { periodType: 'QUARTER', periodNo: 4, label: 'Quý 4/2026', start: '2026-10-01', end: '2026-12-31', dueDate: '2027-01-31', status: 'NOT_YET', required: true, canFile: false, systemRevenue: 0, filing: null },
    ],
  };
  const sheet: TaxFilingSheetDto = {
    taxYear: 2026,
    periodType: 'QUARTER',
    periodNo: 3,
    label: 'Quý 3/2026',
    start: '2026-07-01',
    end: '2026-09-30',
    dueDate: '2026-10-31',
    status: 'OVERDUE',
    required: true,
    formCode: '01/CNKD',
    formName: 'Tờ khai thuế đối với hộ kinh doanh',
    formsNote: 'Mẫu theo Thông tư 40/2021/TT-BTC.',
    vendorName: 'Nguyễn Thị Lan',
    businessName: 'Xôi Cô Lan',
    taxCode: null,
    industryCode: 'F&B',
    industryName: 'Dịch vụ ăn uống',
    vatRate: 0.03,
    pitRate: 0.015,
    online: 100_000_000,
    recorded: 50_000_000,
    total: 150_000_000,
    cumulativeThroughEnd: 420_000_000,
    threshold: 200_000_000,
    taxable: true,
    vatEstimate: 4_500_000,
    pitEstimate: 2_250_000,
    pitNote: null,
    months: [],
    steps: ['Mở eTax Mobile', 'Chọn tờ khai 01/CNKD'],
    channels: [{ name: 'eTax Mobile', description: 'Ứng dụng của Tổng cục Thuế', url: null }],
    disclaimer: 'Số tham khảo.',
  };

  it('opens the next period due, not one already filed or not yet open', () => {
    expect(pickPeriod(declarations.periods, undefined)?.periodNo).toBe(3);
    expect(pickPeriod(declarations.periods, 'QUARTER-2')?.periodNo).toBe(2);
  });

  it('shows the period figures and steps, and shares the PDF draft', async () => {
    jest.spyOn(taxApi, 'declarations').mockResolvedValue(declarations);
    const getSheet = jest.spyOn(taxApi, 'filingSheet').mockResolvedValue(sheet);
    await renderWith(<TaxFilingGuideScreen />);

    expect(await screen.findByText('Tờ khai thuế đối với hộ kinh doanh', {}, { timeout: 15000 })).toBeTruthy();
    expect(getSheet).toHaveBeenCalledWith(expect.any(Number), 'QUARTER', 3);
    expect(screen.getByText('Thuế GTGT tham khảo')).toBeTruthy();
    expect(screen.getByText('Chọn tờ khai 01/CNKD')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Tải bản nháp số liệu (PDF)' }));
    await waitFor(() =>
      expect(shareProtectedFile).toHaveBeenCalledWith(
        expect.stringMatching(/^\/vendor\/tax\/filing-sheet\/export\?year=\d+&periodType=QUARTER&periodNo=3$/),
        expect.stringMatching(/^so-lieu-khai-thue-\d+-quarter-3\.pdf$/),
        'application/pdf',
      ),
    );
  });
});
