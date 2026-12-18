import { useMe } from '@/lib/api';

/**
 * The signed-in account and its workspaces. Only below `AccountGate`,
 * which renders its children once `/me` returned an account.
 */
export function useAccount() {
  const { data } = useMe();
  if (!data?.user) throw new Error('useAccount must be used below <AccountGate>');
  return {
    viewer: data.viewer,
    user: data.user,
    workspaces: data.workspaces ?? [],
    /** Run by eigen-platform: no instance setup, legal texts or workspaces beyond the company's. */
    platform: data.limits?.platform ?? false,
    /** The release the server runs; `null` from a checkout or an older server. */
    version: data.version ?? null,
  };
}
