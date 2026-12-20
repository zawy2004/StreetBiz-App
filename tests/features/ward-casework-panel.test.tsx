import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { showToast } from '@/components/feedback/Toast';
import { ApiError } from '@/core/api/problem';
import { RegistrationWorkflowPanel } from '@/features/ward-administration/components/RegistrationWorkflowPanel';
import {
  caseworkApi,
  type RegistrationWorkflow,
  type RegistrationWorkflowAction,
} from '@/features/ward-administration/registration-workflow-api';

jest.mock('@/components/feedback/Toast', () => ({ showToast: jest.fn() }));
jest.mock('@/features/ward-administration/registration-workflow-api', () => ({
  ...jest.requireActual('@/features/ward-administration/registration-workflow-api'),
  caseworkApi: {
    myFunctions: jest.fn(),
    timeline: jest.fn(),
    receive: jest.fn(),
    assign: jest.fn(),
    opinion: jest.fn(),
    decide: jest.fn(),
    authorizationCheck: jest.fn(),
    returnToSpecialist: jest.fn(),
  },
}));

const api = caseworkApi as unknown as Record<keyof typeof caseworkApi, jest.Mock>;

const flow = (status: string, allowedActions: RegistrationWorkflowAction[]): RegistrationWorkflow => ({
  status,
  assignedTo: null,
  assignedToName: null,
  assignedAt: null,
  timeline: [],
  supplementRequests: [],
  allowedActions,
});

const me = {
  userId: 31,
  functions: ['RECEPTION', 'SPECIALIST', 'APPROVER'],
  separatedDuties: false,
  specialists: [{ userId: 32, name: 'Phan Văn Đức', openFiles: 2 }],
};

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((c) => c.clear()));
async function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  const onChanged = jest.fn();
  await render(
    <QueryClientProvider client={client}>
      <RegistrationWorkflowPanel id="7" onChanged={onChanged} />
    </QueryClientProvider>,
  );
  return { onChanged };
}

beforeEach(() => {
  Object.values(api).forEach((m) => m.mockReset());
  (showToast as jest.Mock).mockReset();
  api.myFunctions.mockResolvedValue(me);
});

