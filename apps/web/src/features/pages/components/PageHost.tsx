import {
  createContext,
  useContext,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from 'react';
import type { LiveKind, PageCardSize, PageLinkKind } from '@slider/shared/page';
import type { MenuAction } from '@/components/action-menu';
import type { MenuPlace } from '@/hooks/use-row-menu';
import type { ShowToast } from '@/lib/toast';

/**
 * What a page needs from where it is shown (Cloud): where a named file, folder, area or
 * presentation opens, what a live block shows now, a page made under this one, the toast for
 * a refusal. The editor itself knows none of them.
 */
export interface PageHost {
  linkTo: (kind: PageLinkKind, id: string, name: string) => string;
  live: (kind: LiveKind) => ReactNode;
  /**
   * A new page beside this one („Seite“ in the slash menu), with where it opens to be written;
   * null when it could not be made.
   */
  createPage: (title: string) => Promise<{ id: string; name: string; href: string } | null>;
  /** A file's name as it is now, when it lies beside the page – a page renamed since it was linked. */
  nameOf: (id: string) => string | null;
  /** Another page named on this one: its widget (`size`; none for a link) and the menu of both. */
  LinkedPage: ComponentType<LinkedPageProps>;
  notify: ShowToast;
}

export interface LinkedPageProps {
  id: string;
  name: string;
  size: PageCardSize | null;
  /** The box around the widget: its clicks and its menu's. */
  frame?: ComponentProps<'div'>;
  /** The menu's own items, before what the place adds (its picture). */
  actions: MenuAction[];
  /** Where the menu is open. */
  at: MenuPlace | null;
  onClose: () => void;
}

const PageHostContext = createContext<PageHost>({
  linkTo: () => '#',
  live: () => null,
  createPage: () => Promise.resolve(null),
  nameOf: () => null,
  LinkedPage: () => null,
  notify: () => undefined,
});

export const PageHostProvider = PageHostContext.Provider;
export const usePageHost = () => useContext(PageHostContext);
