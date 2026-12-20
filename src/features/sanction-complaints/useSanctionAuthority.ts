import { useQuery } from '@tanstack/react-query';

import { wardApi } from '@/features/ward-administration/ward-api';

/**
 * Whether the signed-in officer holds the sanction authority (Chủ tịch, Phó Chủ tịch UBND phường or
 * a written delegate): only they accept and resolve complaints, issue a refund order and notice or
 * decide a revocation. The server checks it again; this only hides the forms. `undefined` while loading.
 */
export function useSanctionAuthority(): { canDecide: boolean | undefined; title: string | null } {
  const me = useQuery({ queryKey: ['ward', 'me'], queryFn: wardApi.me, staleTime: 5 * 60 * 1000, retry: false });
  if (me.isPending) return { canDecide: undefined, title: null };
  const title = me.data?.sanctionAuthorityTitle ?? null;
  return { canDecide: Boolean(title), title };
}
