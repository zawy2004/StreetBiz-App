import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { vendorRegistrationApi } from '@/core/api';
import {
  FOOD_SAFETY_EVIDENCE_HINTS,
  FOOD_SAFETY_EVIDENCE_LABELS,
  foodSafetyApi,
  type FoodSafetyApplication,
} from '@/core/api/food-safety-api';
import { sellerStoreApi, type SellerMenuItem } from '@/core/api/seller-store-api';
import { FoodSafetyApplyScreen } from '@/features/food-safety/screens/FoodSafetyScreens';
import { missingEvidence, REQUIRED_EVIDENCE } from '@/features/food-safety/view';

// The ATTP application asks for the dossier of Điều 36 NĐ 15/2018/NĐ-CP (sửa bởi NĐ 155/2018).
const mockPick = jest.fn();
const mockShare = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), navigate: jest.fn(), setParams: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({ storefrontId: '1' }),
}));
jest.mock('@react-native-community/netinfo', () => jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('@/components/forms/FileSourceSheet', () => ({ useFilePicker: () => ({ pick: mockPick, sheet: null }) }));
jest.mock('@/components/common/ProtectedFile', () => ({
  ProtectedFileTile: () => null,
  shareProtectedFile: (...args: unknown[]) => mockShare(...args),
}));

const dish: SellerMenuItem = {
  menuItemId: 3,
  storefrontId: 1,
  categoryId: 2,
  name: 'Xôi gà',
  description: null,
  unitPrice: 25_000,
  availabilityStatus: 'AVAILABLE',
  imageUrl: null,
  categoryName: 'Xôi',
  requiresFoodSafety: true,
  foodSafetyStatus: 'MISSING',
  foodSafetyExpiresOn: null,
  nameEn: null,
  priceUnit: 'hộp',
};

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

beforeEach(() => {
  mockPick.mockReset();
  mockPick.mockResolvedValue({ uri: 'file:///giay.pdf', name: 'giay.pdf', type: 'application/pdf', size: 1000 });
  jest.spyOn(sellerStoreApi, 'stores').mockResolvedValue([
    { storefrontId: 1, registrationId: 1, contractId: 1, name: 'Xôi Cô Lan', description: null, availabilityStatus: 'OPEN' },
  ] as never);
  jest.spyOn(sellerStoreApi, 'menu').mockResolvedValue({ items: [dish], maxItems: 5 } as never);
  jest.spyOn(vendorRegistrationApi, 'uploadEvidenceFile').mockResolvedValue({ fileUrl: '/api/uploads/evidence/1/a.pdf' } as never);
});

describe('ATTP dossier rules', () => {
  it('names the five required documents in the order of the decree, each with what it must contain', () => {
    expect(REQUIRED_EVIDENCE).toEqual(['APPLICATION_FORM', 'BUSINESS_REGISTRATION', 'PREMISES_DESCRIPTION', 'HEALTH_CHECK', 'TRAINING']);
    REQUIRED_EVIDENCE.forEach((type) => {
      expect(FOOD_SAFETY_EVIDENCE_LABELS[type]).toBeTruthy();
      expect(FOOD_SAFETY_EVIDENCE_HINTS[type]).toBeTruthy();
    });
    expect(Object.keys(FOOD_SAFETY_EVIDENCE_LABELS).slice(0, 5)).toEqual(REQUIRED_EVIDENCE);
  });

  it('counts only required documents; optional papers and repeats do not fill a gap', () => {
    expect(missingEvidence(['CERTIFICATE', 'PREMISES_PHOTO', 'OTHER'])).toEqual(REQUIRED_EVIDENCE);
    expect(missingEvidence(['HEALTH_CHECK', 'HEALTH_CHECK', 'TRAINING', 'APPLICATION_FORM'])).toEqual(['BUSINESS_REGISTRATION', 'PREMISES_DESCRIPTION']);
    expect(missingEvidence([...REQUIRED_EVIDENCE])).toEqual([]);
  });
});

describe('ATTP application screen', () => {
  it('explains how to attach and opens the application form prefilled for the picked dish', async () => {
    mockShare.mockResolvedValue(undefined);
    await renderWith(<FoodSafetyApplyScreen />);

    expect(await screen.findByLabelText('Cách đính kèm giấy tờ', {}, { timeout: 15000 })).toBeTruthy();
    expect(screen.getByText(/1\. Chọn loại giấy tờ/)).toBeTruthy();

    await fireEvent.press(await screen.findByRole('checkbox', { name: /Xôi gà/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Tải mẫu đơn (PDF)' }));
    await waitFor(() =>
      expect(mockShare).toHaveBeenCalledWith(
        '/vendor/food-safety/application-form?storefrontId=1&format=pdf&menuItemIds=3',
        'DonDeNghiATTP_1.pdf',
        'application/pdf',
      ),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Tải mẫu đơn (Word)' }));
    await waitFor(() => expect(mockShare).toHaveBeenLastCalledWith(
      '/vendor/food-safety/application-form?storefrontId=1&format=docx&menuItemIds=3',
      'DonDeNghiATTP_1.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ));
  });

  it('walks the vendor through the dossier and will not send it short of a document', async () => {
    const submit = jest.spyOn(foodSafetyApi, 'submit').mockResolvedValue({ applicationId: 9 } as FoodSafetyApplication);
    await renderWith(<FoodSafetyApplyScreen />);

    await fireEvent.press(await screen.findByRole('checkbox', { name: /Xôi gà/ }, { timeout: 15000 }));
    // Each upload takes the next missing document: the add button names it.
    for (const type of REQUIRED_EVIDENCE.slice(0, 4)) {
      await fireEvent.press(await screen.findByText(`Thêm: ${FOOD_SAFETY_EVIDENCE_LABELS[type]}`));
      await screen.findByLabelText(`${FOOD_SAFETY_EVIDENCE_LABELS[type]}: đã có`);
    }

    await fireEvent.press(screen.getByText('Gửi phường'));
    expect(await screen.findByText(`Hồ sơ còn thiếu: ${FOOD_SAFETY_EVIDENCE_LABELS.TRAINING}.`)).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText(`Thêm: ${FOOD_SAFETY_EVIDENCE_LABELS.TRAINING}`));
    await screen.findByLabelText(`${FOOD_SAFETY_EVIDENCE_LABELS.TRAINING}: đã có`);
    await fireEvent.press(screen.getByText('Gửi phường'));

    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith({
        storefrontId: 1,
        menuItemIds: [3],
        note: null,
        evidence: REQUIRED_EVIDENCE.map((evidenceType) => ({ evidenceType, fileUrl: '/api/uploads/evidence/1/a.pdf' })),
      }),
    );
  });
});
