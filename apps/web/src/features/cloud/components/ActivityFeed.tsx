import type { CloudEvent } from '@slider/shared';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { PAGE_ROW_INSET, rowHeightClass, rowMarkClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { shownName, useShowExtensions } from '../hooks/useShowExtensions';
import { UserAvatar } from '@/components/user-avatar';
import { t } from '@/lib/i18n';

/**
 * What an event says after the person's name. The file or folder is the one whose details are open:
 * never named again, only by the name it had before where it got another.
 */
function sentence(event: CloudEvent, shown: (name: string) => string): string {
  const thing = event.nodeKind === 'folder' ? t('den Ordner') : t('die Datei');
  const things =
    event.more > 0 ? t('{{thing}} und {{more}} weitere', { thing, more: event.more }) : thing;
  // Kept as it was written down: „Fassung 2“ before versions were called so.
  const detail = event.detail?.replace(/^Fassung (?=\d+$)/, 'Version ') ?? '';
  switch (event.kind) {
    case 'uploaded':
      return t('hat {{things}} hochgeladen', { things });
    case 'version':
      return t('hat eine neue Version hochgeladen');
    case 'folder_created':
      return t('hat den Ordner angelegt');
    case 'renamed':
      return t('hat {{thing}} umbenannt, vorher „{{shown}}“', { thing, shown: shown(detail) });
    case 'moved':
      return t('hat {{things}} nach „{{detail}}“ verschoben', { things, detail });
    case 'copied':
      return t('hat {{things}} nach „{{detail}}“ kopiert', { things, detail });
    case 'deleted':
      return t('hat {{things}} gelöscht', { things });
    case 'restored':
      return t('hat {{things}} wiederhergestellt', { things });
    case 'purged':
      return t('hat {{things}} endgültig gelöscht', { things });
    case 'shared':
      return t('hat {{thing}} mit {{detail}} geteilt', { thing, detail: detail || t('jemandem') });
    case 'unshared':
      return t('hat die Freigabe{{value}} entfernt', {
        value: detail && t(' für {{detail}}', { detail }),
      });
    case 'link_created':
      return t('hat einen Link erstellt');
    case 'link_removed':
      return t('hat den Link entfernt');
    case 'version_restored':
      return t('hat {{detail}} wiederhergestellt', { detail: detail || t('eine Version') });
    case 'version_named':
      return t('hat eine Version „{{detail}}“ genannt', { detail });
    // An area's own: about no file, so never among a file's.
    case 'area_created':
      return t('hat den Bereich angelegt');
    case 'area_changed':
      return t('hat den Bereich umbenannt');
    case 'area_people':
      return t('hat die Personen im Bereich geändert');
  }
}

/** „Aktivität“ of a file or folder: who did what with it and when, newest first – a row each. */
export function ActivityFeed({ events, empty }: { events: readonly CloudEvent[]; empty: string }) {
  const ui = useCloud();
  const extensions = useShowExtensions();
  if (events.length === 0)
    return (
      <p
        className={cn(
          'flex items-center text-sm text-muted-foreground',
          rowHeightClass,
          PAGE_ROW_INSET,
        )}
      >
        {empty}
      </p>
    );
  return (
    // A row and half the room around it each (`-my-0.5`): a long sentence goes on in the next row.
    <ol className="-my-0.5 flex flex-col">
      {events.map((event) => {
        const you = event.actor.id === ui.userId;
        const said = sentence(event, (name) =>
          shownName({ name, kind: event.nodeKind ?? 'other' }, extensions),
        );
        return (
          <li
            key={event.id}
            className={cn(
              'flex gap-3 text-sm leading-9 text-muted-foreground pointer-coarse:leading-10',
              PAGE_ROW_INSET,
            )}
          >
            <span className={cn(rowMarkClass, 'my-0.5')}>
              <UserAvatar author={event.actor} size="sm" />
            </span>
            <p className="min-w-0 flex-1 wrap-anywhere">
              <span className="text-foreground">{you ? t('Du') : event.actor.name}</span>{' '}
              {you ? said.replace(/^hat /, 'hast ') : said}
            </p>
            <time
              dateTime={event.at}
              title={formatDateTime(event.at)}
              className="shrink-0 text-xs leading-[inherit] tabular-nums"
            >
              {formatRelativeTime(event.at)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
