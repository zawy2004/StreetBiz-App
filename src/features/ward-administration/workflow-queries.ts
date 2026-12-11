import { useQuery } from '@tanstack/react-query';

import { complianceApi } from './ward-api';

/** Bước 5: the cache keys of a file's workflow and of the signed-in officer's functions. */
export const workflowKey = (id: string | undefined) => ['ward', 'registration-workflow', id] as const;
export const myFunctionsKey = ['ward', 'my-functions'] as const;

/** Timeline, open supplement items and the actions the server lets this officer take now. */
export function useRegistrationWorkflow(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: workflowKey(id),
    queryFn: () => complianceApi.registrationTimeline(id!),
    enabled: Boolean(id) && enabled,
  });
}

/** The officer's functions (RECEPTION, SPECIALIST, APPROVER) and the ward's specialists. */
export function useMyFunctions(enabled = true) {
  return useQuery({ queryKey: myFunctionsKey, queryFn: complianceApi.myFunctions, enabled, staleTime: 60_000 });
}
