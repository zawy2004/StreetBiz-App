import type { RegistrationWorkflow, RegistrationWorkflowAction } from '@/features/ward-administration/registration-workflow-api';
import { nextStep, stageOf } from '@/features/ward-administration/registration-workflow';

const flow = (status: string, allowedActions: RegistrationWorkflowAction[]): RegistrationWorkflow => ({
  status,
  assignedTo: null,
  assignedToName: null,
  assignedAt: null,
  timeline: [],
  supplementRequests: [],
  allowedActions,
});

describe('nextStep: the server says what this officer may do', () => {
  it('offers reception on a filed registration', () => {
    expect(nextStep(flow('SUBMITTED', ['receive'])).step).toBe('receive');
  });

  it('offers assignment, and taking the file oneself when allowed', () => {
    expect(nextStep(flow('RECEIVED', ['assign', 'claim']))).toEqual({ step: 'assign', canReturn: false, canClaim: true });
  });

  it('offers a claim alone as the assignment step', () => {
    expect(nextStep(flow('RECEIVED', ['claim']))).toEqual({ step: 'assign', canReturn: false, canClaim: true });
  });

  it('offers the opinion to the assigned specialist', () => {
    expect(nextStep(flow('UNDER_REVIEW', ['opinion', 'confirm-identity'])).step).toBe('opinion');
  });

  it('offers the decision and sending back to the approver', () => {
    expect(nextStep(flow('PENDING_APPROVAL', ['decide', 'return']))).toEqual({ step: 'decide', canReturn: true, canClaim: false });
  });

  it('waits when the reviewer may not decide their own opinion (separated duties)', () => {
    expect(nextStep(flow('PENDING_APPROVAL', [])).step).toBe('waiting');
  });

  it('prefers the earliest step when several are allowed', () => {
    expect(nextStep(flow('SUBMITTED', ['decide', 'receive'])).step).toBe('receive');
  });
});

describe('stageOf', () => {
  it('names the inbox stage of an open status', () => {
    expect(stageOf('RECEIVED')?.label).toBe('Cần phân công');
    expect(stageOf('PENDING_APPROVAL')?.fn).toBe('APPROVER');
  });

  it('has no stage once decided', () => {
    expect(stageOf('APPROVED')).toBeUndefined();
  });
});
