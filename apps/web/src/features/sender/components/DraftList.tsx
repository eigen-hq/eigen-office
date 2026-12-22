import { useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { AreaMark, Empty, usePagePicks } from '@/features/cloud';
import { dropDraft } from '@/lib/drafts';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { GridList, GridListItem, itemControlProps, SELECT_ID } from '@/components/ui/grid-list';
import { gridSelectionProps } from '@/hooks/use-grid-selection';
import { highlightedRowClass, selectedRowClass } from '@/lib/selection-classes';
import { useSender } from '../hooks/useSender';
import { useWorkspaceDrafts, type DraftPlace } from '../hooks/useWorkspaceDrafts';
import { DRAFT_KINDS, draftsOf, kindOf, summary, type DraftKind } from '../lib/draft-kinds';
import { NEW_MAIL } from '../lib/mail';
import { dateTimeOf } from '../lib/time';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionMenu } from '@/components/action-menu';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import { MagnifyingGlassIcon, PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';

/** Narrow (a panel open beside it), the words keep their room: the place, then the name go. */
const COLUMNS = {
  text: 'min-w-0 flex-1',
  name: 'w-56 min-w-0 @max-2xl:w-36 @max-md:hidden',
  place: 'w-36 min-w-0 @max-3xl:hidden',
  date: 'w-40 shrink-0 @max-lg:w-8',
};

/** Where it is written, at a glance: the sign of its tab – a chat, an agent, a mail. */
function KindMark({ place }: { place: DraftPlace }) {
  const kind = DRAFT_KINDS.find((each) => each.value === kindOf(place));
  if (!kind) return null;
  return <kind.icon role="img" aria-label={kind.label} className="size-4 shrink-0" />;
}

/** The area its chat or agent belongs to, else the workspace. */
function DraftArea({ place }: { place: DraftPlace }) {
  const ui = useSender();
  const areaId =
    place.kind === 'conversation'
      ? place.channel.areaId
      : place.kind === 'agent'
        ? place.agent?.areaId
        : place.kind === 'agent-new'
          ? place.areaId
          : null;
  const areas = ui.home?.areas ?? [];
  const area = areas.find((each) => (areaId ? each.id === areaId : each.root)) ?? {
    name: ui.workspace.name,
    root: true,
  };
  return (
    <>
      <AreaMark area={area} />
      <span className="truncate">{area.name}</span>
    </>
  );
}

/**
 * „Entwürfe“: what was written and not sent – in a conversation (areas, groups, people), to an
 * agent, as a mail's answer or a new mail, as a new agent's order (an area's too) – in one list,
 * the same on every device. A click goes on writing there; „Löschen“ throws a draft away.
 */
export function DraftList({
  query = '',
  kind = 'all',
}: {
  /** The page's search: only drafts with every word in their name or text. */
  query?: string;
  kind?: DraftKind;
}) {
  const ui = useSender();
  const all = useWorkspaceDrafts();
  const entries = draftsOf(all, kind, query);
  const [deleting, setDeleting] = useState<readonly string[] | null>(null);
  // Picked as files are, in Cloud and in Sender – a box, ⌘/Shift-click, ⌘A –, then deleted together.
  const selection = usePagePicks({
    ids: entries.map((entry) => entry.key),
    label: 'Ausgewählte Entwürfe',
    actions: (keys) => [
      { label: 'Löschen', icon: <TrashIcon />, tone: 'danger', onSelect: () => setDeleting(keys) },
    ],
    remove: (keys) => (keys.length > 0 ? () => setDeleting(keys) : undefined),
  });
  const navigate = useNavigate();
  const isPicked = (key: string) => selection?.selected.has(key) ?? false;
  // One picked alone is the one in hand: lit, not marked as one of several (as a file).
  const alone = (key: string) => isPicked(key) && selection?.selected.size === 1;
  // An item of the list: its id for the box, its menu at a right click – on one of several
  // picked their shared one (its own: `Menu` at its end).
  const itemOf = (key: string, title: string) => ({
    id: key,
    textValue: title,
    [SELECT_ID]: key,
    onContextMenu: (event: MouseEvent) => {
      if (!selection || !isPicked(key) || selection.selected.size < 2) return;
      event.preventDefault();
      selection.onSelectionMenu({ x: event.clientX, y: event.clientY });
    },
  });
  if (!ui.home) return null;
  if (all.length === 0) {
    return (
      // In the middle in Sender; on a Cloud page at the height of every empty list there.
      <div className="m-auto in-data-empty-frame:my-0">
        <Empty
          icon={PencilSimpleIcon}
          title="Keine Entwürfe"
          message="Was du in einem Chat, an einen Agenten oder als Mail schreibst und nicht abschickst, steht hier."
        />
      </div>
    );
  }
  if (entries.length === 0) {
    const label = DRAFT_KINDS.find((each) => each.value === kind)?.label ?? '';
    return (
      <div className="m-auto in-data-empty-frame:my-0">
        <Empty
          icon={query.trim() ? MagnifyingGlassIcon : PencilSimpleIcon}
          title={
            query.trim() ? `Keine Treffer für „${query.trim()}“` : `Keine Entwürfe unter „${label}“`
          }
          message={
            query.trim()
              ? 'Gesucht wird im Namen und im Text.'
              : 'Was du dort schreibst und nicht abschickst, steht hier.'
          }
        />
      </div>
    );
  }
  const name = (key: string) => all.find((each) => each.key === key)?.name ?? '';
  const pathOf = (place: DraftPlace) => {
    if (place.kind === 'conversation') return ui.pathOf(place.channel);
    if (place.kind === 'mail') return ui.mailThreadPath(place.threadId);
    if (place.kind === 'agent-new')
      return place.areaId
        ? routes.cloudAreaAgents(ui.workspace.id, place.areaId)
        : ui.newPath('agent');
    if (place.kind === 'mail-new') return ui.mailThreadPath(NEW_MAIL);
    return ui.agentPath(place.agentId);
  };
  const keys = entries.map((entry) => entry.key);
  // As the Finder: a click picks, a double click or Enter goes on writing there – where nothing
  // is picked, a click.
  const listProps = {
    ...(selection && gridSelectionProps(selection, keys)),
    onAction: (key: unknown) => {
      const entry = entries.find((each) => each.key === key);
      if (entry) void navigate(pathOf(entry.place));
    },
  };
  const menuOf = (key: string, title: string) => (
    <ActionMenu
      label={`Aktionen für den Entwurf in „${title}“`}
      // At a row's end as small as every row's (`pageRowClass`).
      triggerSize="icon-sm"
      actions={[
        {
          label: 'Löschen',
          icon: <TrashIcon />,
          tone: 'danger',
          onSelect: () => setDeleting([key]),
        },
      ]}
    />
  );
  return (
    <>
      <div className="@container">
        <ListHeader className="flex gap-3">
          <ColumnLabel label="Text" afterMark className={COLUMNS.text} />
          <ColumnLabel label="Name" className={COLUMNS.name} />
          <ColumnLabel label="Ort" className={COLUMNS.place} />
          <span className={cn('flex items-center justify-end gap-2', COLUMNS.date)}>
            <ColumnLabel label="Geändert" atEnd className="@max-lg:hidden" />
            <span aria-hidden className="w-8 shrink-0" />
          </span>
        </ListHeader>
        {/* Rows as every page's (`pageRowClass`, `pageRowsClass`): what kind it is, what was
            written, to whom or what, where that lies, when – its menu at the end. */}
        <GridList aria-label="Entwürfe" {...listProps} className={pageRowsClass}>
          {entries.map(({ key, place, name: title, draft }) => (
            <GridListItem
              key={key}
              {...itemOf(key, title)}
              className={cn(
                pageRowClass,
                'flex gap-3',
                isPicked(key) && (alone(key) ? highlightedRowClass : selectedRowClass),
              )}
            >
              <span className={cn('flex items-center gap-3', COLUMNS.text)}>
                <span className={rowMarkClass}>
                  <KindMark place={place} />
                </span>
                {/* Only a subject or files so far: said, not left empty. */}
                <span title={draft.text} className="truncate text-sm text-foreground">
                  {summary(draft) || <span className="text-muted-foreground">Ohne Text</span>}
                </span>
              </span>
              <span
                title={title}
                className={cn('truncate text-sm text-muted-foreground', COLUMNS.name)}
              >
                {title}
              </span>
              <span
                className={cn(
                  'flex items-center gap-1.5 text-sm text-muted-foreground',
                  COLUMNS.place,
                )}
              >
                <DraftArea place={place} />
              </span>
              <span
                {...itemControlProps}
                className={cn('flex items-center justify-end gap-2', COLUMNS.date)}
              >
                <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums @max-lg:hidden">
                  {dateTimeOf(draft.at)}
                </span>
                <span className="flex w-8 shrink-0 justify-center">{menuOf(key, title)}</span>
              </span>
            </GridListItem>
          ))}
        </GridList>
      </div>
      {deleting && deleting.length > 0 && (
        <ConfirmDialog
          onClose={() => setDeleting(null)}
          title={
            deleting.length === 1 ? 'Entwurf löschen?' : `${deleting.length} Entwürfe löschen?`
          }
          description={
            deleting.length === 1
              ? `Was du in „${name(deleting[0] ?? '')}“ geschrieben hast, ist dann weg.`
              : 'Was du dort geschrieben hast, ist dann weg.'
          }
          confirmLabel="Löschen"
          confirmIcon={TrashIcon}
          onConfirm={() => {
            for (const key of deleting) dropDraft(key);
            ui.notify(
              deleting.length === 1 ? 'Entwurf gelöscht' : `${deleting.length} Entwürfe gelöscht`,
            );
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}