describe('RegistrationWorkflowPanel (Bước 5)', () => {
  it('receives a complete filing with the status the officer saw', async () => {
    api.timeline.mockResolvedValue(flow('SUBMITTED', ['receive']));
    api.receive.mockResolvedValue(flow('RECEIVED', ['assign']));
    const { onChanged } = await renderPanel();
    await fireEvent.press(await screen.findByText('Tiếp nhận hồ sơ'));
    await waitFor(() => expect(api.receive).toHaveBeenCalledWith('7', { complete: true, expectedStatus: 'SUBMITTED' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('offers the next step at once when the same officer holds it', async () => {
    api.timeline.mockResolvedValueOnce(flow('SUBMITTED', ['receive'])).mockResolvedValue(flow('RECEIVED', ['assign', 'claim']));
    api.receive.mockResolvedValue(flow('RECEIVED', ['assign', 'claim']));
    await renderPanel();
    await fireEvent.press(await screen.findByText('Tiếp nhận hồ sơ'));
    expect(await screen.findByText('Phân công')).toBeTruthy();
    expect(screen.getByText('Tôi nhận thẩm định hồ sơ này')).toBeTruthy();
  });

  it('asks for at least one supplement item before sending an incomplete filing back', async () => {
    api.timeline.mockResolvedValue(flow('SUBMITTED', ['receive']));
    api.receive.mockResolvedValue(flow('MORE_INFORMATION_REQUIRED', []));
    await renderPanel();
    await fireEvent.press(await screen.findByText('Hồ sơ chưa đủ'));
    const send = screen.getByRole('button', { name: 'Gửi yêu cầu bổ sung' });
    expect(send).toBeDisabled();
    await fireEvent.press(send);
    expect(api.receive).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Giấy tờ pháp lý của cá nhân'));
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi yêu cầu bổ sung' }));
    await waitFor(() =>
      expect(api.receive).toHaveBeenCalledWith('7', {
        complete: false,
        items: [{ code: 'HKD-02', label: null }],
        reason: undefined,
        expectedStatus: 'SUBMITTED',
      }),
    );
  });

  it('assigns the picked specialist', async () => {
    api.timeline.mockResolvedValue(flow('RECEIVED', ['assign']));
    api.assign.mockResolvedValue(flow('UNDER_REVIEW', []));
    await renderPanel();
    await fireEvent.press(await screen.findByText('Phan Văn Đức (2 hồ sơ đang thẩm định)'));
    await fireEvent.press(screen.getByText('Phân công'));
    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('7', 32, 'RECEIVED'));
  });

  it('needs the specialist opinion written before it goes to the approver', async () => {
    api.timeline.mockResolvedValue(flow('UNDER_REVIEW', ['opinion']));
    api.opinion.mockResolvedValue(flow('PENDING_APPROVAL', []));
    await renderPanel();
    const send = await screen.findByRole('button', { name: 'Ghi ý kiến, chuyển lãnh đạo' });
    expect(send).toBeDisabled();
    await fireEvent.press(send);
    expect(api.opinion).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Ý kiến thẩm định (bắt buộc)'), 'Hồ sơ hợp lệ, đề xuất cấp.');
    await fireEvent.press(screen.getByRole('button', { name: 'Ghi ý kiến, chuyển lãnh đạo' }));
    await waitFor(() =>
      expect(api.opinion).toHaveBeenCalledWith('7', {
        opinion: 'APPROVE',
        reason: 'Hồ sơ hợp lệ, đề xuất cấp.',
        items: undefined,
        expectedStatus: 'UNDER_REVIEW',
      }),
    );
  });

  it('sends the decision once however often it is pressed', async () => {
    api.timeline.mockResolvedValue(flow('PENDING_APPROVAL', ['decide']));
    let finish: (f: RegistrationWorkflow) => void = () => undefined;
    api.decide.mockReturnValue(new Promise<RegistrationWorkflow>((r) => (finish = r)));
    await renderPanel();
    const approve = await screen.findByRole('button', { name: 'Phê duyệt' });
    await fireEvent.press(approve);
    await fireEvent.press(approve);
    await fireEvent.press(approve);
    expect(api.decide).toHaveBeenCalledTimes(1);
    expect(api.decide.mock.calls[0][1]).toMatchObject({ decision: 'APPROVE', expectedStatus: 'PENDING_APPROVAL' });
    await act(async () => finish(flow('AWAITING_TAX_CODE', [])));
  });

  it('shows the conflict and reloads when another officer moved the file first', async () => {
    api.timeline.mockResolvedValue(flow('PENDING_APPROVAL', ['decide']));
    api.decide.mockRejectedValue(new ApiError('conflict', 409, 'Hồ sơ đã được cán bộ khác xử lý.'));
    await renderPanel();
    await fireEvent.press(await screen.findByRole('button', { name: 'Phê duyệt' }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('Hồ sơ đã được cán bộ khác xử lý.', 'error'));
    await waitFor(() => expect(api.timeline).toHaveBeenCalledTimes(2));
  });

  it('does not offer the decision to the officer who wrote the opinion', async () => {
    api.timeline.mockResolvedValue(flow('PENDING_APPROVAL', ['return']));
    await renderPanel();
    expect(await screen.findByText('Trả lại chuyên viên thẩm định thêm')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Phê duyệt' })).toBeNull();
    expect(screen.getByText(/không tự quyết định/)).toBeTruthy();
  });

  it('lists the steps taken so far', async () => {
    api.timeline.mockResolvedValue({
      ...flow('RECEIVED', []),
      timeline: [
        {
          id: 1,
          step: 'RECEPTION',
          stepLabel: 'Tiếp nhận',
          outcomeLabel: 'Đủ hồ sơ',
          outcome: 'COMPLETE',
          officerId: 30,
          officerName: 'Lê Một Cửa',
          opinion: null,
          items: [],
          singleOfficerDecision: false,
          createdAt: '2026-12-20T02:00:00Z',
        },
      ],
    });
    await renderPanel();
    expect(await screen.findByText(/Tiếp nhận · Đủ hồ sơ · Lê Một Cửa/)).toBeTruthy();
    expect(screen.getByText(/Cần phân công/)).toBeTruthy();
  });
});
