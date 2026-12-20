import { REGISTRATION_STAGES, type RegistrationWorkflow } from './registration-workflow-api';

export type CaseworkStep = 'receive' | 'assign' | 'opinion' | 'decide' | 'waiting';

/**
 * The step this officer can take now. The server's allowedActions decide (functions, assignee and
 * separated duties are checked there); the app only picks the earliest one to show.
 */
export function nextStep(flow: RegistrationWorkflow): { step: CaseworkStep; canReturn: boolean; canClaim: boolean } {
  const can = (action: string) => flow.allowedActions.includes(action as never);
  const canClaim = can('claim');
  const step: CaseworkStep = can('receive')
    ? 'receive'
    : can('assign') || canClaim
      ? 'assign'
      : can('opinion')
        ? 'opinion'
        : can('decide')
          ? 'decide'
          : 'waiting';
  return { step, canReturn: can('return'), canClaim };
}

/** The inbox stage of an open registration, or undefined once it left the four steps. */
export const stageOf = (status: string) => REGISTRATION_STAGES.find((s) => s.status === status);

/** The statuses the four steps work on, the tax-code wait included (the web's stillOpen). */
const WITH_THE_WARD = ['SUBMITTED', 'RECEIVED', 'UNDER_REVIEW', 'PENDING_APPROVAL', 'AWAITING_TAX_CODE'];

/** The review shows the casework panel while the file is with the ward, and the CCCD check until it is done. */
export function reviewActions(d: { status: string; identityVerified: boolean }): { panel: boolean; identityCheck: boolean } {
  const panel = WITH_THE_WARD.includes(d.status);
  return { panel, identityCheck: panel && d.status !== 'AWAITING_TAX_CODE' && !d.identityVerified };
}

/** The inbox line of a registration, with the step it waits for. */
export function registrationSubtitle(vendorType: string, status: string): string {
  const base = `Đăng ký điểm bán, ${vendorType === 'FIXED_STOREFRONT' ? 'cửa hàng cố định' : 'hàng rong lưu động'}`;
  const stage = stageOf(status);
  return stage ? `${base} · ${stage.label}` : base;
}
