import { useMailAccounts, useMailSearch } from '@/lib/api';

/** How many mails a side bar's hits list – the newest; the search's page has them all. */
const BAR_MAILS = 20;

/**
 * The mail conversations a search finds, every mailbox and folder (none asked without a mailbox):
 * subject, names, addresses – the bar's, short; `inText` what they say too (the search's page) –
 * the newest `max`. `settling` while the server looks.
 */
export function useMailHits(
  workspaceId: string,
  query: string,
  { max = BAR_MAILS, inText = false } = {},
) {
  const accounts = useMailAccounts(workspaceId).data;
  const found = useMailSearch(workspaceId, query, {
    inText,
    enabled: (accounts?.length ?? 0) > 0,
  });
  return {
    threads: query ? (found.data ?? []).slice(0, max) : [],
    settling: found.isFetching,
  };
}
