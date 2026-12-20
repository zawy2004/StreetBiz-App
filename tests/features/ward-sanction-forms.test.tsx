import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Alert } from 'react-native';

import {
  EMPTY_EXHIBIT,
  exhibitFromDraft,
  exhibitLine,
  holdWarning,
  parseSuspensionMonths,
  suspensionFrame,
} from '@/features/ward-administration/sanction-form-utils';
import {
  PermitActionScreen,
  RecordViolationScreen,
  ViolationDetailScreen,
} from '@/features/ward-administration/screens/PatrolScreens';
import {
  complianceApi,
  wardApi,
  type PenaltyScheduleItem,
  type ViolationExhibit,
  type WardViolationDetail,
} from '@/features/ward-administration/ward-api';
import { wardReportsApi } from '@/features/vendor-reports/ward-reports-api';

const params: { current: Record<string, string> } = { current: {} };
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => params.current,
}));
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);

/**
 * The sanction forms of Điều 21 Luật XLVPHC beside the fine, in the patrol screens: a warning as
 * the main sanction, a permit suspension of 1-24 months, and exhibits held at the scene that the
 * decision confiscates or returns.
 */
const SCHEDULES: PenaltyScheduleItem[] = [
  {
    scheduleId: 1,
    violationType: 'UNAUTHORIZED_BUSINESS_USE',
    violationTypeName: 'Sử dụng trái phép vỉa hè để kinh doanh',
    penaltyAmount: 2_500_000,
    legalBasis: 'Nghị định 168/2024/NĐ-CP, Điều 12 (khung 2.000.000 - 4.000.000đ)',
    allowsWarning: true,
    permitSuspensionMinMonths: 3,
    permitSuspensionMaxMonths: 9,
    allowsConfiscation: true,
  },
];

/** The same behaviour where the decree provides nothing but the fine. */
const FINE_ONLY: PenaltyScheduleItem[] = [
  {
    ...SCHEDULES[0]!,
    allowsWarning: false,
    permitSuspensionMinMonths: null,
    permitSuspensionMaxMonths: null,
    allowsConfiscation: false,
  },
];

const exhibit = (over: Partial<ViolationExhibit> = {}): ViolationExhibit => ({
  exhibitId: 5,
  description: 'Bàn nhựa',
  quantity: 2,
  unit: 'cái',
  photoUrl: null,
  status: 'HELD',
  heldAt: '2026-10-10T02:00:00Z',
  resolvedAt: null,
  resolutionNote: null,
  condition: 'Còn nguyên',
  holdGround: 'VERIFY',
  sealed: true,
  unsealedReason: null,
  heldWithRecord: true,
  holdUntil: '2026-10-21',
  holdDecisionNumber: '01/QĐ-TGTV',
  holdDecisionOverdue: false,
  holdExpired: false,
  ...over,
});

const violation = (over: Partial<WardViolationDetail> = {}) =>
  ({
    violationId: 77,
    contractId: 31,
    slotId: 4,
    slotCode: 'NVL-08',
    vendorId: 11,
    vendorName: 'Bánh mì Cô Lan',
    violationType: 'UNAUTHORIZED_BUSINESS_USE',
    violationTypeName: 'Sử dụng trái phép vỉa hè để kinh doanh',
    status: 'PENDING_SANCTION',
    penaltyAmount: null,
    recordedAt: '2026-10-10T02:00:00Z',
    recordedByName: 'Cán bộ A',
    description: 'Kê bàn ghế lấn vạch',
    evidenceUrl: null,
    sanctionDecisionNumber: null,
    signerName: null,
    signerTitle: null,
    sanctionedAt: null,
    recentViolationCount90Days: 1,
    aiSuggestion: null,
    bienBanSo: '0815/BB-VPHC-2026',
    explanationRequired: false,
    explanationDeadlineAt: null,
    explanationReceivedAt: null,
    deliveredAt: null,
    deliveryRefused: false,
    complianceFlag: {
      violationThreshold: null,
      sanctionedViolationCount: 0,
      violationThresholdReached: false,
      unpaidPenaltyGraceDays: null,
      hasOverduePenalty: false,
      overduePenaltyDays: null,
    },
    exhibits: [],
    ...over,
  }) as WardViolationDetail;

let client: QueryClient;
async function show(ui: ReactElement) {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

/** Every native confirmation is answered with its last (confirming) button. */
function confirmAlerts() {
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.at(-1)?.onPress?.());
}

