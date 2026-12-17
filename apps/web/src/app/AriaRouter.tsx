import type { ReactNode } from 'react';
import { RouterProvider } from 'react-aria-components';
import { useHref, useNavigate, type NavigateOptions } from 'react-router';

/** A web address of its own (`https:`, `mailto:`, `//host`) or a mark on the page (`#…`). */
const OWN_ADDRESS = /^([a-z][a-z\d+.-]*:|\/\/|#)/i;

/** The router's `href` for a way in the app; an address of its own stays as it is. */
function useAppHref(href: string) {
  const inApp = useHref(href);
  return OWN_ADDRESS.test(href) ? href : inApp;
}

declare module 'react-aria-components' {
  interface RouterConfig {
    routerOptions: NavigateOptions;
  }
}

/**
 * React Aria's links (`href` on a `Link`, a menu's item, a tree's row) go the router's way: in the
 * page, without loading it anew – ⌘-click, a middle click and „In neuem Tab öffnen“ still open
 * the real address. Inside the router (its hooks), around every page.
 */
export function AriaRouter({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <RouterProvider navigate={(to, options) => void navigate(to, options)} useHref={useAppHref}>
      {children}
    </RouterProvider>
  );
}
