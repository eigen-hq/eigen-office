import { useSearchParam } from '@/hooks/use-search-param';

/**
 * Which row stands open beside its list in the mail's settings (`?offen=`: a mailbox, a signature,
 * a rule), set from anywhere on the tab.
 */
export const useOpenRow = () => useSearchParam('offen', { replace: true });