afterEach(() => {
  client?.clear();
  jest.restoreAllMocks();
});

describe('sanction form helpers', () => {
  it('takes a suspension of whole months inside the frame only', () => {
    expect(parseSuspensionMonths('6')).toBe(6);
    expect(parseSuspensionMonths('0')).toBeNull();
    expect(parseSuspensionMonths('25')).toBeNull();
    expect(parseSuspensionMonths('2', { min: 3, max: 9 })).toBeNull();
    expect(suspensionFrame(SCHEDULES[0])).toEqual({ min: 3, max: 9, middle: 6 });
    expect(suspensionFrame(FINE_ONLY[0])).toBeNull();
  });

  it('turns a filled exhibit row into what the API takes, or says what is missing', () => {
    const row = { ...EMPTY_EXHIBIT, condition: 'Còn nguyên', holdGround: 'PREVENT' as const };
    expect(
      exhibitFromDraft({ ...row, description: ' Ô che nắng ', quantity: '1,5', unit: 'chiếc' }),
    ).toEqual({
      description: 'Ô che nắng',
      quantity: 1.5,
      unit: 'chiếc',
      condition: 'Còn nguyên',
      holdGround: 'PREVENT',
      sealed: true,
    });
    expect(exhibitFromDraft({ ...row, description: '' })).toBe('Nhập tên tang vật.');
    expect(exhibitFromDraft({ ...row, description: 'Bàn', condition: '' })).toMatch(/tình trạng/);
    expect(exhibitFromDraft({ ...row, description: 'Bàn', sealed: false })).toMatch(/niêm phong/);
    expect(exhibitFromDraft({ ...row, description: 'Bàn', violatorSigned: false }, true)).toMatch(
      /người chứng kiến/,
    );
    expect(holdWarning(exhibit({ holdDecisionNumber: null, holdDecisionOverdue: true }))).toMatch(
      /trả lại ngay/,
    );
    expect(exhibitLine({ description: 'Bàn nhựa', quantity: 2, unit: 'cái' })).toBe(
      '2 cái Bàn nhựa',
    );
  });
});

describe('W11 PermitActionScreen: a suspension with a term', () => {
  it('suspends for the months picked and says so in the confirmation', async () => {
    params.current = { permitId: '128' };
    confirmAlerts();
    const action = jest.spyOn(complianceApi, 'permitAction').mockResolvedValue(true);
    await show(<PermitActionScreen />);

    await fireEvent.press(screen.getByRole('radio', { name: '6 tháng' }));
    await fireEvent.changeText(screen.getByLabelText('Lý do xử lý'), 'Tái phạm lần 2');
    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận xử lý' }));

    await waitFor(() =>
      expect(action).toHaveBeenCalledWith(128, 'SUSPEND', 'Tái phạm lần 2', 6),
    );
    expect(Alert.alert).toHaveBeenCalledWith(
      'Tạm đình chỉ giấy phép?',
      expect.stringContaining('trong 6 tháng, rồi tự có hiệu lực trở lại'),
      expect.anything(),
    );
  });

  it('blocks a term past 24 months, and leaves revoking to the two-step procedure', async () => {
    params.current = { permitId: '128' };
    confirmAlerts();
    const action = jest.spyOn(complianceApi, 'permitAction').mockResolvedValue(true);
    await show(<PermitActionScreen />);

    await fireEvent.changeText(screen.getByLabelText('Lý do xử lý'), 'Tái phạm lần 2');
    await fireEvent.changeText(screen.getByLabelText('Hoặc nhập số tháng'), '36');
    expect(screen.getByText('Thời hạn từ 1 đến 24 tháng.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Xác nhận xử lý' })).toBeDisabled();

    // No one-tap revocation: notice, explanation and decision happen on the ward's web desk.
    expect(screen.queryByRole('tab', { name: 'Thu hồi' })).toBeNull();
    expect(screen.getByText(/Thu hồi là thủ tục hai bước/)).toBeTruthy();
    expect(screen.queryByText(/ngưỡng tuân thủ/)).toBeNull();

    await fireEvent.changeText(screen.getByLabelText('Hoặc nhập số tháng'), '');
    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận xử lý' }));
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith(128, 'SUSPEND', 'Tái phạm lần 2', undefined),
    );
  });
});

