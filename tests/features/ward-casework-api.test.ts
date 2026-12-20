import { apiGet, apiPost } from '@/core/api';
import { caseworkApi } from '@/features/ward-administration/registration-workflow-api';

jest.mock('@/core/api', () => ({ apiGet: jest.fn(), apiPost: jest.fn() }));

const get = apiGet as jest.Mock;
const post = apiPost as jest.Mock;

beforeEach(() => jest.clearAllMocks());

describe('caseworkApi (Bước 5, the four-step registration review)', () => {
  it('reads the caller functions and the ward specialists', () => {
    caseworkApi.myFunctions();
    expect(get).toHaveBeenCalledWith('/ward/cases/registrations/my-functions');
  });

  it('reads the timeline of one file', () => {
    caseworkApi.timeline('7');
    expect(get).toHaveBeenCalledWith('/ward/cases/registrations/7/timeline');
  });

  it('receives a file as incomplete with the items to supplement', () => {
    const body = { complete: false, items: [{ code: 'HKD-02' }], reason: 'x', expectedStatus: 'SUBMITTED' };
    caseworkApi.receive('7', body);
    expect(post).toHaveBeenCalledWith('/ward/cases/registrations/7/receive', body);
  });

  it('assigns to the least-loaded specialist when no one is picked', () => {
    caseworkApi.assign('7', null, 'RECEIVED');
    expect(post).toHaveBeenCalledWith('/ward/cases/registrations/7/assign', {
      assigneeId: null,
      expectedStatus: 'RECEIVED',
    });
  });

  it('records the specialist opinion and the approver decision', () => {
    caseworkApi.opinion('7', { opinion: 'APPROVE', reason: 'ok', expectedStatus: 'UNDER_REVIEW' });
    expect(post).toHaveBeenCalledWith('/ward/cases/registrations/7/opinion', {
      opinion: 'APPROVE',
      reason: 'ok',
      expectedStatus: 'UNDER_REVIEW',
    });
    caseworkApi.decide('7', { decision: 'REJECT', reason: 'no', expectedStatus: 'PENDING_APPROVAL' });
    expect(post).toHaveBeenCalledWith('/ward/cases/registrations/7/decide', {
      decision: 'REJECT',
      reason: 'no',
      expectedStatus: 'PENDING_APPROVAL',
    });
  });

  it('sends a file back to the specialist', () => {
    caseworkApi.returnToSpecialist('7', 'thiếu', 'PENDING_APPROVAL');
    expect(post).toHaveBeenCalledWith('/ward/cases/registrations/7/return', {
      reason: 'thiếu',
      expectedStatus: 'PENDING_APPROVAL',
    });
  });

  it('records the household authorisation check', () => {
    caseworkApi.authorizationCheck('7', { allMembersSigned: true, notarized: false });
    expect(post).toHaveBeenCalledWith('/ward/cases/registrations/7/authorization-check', {
      allMembersSigned: true,
      notarized: false,
    });
  });
});
