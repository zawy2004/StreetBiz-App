import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import {
  ApiError,
  consentApi,
  registrationChangeApi,
  vendorLevelApi,
  vendorRegistrationApi,
  type ApiChangeRequest,
  type ApiConsent,
  type VendorLevel,
} from '@/core/api';
import { ConsentsScreen } from '@/features/account-management/ConsentsScreen';
import {
  buildProcedureBody,
  canStop,
  procedureErrors,
  proceduresFor,
  type ProcedureForm,
} from '@/features/business-registrations/change-procedures';
import { FilingConsentsCard } from '@/features/business-registrations/components/FilingConsentsCard';
import { ChangeProcedureScreen } from '@/features/business-registrations/screens/ChangeProcedureScreen';
import { VendorLevelCard } from '@/features/vendor-home/components/VendorLevelCard';
import { nextLevel } from '@/features/vendor-home/vendor-level';
import { router } from 'expo-router';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((c) => c.clear());
  jest.restoreAllMocks();
  jest.clearAllMocks();
});
function renderQ(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const EMPTY: ProcedureForm = { reason: '', fromDate: '', toDate: '', name: '', address: '', businessLine: '', capital: '' };

describe('Bước 9 – the menus a household gets after its certificate (same as the web)', () => {
  it('an approved household can change, suspend, re-issue or terminate', () => {
    expect(proceduresFor('APPROVED').map((a) => a.label)).toEqual([
      'Thay đổi thông tin',
      'Tạm ngừng',
      'Cấp lại Giấy chứng nhận',
      'Chấm dứt',
    ]);
  });

  it('a suspended one resumes instead of changing or suspending again', () => {
    expect(proceduresFor('SUSPENDED').map((a) => a.kind)).toEqual(['RESUME', 'REISSUE', 'TERMINATE']);
  });

  it('a file the ward has not decided can only be stopped (Mẫu số 6)', () => {
    for (const s of ['SUBMITTED', 'RECEIVED', 'UNDER_REVIEW', 'PENDING_APPROVAL', 'AWAITING_TAX_CODE', 'MORE_INFORMATION_REQUIRED'] as const) {
      expect(proceduresFor(s).map((a) => a.kind)).toEqual(['STOP_FILE']);
    }
  });

  it('drafts and closed files have no menu', () => {
    for (const s of ['DRAFT', 'REJECTED', 'WITHDRAWN', 'TERMINATED'] as const) expect(proceduresFor(s)).toEqual([]);
  });

  it('only an undecided request can be stopped, and a stop cannot be stopped', () => {
    expect(canStop({ status: 'RECEIVED', kind: 'CHANGE' })).toBe(true);
    expect(canStop({ status: 'APPROVED', kind: 'CHANGE' })).toBe(false);
    expect(canStop({ status: 'SUBMITTED', kind: 'WITHDRAW_PROCEDURE' })).toBe(false);
  });
});

describe('Bước 9 – the body each form sends', () => {
  const today = '2026-12-11';

  it('a change sends only the fields filled in, the capital as a number', () => {
    expect(buildProcedureBody('CHANGE', { ...EMPTY, name: '  Phở Hải Châu ', capital: '50.000.000' }, today)).toEqual({
      kind: 'CHANGE',
      reason: undefined,
      change: { name: 'Phở Hải Châu', address: undefined, businessLine: undefined, capitalAmount: 50000000 },
    });
  });

  it('a suspension sends its dates, a resume starts today', () => {
    expect(buildProcedureBody('SUSPEND', { ...EMPTY, fromDate: '2026-12-15', toDate: '2027-01-15', reason: 'Sửa nhà' }, today)).toEqual({
      kind: 'SUSPEND',
      fromDate: '2026-12-15',
      toDate: '2027-01-15',
      reason: 'Sửa nhà',
    });
    expect(buildProcedureBody('RESUME', EMPTY, today)).toEqual({ kind: 'RESUME', fromDate: today, reason: undefined });
  });

  it('stopping the file or one request are both WITHDRAW_PROCEDURE', () => {
    expect(buildProcedureBody('STOP_FILE', EMPTY, today)).toEqual({ kind: 'WITHDRAW_PROCEDURE', reason: undefined });
    expect(buildProcedureBody('STOP_REQUEST', { ...EMPTY, targetId: 7 }, today)).toEqual({
      kind: 'WITHDRAW_PROCEDURE',
      targetChangeRequestId: 7,
      reason: undefined,
    });
  });

  it('terminate and re-issue send the kind and the reason', () => {
    expect(buildProcedureBody('TERMINATE', { ...EMPTY, reason: 'Nghỉ bán' }, today)).toEqual({ kind: 'TERMINATE', reason: 'Nghỉ bán' });
    expect(buildProcedureBody('REISSUE', EMPTY, today)).toEqual({ kind: 'REISSUE', reason: undefined });
  });

  it('checks an empty change and suspension dates before sending', () => {
    expect(procedureErrors('CHANGE', EMPTY).name).toBe('Điền ít nhất một nội dung muốn thay đổi.');
    expect(procedureErrors('SUSPEND', { ...EMPTY, fromDate: '2026-12-15' }).toDate).toBe('Chọn ngày kết thúc tạm ngừng.');
    expect(procedureErrors('SUSPEND', { ...EMPTY, fromDate: '2026-12-15', toDate: '2026-12-01' }).toDate).toBe(
      'Ngày kết thúc phải sau ngày bắt đầu.',
    );
    expect(procedureErrors('TERMINATE', EMPTY)).toEqual({});
  });
});

const recorded = (over: Partial<ApiChangeRequest> = {}): ApiChangeRequest => ({
  id: 9,
  registrationId: 3,
  registrationName: 'HKD PHỞ',
  kind: 'TERMINATE',
  kindLabel: 'Chấm dứt hoạt động',
  form: 'Mẫu số 4',
  status: 'SUBMITTED',
  statusLabel: 'Đã nộp',
  wardUnitId: 10,
  receiptNumber: null,
  dueDate: null,
  createdAt: '2026-12-11T02:00:00Z',
  decidedAt: null,
  decisionReason: null,
  changes: [],
  fromDate: null,
  toDate: null,
  reason: null,
  allowedActions: [],
  ...over,
});

describe('Bước 9 – the form screen', () => {
  it('terminating posts to the ward and goes back', async () => {
    mockParams = { id: '3', kind: 'TERMINATE' };
    const file = jest.spyOn(registrationChangeApi, 'file').mockResolvedValue(recorded());
    await renderQ(<ChangeProcedureScreen />);

    expect(screen.getByText(/HKD-14/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Lý do'), 'Nghỉ bán');
    await fireEvent.press(screen.getByText('Gửi'));

    await waitFor(() => expect(file).toHaveBeenCalledWith(3, { kind: 'TERMINATE', reason: 'Nghỉ bán' }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });

  it('shows the server refusal (a slot still rented) and stays', async () => {
    mockParams = { id: '3', kind: 'TERMINATE' };
    jest
      .spyOn(registrationChangeApi, 'file')
      .mockRejectedValue(new ApiError('domain_rule', 422, 'Hộ kinh doanh còn hợp đồng thuê ô vỉa hè đang hiệu lực.'));
    await renderQ(<ChangeProcedureScreen />);

    await fireEvent.press(screen.getByText('Gửi'));
    expect(await screen.findByText('Hộ kinh doanh còn hợp đồng thuê ô vỉa hè đang hiệu lực.')).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('a change with nothing filled in is not sent', async () => {
    mockParams = { id: '3', kind: 'CHANGE' };
    const file = jest.spyOn(registrationChangeApi, 'file');
    await renderQ(<ChangeProcedureScreen />);

    await fireEvent.press(screen.getByText('Gửi'));
    expect(await screen.findByText('Điền ít nhất một nội dung muốn thay đổi.')).toBeTruthy();
    expect(file).not.toHaveBeenCalled();
  });
});

const LEVEL: VendorLevel = {
  vendorId: 1,
  currentLevel: 2,
  currentName: 'Đã nộp hồ sơ',
  storedLevel: 2,
  nextMissing: [],
  levels: [0, 1, 2, 3, 4, 5].map((level) => ({
    level,
    name: `Cấp ${level}`,
    description: '',
    reached: level <= 2,
    checks:
      level === 3
        ? [
            { code: 'REGISTRATION_APPROVED', label: 'Hồ sơ được phường duyệt', met: false, action: null },
            { code: 'NO_UNPAID_PENALTIES', label: 'Không còn tiền phạt chưa nộp', met: false, action: 'penalties' },
            { code: 'IDENTITY_VERIFIED', label: 'Phường đã đối chiếu CCCD', met: true, action: null },
          ]
        : [],
  })),
};

describe('Bước 8 – "Cấp độ của bạn" in the app', () => {
  it('finds the next level, none at the top', () => {
    expect(nextLevel(LEVEL)?.level).toBe(3);
    expect(nextLevel({ ...LEVEL, currentLevel: 5 })).toBeNull();
  });

  it('shows the level, the next checks, and sends "Làm ngay" where the vendor fixes it', async () => {
    jest.spyOn(vendorLevelApi, 'mine').mockResolvedValue(LEVEL);
    await renderQ(<VendorLevelCard />);

    expect(await screen.findByText('Cấp độ của bạn: cấp 2 – Đã nộp hồ sơ')).toBeTruthy();
    expect(screen.getByText('Để lên cấp 3 (Cấp 3):')).toBeTruthy();
    expect(screen.getByText('Phường thực hiện')).toBeTruthy();
    await fireEvent.press(screen.getByText('Làm ngay'));
    expect(router.push).toHaveBeenCalledWith('/vendor/finance');
  });
});

describe('Bước 7 – HKD-11 confirmation in the app, no SMS', () => {
  it('the household head confirms a file made in their name', async () => {
    jest.spyOn(vendorRegistrationApi, 'listFilingConsents').mockResolvedValue([
      { registrationId: 21, displayName: 'HKD BÚN CHẢ', filerName: 'Trần Văn B', relationship: 'Con', registrationStatus: 'DRAFT', confirmedAt: null },
      { registrationId: 22, displayName: 'HKD ĐÃ XÁC NHẬN', filerName: 'X', relationship: null, registrationStatus: 'DRAFT', confirmedAt: '2026-12-10T00:00:00Z' },
    ]);
    const confirm = jest.spyOn(vendorRegistrationApi, 'confirmFiling').mockResolvedValue({
      registrationId: 21, displayName: 'HKD BÚN CHẢ', filerName: 'Trần Văn B', relationship: 'Con', registrationStatus: 'DRAFT', confirmedAt: '2026-12-11T00:00:00Z',
    });
    await renderQ(<FilingConsentsCard />);

    expect(await screen.findByText('Hồ sơ người khác nộp thay bạn')).toBeTruthy();
    expect(screen.queryByText('HKD ĐÃ XÁC NHẬN')).toBeNull();
    await fireEvent.press(screen.getByText('Xác nhận tôi là chủ hộ'));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(confirm.mock.calls[0]![0]).toBe(21);
  });
});

describe('Bước 10 – consents in the app', () => {
  const consents: ApiConsent[] = [
    { purpose: 'REGISTRATION_PROCESSING', label: 'Xử lý hồ sơ đăng ký', granted: true, version: '2026-12', grantedAt: '2026-12-01T00:00:00Z', withdrawnAt: null },
    { purpose: 'ETHNICITY', label: 'Dân tộc', granted: true, version: '2026-12', grantedAt: '2026-12-01T00:00:00Z', withdrawnAt: null },
    { purpose: 'SELFIE', label: 'Ảnh chân dung', granted: false, version: null, grantedAt: null, withdrawnAt: null },
  ];

  it('withdraws the ethnicity consent on its own', async () => {
    jest.spyOn(consentApi, 'list').mockResolvedValue(consents);
    const withdraw = jest
      .spyOn(consentApi, 'withdraw')
      .mockResolvedValue(consents.map((c) => (c.purpose === 'ETHNICITY' ? { ...c, granted: false, withdrawnAt: '2026-12-11T00:00:00Z' } : c)));
    await renderQ(<ConsentsScreen />);

    expect(await screen.findByText('Dân tộc')).toBeTruthy();
    expect(screen.getByText('Chưa đồng ý')).toBeTruthy();
    await fireEvent.press(screen.getAllByText('Rút lại')[1]!);
    await waitFor(() => expect(withdraw).toHaveBeenCalledWith('ETHNICITY'));
    expect(await screen.findByText(/Đã rút lại ngày/)).toBeTruthy();
  });
});