describe('W12 RecordViolationScreen: exhibits held at the scene', () => {
  it('sends the exhibits written down with the record', async () => {
    params.current = { vendorId: '11' };
    jest.spyOn(complianceApi, 'listPenaltySchedules').mockResolvedValue(SCHEDULES);
    const record = jest.spyOn(complianceApi, 'recordViolation').mockResolvedValue(violation());
    await show(<RecordViolationScreen />);

    await fireEvent.press(await screen.findByRole('radio', { name: /Sử dụng trái phép vỉa hè/ }));
    await fireEvent.changeText(screen.getByLabelText('Mô tả hành vi tại hiện trường'), 'Lấn vạch');
    await fireEvent.press(screen.getByRole('button', { name: 'Thêm tang vật' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Lập biên bản (bước 1)' }));
    expect(record).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Tên tang vật, phương tiện'), 'Bàn nhựa');
    await fireEvent.changeText(screen.getByLabelText('Số lượng'), '2');
    await fireEvent.changeText(screen.getByLabelText('Tình trạng khi tạm giữ'), 'Còn nguyên');
    await fireEvent.press(screen.getByRole('radio', { name: /xác minh tình tiết/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Lập biên bản (bước 1)' }));
    await waitFor(() =>
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          vendorId: 11,
          exhibits: [
            {
              description: 'Bàn nhựa',
              quantity: 2,
              unit: 'cái',
              condition: 'Còn nguyên',
              holdGround: 'VERIFY',
              sealed: true,
            },
          ],
        }),
      ),
    );
  });
});

describe('W12 RecordViolationScreen: what the record rests on (Điều 58, 59)', () => {
  const report = {
    reportId: 31,
    reportType: 'ENCROACHMENT',
    reason: 'Quầy bày ra lòng đường',
    createdAt: '2026-12-12T01:00:00Z',
    priceEvidence: null,
    status: 'PENDING',
    vendorId: 11,
    vendorName: 'Bánh mì Cô Lan',
    slotId: 4,
    evidenceUrl: null,
    suggestedViolationType: 'UNAUTHORIZED_BUSINESS_USE',
    violationId: null,
  };
  const NOTE = 'Đối chiếu hai phản ánh độc lập #31 và #33, hộ kinh doanh thừa nhận qua điện thoại.';

  it('rests a record on the scan carried from patrol, asking no verification', async () => {
    params.current = { vendorId: '11', slotId: '4', contractId: '9', scanId: '77' };
    jest.spyOn(complianceApi, 'listPenaltySchedules').mockResolvedValue(SCHEDULES);
    const record = jest.spyOn(complianceApi, 'recordViolation').mockResolvedValue(violation());
    await show(<RecordViolationScreen />);

    expect(await screen.findByText('Căn cứ: lượt quét mã QR tại ô')).toBeTruthy();
    expect(screen.queryByLabelText(/Biên bản xác minh/)).toBeNull();
    await fireEvent.press(await screen.findByRole('radio', { name: /Sử dụng trái phép vỉa hè/ }));
    await fireEvent.changeText(screen.getByLabelText('Mô tả hành vi tại hiện trường'), 'Lấn vạch 0,5 m');
    await fireEvent.press(screen.getByRole('button', { name: 'Lập biên bản (bước 1)' }));
    await waitFor(() =>
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ vendorId: 11, inspectionScanId: 77, verificationNote: undefined }),
      ),
    );
  });

  it('treats a citizen report as a lead: no record without a scan or a written verification', async () => {
    params.current = { sourceReportId: '31' };
    jest.spyOn(wardReportsApi, 'get').mockResolvedValue(report as never);
    jest.spyOn(complianceApi, 'listPenaltySchedules').mockResolvedValue(SCHEDULES);
    const record = jest.spyOn(complianceApi, 'recordViolation').mockResolvedValue(violation());
    await show(<RecordViolationScreen />);

    expect(await screen.findByText('Phản ánh chỉ là nguồn tin')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Lập biên bản (bước 1)' }));
    expect(record).not.toHaveBeenCalled();

    const note = screen.getByLabelText(/Biên bản xác minh/);
    await fireEvent.changeText(note, 'Quá ngắn');
    await fireEvent.press(screen.getByRole('button', { name: 'Lập biên bản (bước 1)' }));
    expect(record).not.toHaveBeenCalled();

    await fireEvent.changeText(note, NOTE);
    await fireEvent.press(screen.getByRole('button', { name: 'Lập biên bản (bước 1)' }));
    await waitFor(() =>
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ sourceReportId: 31, verificationNote: NOTE, inspectionScanId: undefined }),
      ),
    );
  });
});

