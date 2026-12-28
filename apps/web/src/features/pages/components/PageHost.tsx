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
  /** What may be linked („[[“ in the text): notes, pages and the areas' own pages, by their groups. */
  targets: readonly PageTarget[];
  /** The name of what is linked as it is now – a page or an area renamed since. */
  nameOf: (id: string) => string | null;
  /** Another page named on this one: its widget (`size`; none for a link) and the menu of both. */
  LinkedPage: ComponentType<LinkedPageProps>;
  notify: ShowToast;
}

/** A page to link to, as the list under „[[“ shows it. */
export interface PageTarget {
  kind: PageLinkKind;
  id: string;
  /** As the link keeps it: a file's whole name. */
  name: string;
  title: string;
  /** Where it lies, beside its title. */
  place?: string;
  mark: ReactNode;
  /** The heading it stands under. */
  group: string;
}

export interface LinkedPageProps {
  id: string;
  name: string;
  /** Where it opens (`PageHost.linkTo`). */
  href: string;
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
  targets: [],
  nameOf: () => null,
  LinkedPage: () => null,
  notify: () => undefined,
});

export const PageHostProvider = PageHostContext.Provider;
export const usePageHost = () => useContext(PageHostContext);
