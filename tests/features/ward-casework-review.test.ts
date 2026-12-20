import { registrationSubtitle, reviewActions } from '@/features/ward-administration/registration-workflow';

describe('reviewActions: what the registration review shows', () => {
  it('shows the casework panel and the CCCD check on a filed registration', () => {
    expect(reviewActions({ status: 'SUBMITTED', identityVerified: false })).toEqual({ panel: true, identityCheck: true });
  });

  it('drops the CCCD button once the officer compared the card', () => {
    expect(reviewActions({ status: 'PENDING_APPROVAL', identityVerified: true })).toEqual({ panel: true, identityCheck: false });
  });

  it('keeps the panel while the tax code is on its way, with nothing left to check', () => {
    expect(reviewActions({ status: 'AWAITING_TAX_CODE', identityVerified: true })).toEqual({ panel: true, identityCheck: false });
  });

  it('shows neither once decided or back with the household', () => {
    expect(reviewActions({ status: 'APPROVED', identityVerified: true })).toEqual({ panel: false, identityCheck: false });
    expect(reviewActions({ status: 'MORE_INFORMATION_REQUIRED', identityVerified: false })).toEqual({ panel: false, identityCheck: false });
  });
});

describe('registrationSubtitle: the inbox row says which step waits', () => {
  it('adds the stage of an open file', () => {
    expect(registrationSubtitle('FIXED_STOREFRONT', 'RECEIVED')).toBe('Đăng ký điểm bán, cửa hàng cố định · Cần phân công');
  });

  it('leaves a file outside the four steps as it was', () => {
    expect(registrationSubtitle('ITINERANT', 'MORE_INFORMATION_REQUIRED')).toBe('Đăng ký điểm bán, hàng rong lưu động');
  });
});
