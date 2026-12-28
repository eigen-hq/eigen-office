import { FunnelIcon, ListChecksIcon } from '@phosphor-icons/react';
import type { Calendar } from '@slider/shared';
import { FilterReset } from '@/components/filter-reset';
import { PageAction } from '@/components/page-action';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useBarMenu } from '@/lib/path-end';
import { useCalendarGroups } from './CalendarList';
import { colorOf, TODOS } from './entries';
import { t } from '@/lib/i18n';

/**
 * „Filter“ as Aufgaben's and Post's (`TodoFilter`): the calendars shown, each with its colour, and
 * the to-dos. Some hidden, the icon is filled, as every „Filter“ (the user, 2026-12-28: no ground,
 * as the head's other buttons) – which ones, its tooltip says. Made, renamed, coloured and deleted they are in Post's
 * „Einstellungen“ (`CalendarList`).
 */
export function CalendarFilter({
  calendars,
  hidden,
  source,
  onToggle,
}: {
  calendars: readonly Calendar[];
  hidden: ReadonlySet<string>;
  source: string | null;
  onToggle: (id: string) => void;
}) {
  const { groups, todos } = useCalendarGroups(calendars, source);
  const parts = [
    ...groups.map((group) => ({
      key: group.key,
      title: group.title,
      rows: group.calendars.map(({ id, name, color }) => ({
        id,
        name,
        mark: (
          // In an icon's place, the names one under the other.
          <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: colorOf(color) }} />
          </span>
        ),
      })),
    })),
    ...(todos
      ? [
          {
            key: TODOS,
            title: t('Weiteres'),
            rows: [{ id: TODOS, name: t('Aufgaben'), mark: <ListChecksIcon /> }],
          },
        ]
      : []),
  ].filter((part) => part.rows.length > 0);
  const barMenu = useBarMenu();
  const dropped = parts.flatMap((part) => part.rows).filter((row) => hidden.has(row.id));
  const named =
    dropped.length > 0
      ? t('Filter: ohne {{map}}', { map: dropped.map((row) => row.name).join(', ') })
      : null;
  return (
    <DropdownMenuTrigger>
      <PageAction
        icon={<FunnelIcon weight={named ? 'fill' : 'regular'} />}
        label={named ?? t('Filtern')}
        word={t('Filter')}
        className="shrink-0"
      />
      <DropdownMenu placement="bottom end" className="w-auto" {...barMenu}>
        {parts.map((part) => (
          <DropdownMenuGroup
            key={part.key}
            aria-label={part.title}
            selectionMode="multiple"
            selectedKeys={part.rows.filter((row) => !hidden.has(row.id)).map((row) => row.id)}
            onSelectionChange={(keys) => {
              for (const { id } of part.rows)
                if ((keys === 'all' || keys.has(id)) === hidden.has(id)) onToggle(id);
            }}
          >
            {parts.length > 1 && <DropdownMenuLabel>{part.title}</DropdownMenuLabel>}
            {part.rows.map((row) => (
              <DropdownMenuItem key={row.id} id={row.id} textValue={row.name}>
                {row.mark}
                <span>{row.name}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        ))}
        {named && <FilterReset onReset={() => dropped.forEach(({ id }) => onToggle(id))} />}
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