describe('W14 ViolationDetailScreen: the sanction forms', () => {
  function setup(detail: WardViolationDetail, schedules: PenaltyScheduleItem[] = SCHEDULES) {
    params.current = { id: '77' };
    confirmAlerts();
    jest.spyOn(complianceApi, 'getViolation').mockResolvedValue(detail);
    jest.spyOn(complianceApi, 'listPenaltySchedules').mockResolvedValue(schedules);
    jest
      .spyOn(wardApi, 'me')
      .mockResolvedValue({ sanctionAuthorityTitle: 'Chủ tịch UBND phường' } as never);
    return jest
      .spyOn(complianceApi, 'sanctionViolation')
      .mockResolvedValue(violation({ status: 'WARNED' }));
  }

  it('issues a warning with its reason and no amount', async () => {
    const sanction = setup(violation({ contractId: null }));
    await show(<ViolationDetailScreen />);

    await fireEvent.press(await screen.findByRole('tab', { name: 'Cảnh cáo' }));
    expect(screen.queryByLabelText('Mức phạt khác (trong khung)')).toBeNull();
    // No contract, so no permit to suspend.
    expect(screen.queryByText(/tước quyền sử dụng giấy phép/)).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Số quyết định'), '12/QĐ-XPHC');
    await fireEvent.press(screen.getByRole('button', { name: 'Ban hành quyết định' }));
    expect(sanction).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Lý do áp dụng cảnh cáo'), 'Vi phạm lần đầu');
    await fireEvent.press(screen.getByRole('button', { name: 'Ban hành quyết định' }));
    await waitFor(() =>
      expect(sanction).toHaveBeenCalledWith(77, 1, '12/QĐ-XPHC', undefined, false, undefined, {
        sanctionForm: 'WARNING',
        warningReason: 'Vi phạm lần đầu',
      }),
    );
    expect(Alert.alert).toHaveBeenCalledWith(
      'Ban hành quyết định xử phạt?',
      expect.stringContaining('Cảnh cáo'),
      expect.anything(),
    );
  });

  it('writes a timed permit suspension and the confiscated exhibits into a fine', async () => {
    const sanction = setup(
      violation({
        exhibits: [
          exhibit(),
          exhibit({ exhibitId: 6, description: 'Ô che nắng', quantity: 1, unit: 'chiếc' }),
        ],
      }),
    );
    await show(<ViolationDetailScreen />);

    await fireEvent.changeText(await screen.findByLabelText('Số quyết định'), '12/QĐ-XPHC');
    await fireEvent.press(screen.getByRole('checkbox', { name: /tước quyền sử dụng giấy phép/ }));
    // Điều 25 khoản 2: the term starts at the middle of the 3-9 month frame.
    expect(screen.getByLabelText('Hoặc nhập số tháng').props.value).toBe('6');
    await fireEvent.press(screen.getByRole('radio', { name: '9 tháng' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ban hành quyết định' }));
    expect(sanction).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Tình tiết giảm nhẹ/tăng nặng'), 'Tái phạm');

    await fireEvent.press(screen.getByRole('checkbox', { name: /2 cái Bàn nhựa/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ban hành quyết định' }));
    expect(sanction).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('checkbox', { name: /nghiêm trọng và do lỗi cố ý/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ban hành quyết định' }));

    await waitFor(() =>
      expect(sanction).toHaveBeenCalledWith(77, 1, '12/QĐ-XPHC', undefined, false, undefined, {
        sanctionForm: 'FINE',
        permitSuspensionMonths: 9,
        permitSuspensionReason: 'Tái phạm',
        confiscatedExhibitIds: [5],
        confiscationIntentional: true,
      }),
    );
    expect(Alert.alert).toHaveBeenCalledWith(
      'Ban hành quyết định xử phạt?',
      expect.stringContaining('tước quyền sử dụng giấy phép 9 tháng · tịch thu 1 tang vật'),
      expect.anything(),
    );
  });

  it('offers only the fine when the decree provides nothing else', async () => {
    setup(violation({ exhibits: [exhibit()] }), FINE_ONLY);
    await show(<ViolationDetailScreen />);

    expect(await screen.findByText(/không quy định cảnh cáo/)).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Cảnh cáo' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /tước quyền sử dụng giấy phép/ })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /2 cái Bàn nhựa/ })).toBeNull();
    expect(screen.getByText(/trả lại toàn bộ tang vật/)).toBeTruthy();
  });

  it('decides the hold of an exhibit held without a decision', async () => {
    setup(violation({ exhibits: [exhibit({ holdDecisionNumber: null })] }));
    const decide = jest
      .spyOn(complianceApi, 'decideExhibitHold')
      .mockResolvedValue(violation({ exhibits: [exhibit({ holdDecisionNumber: '02/QĐ-TGTV' })] }));
    await show(<ViolationDetailScreen />);

    expect(await screen.findByText(/Chờ quyết định tạm giữ/)).toBeTruthy();
    expect(screen.getByText(/Chưa có quyết định tạm giữ nên không tịch thu được/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ra quyết định tạm giữ' }));
    await fireEvent.changeText(screen.getByLabelText('Số quyết định tạm giữ'), '02/QĐ-TGTV');
    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận quyết định' }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith(77, '02/QĐ-TGTV', [5]));
    expect(await screen.findByRole('button', { name: 'Kéo dài thời hạn tạm giữ' })).toBeTruthy();
  });

  it('holds one more exhibit and gives one back with its reason before the decision', async () => {
    setup(violation({ exhibits: [exhibit()] }));
    const add = jest.spyOn(complianceApi, 'addExhibit').mockResolvedValue(
      violation({
        exhibits: [
          exhibit(),
          exhibit({ exhibitId: 6, description: 'Xe đẩy', quantity: 1, unit: 'chiếc' }),
        ],
      }),
    );
    const giveBack = jest
      .spyOn(complianceApi, 'returnExhibit')
      .mockResolvedValue(
        violation({ exhibits: [exhibit({ status: 'RETURNED', resolutionNote: 'Giữ nhầm' })] }),
      );
    await show(<ViolationDetailScreen />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Tạm giữ thêm tang vật' }));
    await fireEvent.changeText(screen.getByLabelText('Tên tang vật, phương tiện'), 'Xe đẩy');
    await fireEvent.changeText(screen.getByLabelText('Đơn vị tính'), 'chiếc');
    await fireEvent.changeText(screen.getByLabelText('Tình trạng khi tạm giữ'), 'Móp góc');
    await fireEvent.press(screen.getByRole('radio', { name: /ngăn chặn ngay/ }));
    await fireEvent.press(
      screen.getByRole('checkbox', { name: 'Người vi phạm ký biên bản tạm giữ' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi nhận tạm giữ' }));
    expect(add).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Người chứng kiến ký thay'), 'Trần Văn Bảy');
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi nhận tạm giữ' }));
    await waitFor(() =>
      expect(add).toHaveBeenCalledWith(77, {
        description: 'Xe đẩy',
        quantity: 1,
        unit: 'chiếc',
        condition: 'Móp góc',
        holdGround: 'PREVENT',
        sealed: true,
        violatorSigned: false,
        witnessName: 'Trần Văn Bảy',
      }),
    );
    expect(await screen.findByText('1 chiếc Xe đẩy')).toBeTruthy();

    const [first] = screen.getAllByRole('button', { name: 'Trả lại trước khi ra quyết định' });
    await fireEvent.press(first!);
    expect(screen.getByRole('button', { name: 'Xác nhận trả lại' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Lý do trả lại'), 'Giữ nhầm');
    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận trả lại' }));
    await waitFor(() => expect(giveBack).toHaveBeenCalledWith(77, 5, 'Giữ nhầm'));
    expect(await screen.findByText('Giữ nhầm')).toBeTruthy();
  });

  it('shows a decided warning, its reason, the suspension and the exhibits it settled', async () => {
    setup(
      violation({
        status: 'WARNED',
        penaltyAmount: 0,
        sanctionDecisionNumber: '12/QĐ-XPHC',
        sanctionForm: 'WARNING',
        warningReason: 'Vi phạm lần đầu',
        permitSuspensionMonths: 3,
        permitSuspendedUntil: '2027-01-09',
        exhibits: [
          exhibit({
            status: 'CONFISCATED',
            resolutionNote: 'Theo Quyết định xử phạt số 12/QĐ-XPHC.',
          }),
        ],
      }),
    );
    await show(<ViolationDetailScreen />);

    expect(await screen.findByText('Vi phạm lần đầu')).toBeTruthy();
    expect(screen.getByText('Cảnh cáo')).toBeTruthy();
    expect(screen.getByText(/^3 tháng, đến hết/)).toBeTruthy();
    expect(screen.getByText('Đã tịch thu')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ban hành quyết định' })).toBeNull();
  });
});
