import type { Ref } from 'react';
import { CaretLeftIcon } from '@phosphor-icons/react';
import { parsePath, useLocation } from 'react-router';
import { LinkButton } from '@/components/ui/button';
import { AccountButton } from '@/features/workspaces';
import { useMediaQuery } from '@/hooks/use-media-query';
import { pressedBack } from '@/lib/next-move';
import { PHONE_QUERY, useBarBack } from '@/lib/path-end';
import { useSettingsPanel } from '@/lib/settings-panel';
import { usePlaces } from '../hooks/usePlaces';
import { SCOPE_PARAM } from '../lib/scopes';
import type { Crumb } from './CloudPage';

function BackButton({ to }: { to: string }) {
  useBarBack(to);
  return (
    <LinkButton
      href={to}
      onPress={pressedBack}
      variant="ghost"
      size="icon"
      aria-label="Zurück"
      title="Zurück"
      className="shrink-0"
    >
      <CaretLeftIcon />
    </LinkButton>
  );
}

/**
 * On a phone in the path's place (the user, 2026-12-23): one level up – the nearest page over this
 * one in its path, else the place it lies in („Team“ over a chat, „Bereiche“ over an area). A
 * place itself has nothing over it: there one's own picture stands, which opens the account's sheet
 * (`PlacesBar`).
 */
export function PageBack({ crumbs }: { crumbs?: readonly Crumb[] | undefined }) {
  const { placeShown } = usePlaces();
  const { pathname, search } = useLocation();
  const account = useSettingsPanel('account');
  const above = crumbs?.slice(0, -1).findLast((crumb) => crumb.to)?.to;
  const to = above ?? placeShown;
  // A note not written yet stands on „Notizen“ itself: its path leads where one is. An area in
  // „Dateien“ has the address of „Dateien“ too, at another place (`?von=`).
  const place = (query: string | undefined) => new URLSearchParams(query).get(SCOPE_PARAM);
  const elsewhere =
    !!to &&
    (parsePath(to).pathname !== pathname ||
      (!!above && place(parsePath(above).search) !== place(search)));
  return elsewhere ? <BackButton to={to} /> : <AccountButton row="folded" {...account.button} />;
}

/**
 * The same over a page without a path row of its own (a mail, „Neu“): a row of it, on a phone; at
 * its right end what the page puts there (`endRef`, `PathEnd`).
 */
export function PageBackRow({ to, endRef }: { to: string; endRef?: Ref<HTMLDivElement> }) {
  const phone = useMediaQuery(PHONE_QUERY);
  return phone ? (
    <div className="flex h-(--row-height) shrink-0 items-center">
      <BackButton to={to} />
      <div ref={endRef} className="ml-auto flex shrink-0 items-center" />
    </div>
  ) : null;
}
