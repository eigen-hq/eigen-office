import type { CloudEvent } from '@slider/shared';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { PAGE_ROW_INSET, rowHeightClass, rowMarkClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { shownName, useShowExtensions } from '../hooks/useShowExtensions';
import { UserAvatar } from '@/components/user-avatar';

/**
 * What an event says after the person's name. The file or folder is the one whose details are open:
 * never named again, only by the name it had before where it got another.
 */
function sentence(event: CloudEvent, shown: (name: string) => string): string {
  const thing = event.nodeKind === 'folder' ? 'den Ordner' : 'die Datei';
  const things = event.more > 0 ? `${thing} und ${event.more} weitere` : thing;
  // Kept as it was written down: „Fassung 2“ before versions were called so.
  const detail = event.detail?.replace(/^Fassung (?=\d+$)/, 'Version ') ?? '';
  switch (event.kind) {
    case 'uploaded':
      return `hat ${things} hochgeladen`;
    case 'version':
      return 'hat eine neue Version hochgeladen';
    case 'folder_created':
      return 'hat den Ordner angelegt';
    case 'renamed':
      return `hat ${thing} umbenannt, vorher „${shown(detail)}“`;
    case 'moved':
      return `hat ${things} nach „${detail}“ verschoben`;
    case 'copied':
      return `hat ${things} nach „${detail}“ kopiert`;
    case 'deleted':
      return `hat ${things} gelöscht`;
    case 'restored':
      return `hat ${things} wiederhergestellt`;
    case 'purged':
      return `hat ${things} endgültig gelöscht`;
    case 'shared':
      return `hat ${thing} mit ${detail || 'jemandem'} geteilt`;
    case 'unshared':
      return `hat die Freigabe${detail && ` für ${detail}`} entfernt`;
    case 'link_created':
      return 'hat einen Link erstellt';
    case 'link_removed':
      return 'hat den Link entfernt';
    case 'version_restored':
      return `hat ${detail || 'eine Version'} wiederhergestellt`;
    case 'version_named':
      return `hat eine Version „${detail}“ genannt`;
    // An area's own: about no file, so never among a file's.
    case 'area_created':
      return 'hat den Bereich angelegt';
    case 'area_changed':
      return 'hat den Bereich umbenannt';
    case 'area_people':
      return 'hat die Personen im Bereich geändert';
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
              <span className="text-foreground">{you ? 'Du' : event.actor.name}</span>{' '}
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
