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
