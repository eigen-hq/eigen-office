import { whenIdle } from '@/lib/when-idle';
import type { PlaceHome } from '../PlaceHome';

/** What a project's „Übersicht“ is drawn with, once fetched. */
export const overviewPage: { current: typeof PlaceHome | null } = { current: null };

/**
 * Fetches it – a page with its whole editor, which „Aufgaben“ comes without. Ahead once the list
 * stands; asked for before that, the view stays until it is there (`useTodoInbox`): shown without
 * it, the head and its tabs would be gone for a moment and the focus with them.
 */
export const loadOverviewPage = () =>
  import('../PlaceHome').then((module) => {
    overviewPage.current = module.PlaceHome;
  });
whenIdle(() => void loadOverviewPage().catch(() => {}));
