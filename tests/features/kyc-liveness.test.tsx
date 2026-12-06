import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { vendorKycApi, vendorRegistrationApi, type KycLivenessResult } from '@/core/api';
import { IdCardCapture } from '@/features/business-registrations/components/IdCardCapture';
import { kycSource } from '@/features/business-registrations/kyc-source';
import { useNewRegistrationStore } from '@/features/business-registrations/new-registration-store';
import { kycCheckFigures } from '@/features/ward-administration/kyc-checks';
import type { WardKycCheck } from '@/features/ward-administration/ward-api';
import { pickFile } from '@/services/upload/pick-file';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useNavigation: () => ({ addListener: () => () => undefined }),
}));
jest.mock('@react-native-community/netinfo', () => jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('@/components/forms/FileSourceSheet', () => ({ useFilePicker: () => ({ pick: jest.fn(), sheet: null }) }));
jest.mock('@/services/upload/pick-file', () => ({ pickFile: jest.fn() }));

const live: KycLivenessResult = {
  isLive: true,
  scorePercent: 97,
  needsManualVerification: false,
  warnings: [],
  isAiGenerated: true,
  summary: '[AI - VNPT eKYC] Ảnh được chụp từ người thật.',
  provider: 'VNPT eKYC',
};

function seedSelfie(uploadedUrl: string) {
  useNewRegistrationStore.getState().addEvidence({ evidenceType: 'PORTRAIT_SELFIE', uri: `file:///${uploadedUrl}`, label: 'Ảnh chân dung', uploadedUrl });
}

beforeEach(() => {
  useNewRegistrationStore.getState().reset();
  jest.restoreAllMocks();
  (pickFile as jest.Mock).mockReset();
});

describe('eKYC sources and ward wording', () => {
  it('takes the source from the summary tag', () => {
    expect(kycSource('[AI - VNPT eKYC] Người thật.', true)).toEqual({ label: 'AI - VNPT eKYC', text: 'Người thật.' });
    expect(kycSource('[Hệ thống — chưa xác minh bằng AI] Không kiểm tra được.', false).label).toBe('Hệ thống, không dùng AI');
    expect(kycSource('Không có thẻ.', false)).toEqual({ label: 'Hệ thống, không dùng AI', text: 'Không có thẻ.' });
  });

  it('shows the liveness verdict, never its raw score', () => {
    const check: WardKycCheck = { checkType: 'LIVENESS', provider: 'VNPT eKYC', isMatch: false, similarityPercent: 99, confidencePercent: null, warnings: null, createdAt: '2026-12-01T00:00:00Z' };
    expect(kycCheckFigures(check)).toBe('Nghi giả mạo');
    expect(kycCheckFigures({ ...check, isMatch: true })).toBe('Người thật');
    expect(kycCheckFigures({ ...check, checkType: 'FACE_MATCH', isMatch: true, similarityPercent: 91 })).toBe('Khớp, giống 91% (ngưỡng 80%)');
    expect(kycCheckFigures({ ...check, checkType: 'ID_CARD_OCR', confidencePercent: 88 })).toBe('Tin cậy 88%');
  });
});

describe('portrait liveness in the CCCD panel', () => {
  it('asks for consent before checking', async () => {
    const check = jest.spyOn(vendorKycApi, 'checkLiveness');
    seedSelfie('/api/uploads/evidence/1/me.jpg');
    await render(<IdCardCapture />);
    await fireEvent.press(screen.getByRole('button', { name: 'Kiểm tra người thật' }));
    expect(screen.getByText('Đánh dấu đồng ý ở trên trước khi kiểm tra người thật.')).toBeTruthy();
    expect(check).not.toHaveBeenCalled();
  });

  it('checks the portrait and drops the verdict when a new one is taken', async () => {
    const check = jest.spyOn(vendorKycApi, 'checkLiveness').mockResolvedValue(live);
    jest.spyOn(vendorRegistrationApi, 'uploadEvidenceFile').mockResolvedValue({ fileUrl: '/api/uploads/evidence/1/me2.jpg' } as never);
    (pickFile as jest.Mock).mockResolvedValue({ uri: 'file:///me2.jpg', name: 'me2.jpg', type: 'image/jpeg', size: 1000 });
    useNewRegistrationStore.getState().setField('biometricConsent', true);
    seedSelfie('/api/uploads/evidence/1/me.jpg');
    await render(<IdCardCapture />);

    await fireEvent.press(screen.getByRole('button', { name: 'Kiểm tra người thật' }));
    await waitFor(() => expect(check).toHaveBeenCalledWith({ selfieFileUrl: '/api/uploads/evidence/1/me.jpg', biometricConsent: true }));
    expect(await screen.findByText('Người thật')).toBeTruthy();
    expect(screen.getByText('Kiểm tra người thật [AI - VNPT eKYC]')).toBeTruthy();
    expect(screen.getByText('Ảnh được chụp từ người thật.')).toBeTruthy();

    // Retaking the portrait opens the front camera, uploads it and hides the old verdict.
    await fireEvent.press(screen.getByRole('button', { name: /Ảnh chân dung: đã chọn/ }));
    await waitFor(() => expect(pickFile).toHaveBeenCalledWith('camera', { frontCamera: true }));
    await waitFor(() => expect(screen.getByText('Bấm Kiểm tra để xác nhận là người thật')).toBeTruthy());
    await act(async () => undefined);
    expect(screen.queryByText('Người thật')).toBeNull();
  });
});
