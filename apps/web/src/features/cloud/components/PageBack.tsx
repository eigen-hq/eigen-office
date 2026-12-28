import { CaretLeftIcon } from '@phosphor-icons/react';
import { parsePath, useLocation } from 'react-router';
import { LinkButton } from '@/components/ui/button';
import { useMediaQuery } from '@/hooks/use-media-query';
import { NARROW_QUERY } from '@/lib/narrow-query';
import { pressedBack } from '@/lib/next-move';
import { PHONE_QUERY, useBarBack } from '@/lib/path-end';
import { usePlaces } from '../hooks/usePlaces';
import { NEW_PAGE_PARAM } from '../lib/pages';
import { SCOPE_PARAM } from '../lib/scopes';
import type { Crumb } from './CloudPage';
import { t } from '@/lib/i18n';

function BackButton({ to }: { to: string }) {
  useBarBack(to);
  return (
    <LinkButton
      href={to}
      onPress={pressedBack}
      variant="ghost"
      size="icon"
      aria-label={t('Zurück')}
      title={t('Zurück')}
      className="shrink-0"
    >
      <CaretLeftIcon />
    </LinkButton>
  );
}

/** The bar's folded button back alone, none at the top (`PageBack` › `barOnly`). */
function BarBack({ to }: { to: string }) {
  useBarBack(to);
  return null;
}

/**
 * One level up – the nearest page over this one in its path, else the place it lies in („Team“ over
 * a chat, „Bereiche“ over an area); a place itself has nothing over it. On a phone in the bar at the
 * lower edge alone (`barOnly`; the user, 2026-12-26), in a computer's window as narrow, which has no
 * such bar, in the path's place.
 */
export function PageBack({
  crumbs,
  barOnly = false,
}: {
  crumbs?: readonly Crumb[] | undefined;
  barOnly?: boolean;
}) {
  const { placeShown } = usePlaces();
  const { pathname, search } = useLocation();
  // A place without any note shows an empty one itself, an area's tab is where its area leads: the
  // path leads where one is. An area in „Dateien“ has the address of „Dateien“ too, at another
  // place (`?von=`), and „Neue Notiz“ (`?neu`) that of „Notizen“, whose list is a step back.
  const place = (query: string | undefined) => new URLSearchParams(query).get(SCOPE_PARAM);
  const unwritten = new URLSearchParams(search).has(NEW_PAGE_PARAM);
  const above = crumbs
    ?.slice(0, -1)
    .findLast(
      ({ to }) =>
        to &&
        (unwritten ||
          parsePath(to).pathname !== pathname ||
          place(parsePath(to).search) !== place(search)),
    )?.to;
  const to = above ?? placeShown;
  const elsewhere = !!to && (!!above || parsePath(to).pathname !== pathname);
  if (!elsewhere) return null;
  return barOnly ? <BarBack to={to} /> : <BackButton to={to} />;
}

/**
 * The same over a page without a path row of its own (a new mail, „Neu“): in the bar alone where
 * there is one, else a row of it, in a computer's window as narrow as a phone.
 */
export function PageBackRow({ to }: { to: string }) {
  const phone = useMediaQuery(PHONE_QUERY);
  const overBar = useMediaQuery(NARROW_QUERY);
  if (!phone) return null;
  if (overBar) return <BarBack to={to} />;
  return (
    <div className="flex h-(--row-height) shrink-0 items-center">
      <BackButton to={to} />
    </div>
  );
}
