import { useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import {
  AgentAvatar,
  AGENT_GRID,
  Empty,
  TILE_CARD_HEIGHT,
  TILES_HEAD_ROOM,
  usePagePicks,
} from '@/features/cloud';
import { dropDraft } from '@/lib/drafts';
import { formatRelativeTime } from '@/lib/format';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { pageRowsClass } from '@/lib/page-row';
import { SelectedMark } from '@/components/selection-marks';
import { GridList, GridListItem, itemControlProps, SELECT_ID } from '@/components/ui/grid-list';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { gridSelectionProps } from '@/hooks/use-grid-selection';
import {
  highlightedCardClass,
  highlightedRowClass,
  selectedRowClass,
} from '@/lib/selection-classes';
import { Icon } from '@/components/icon';
import { useSender } from '../hooks/useSender';
import { useWorkspaceDrafts, type DraftPlace } from '../hooks/useWorkspaceDrafts';
import { DRAFT_KINDS, draftsOf, summary, type DraftKind, type DraftView } from '../lib/draft-kinds';
import { NEW_MAIL } from '../lib/mail';
import { ConversationMark } from './ConversationSearch';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionMenu } from '@/components/action-menu';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import {
  Item,
  ItemContent,
  ItemTitle,
  ItemMedia,
  ItemDescription,
  ItemActions,
} from '@/components/ui/item';

/** A draft's mark: the conversation's, the agent's picture, a mail's or a new agent's sign. */
function PlaceMark({ place }: { place: DraftPlace }) {
  if (place.kind === 'conversation') return <ConversationMark conversation={place.channel} />;
  if (place.kind === 'agent') return <AgentAvatar id={place.agentId} size={18} />;
  if (place.kind === 'mail' || place.kind === 'mail-new') return <Icon name="mail" size={18} />;
  return <Icon name="autoAwesome" size={18} />;
}

/**
 * „Entwürfe“: what was written and not sent – in a conversation (areas, groups, people), to an
 * agent, as a mail's answer or a new mail, as a new agent's order (an area's too) – in one list,
 * the same on every device. A click goes on writing there; „Löschen“ throws a draft away.
 */
export function DraftList({
  query = '',
  kind = 'all',
  view = 'list',
}: {
  /** The page's search: only drafts with every word in their name or text. */
  query?: string;
  kind?: DraftKind;
  view?: DraftView;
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
      { label: 'Löschen', icon: 'delete', tone: 'danger', onSelect: () => setDeleting(keys) },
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
          icon="edit"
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
          icon={query.trim() ? 'search' : 'edit'}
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
  const menuOf = (key: string, title: string, row = false) => (
    <ActionMenu
      label={`Aktionen für den Entwurf in „${title}“`}
      // At a row's end as small as every row's (`pageRowClass`).
      {...(row ? { triggerSize: 'icon-sm' as const } : {})}
      actions={[
        { label: 'Löschen', icon: 'delete', tone: 'danger', onSelect: () => setDeleting([key]) },
      ]}
    />
  );
  return (
    <>
      {view === 'tiles' ? (
        // As the agents' cards: as many side by side as fit, each as high as the next.
        <GridList
          aria-label="Entwürfe"
          layout="grid"
          {...listProps}
          className={cn(AGENT_GRID, TILES_HEAD_ROOM)}
        >
          {entries.map(({ key, place, name: title, draft }) => (
            <GridListItem
              key={key}
              {...itemOf(key, title)}
              className={cn(
                'group relative flex flex-col',
                TILE_CARD_HEIGHT,
                // Picked: as an agent's card – one alone lit, several marked.
                isPicked(key) &&
                  (alone(key) ? highlightedCardClass : 'scale-[0.97] ring-2 ring-(--selection)!'),
              )}
            >
              {isPicked(key) && !alone(key) && <SelectedMark />}
              {/* shadcn's card as it ships. */}
              <Card size="sm" className="h-full">
                <CardContent className="flex min-h-0 flex-1 flex-col gap-2">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex size-[18px] shrink-0 items-center justify-center">
                      <PlaceMark place={place} />
                    </span>
                    <CardTitle className="min-w-0 flex-1 truncate">{title}</CardTitle>
                    <span
                      {...itemControlProps}
                      className="relative -mt-1.5 -mr-1 flex h-8 items-center"
                    >
                      {menuOf(key, title)}
                    </span>
                  </div>
                  <p
                    title={draft.text}
                    className="line-clamp-3 text-xs leading-[17px] text-fg-muted"
                  >
                    {summary(draft)}
                  </p>
                  <span className="mt-auto text-xs text-fg-subtle">
                    {formatRelativeTime(draft.at)}
                  </span>
                </CardContent>
              </Card>
            </GridListItem>
          ))}
        </GridList>
      ) : (
        <div>
          {/* Over the rows' name and time, inset as every page's rows (`PAGE_ROW_INSET`). */}
          <ListHeader className="flex gap-2">
            <ColumnLabel label="Name" afterMark className="flex-1" />
            <ColumnLabel label="Geändert" className="justify-end" />
            <span aria-hidden className="w-7 shrink-0" />
          </ListHeader>
          {/* Rows as every page's (`pageRowsClass`): 36 high, 4 apart, each level with one of the
              side bar's – name and what was written as two small lines in one. */}
          <GridList aria-label="Entwürfe" {...listProps} className={cn('w-full', pageRowsClass)}>
            {entries.map(({ key, place, name: title, draft }) => (
              <GridListItem
                key={key}
                {...itemOf(key, title)}
                className={cn(
                  'relative flex data-focus-visible:ring-inset',
                  isPicked(key) && (alone(key) ? highlightedRowClass : selectedRowClass),
                )}
              >
                {/* Inset as every page's row (`PAGE_ROW_INSET`): the mark 6px in, the menu 4px. */}
                <Item size="sm" className="h-9 flex-nowrap py-0! pr-1! pl-1.5!">
                  <ItemMedia>
                    <span className="flex w-6 shrink-0 items-center justify-center">
                      <PlaceMark place={place} />
                    </span>
                  </ItemMedia>
                  <ItemContent className="min-w-0 gap-0">
                    <ItemTitle className="max-w-full min-w-0 leading-[18px]">
                      <span className="truncate">{title}</span>
                    </ItemTitle>
                    <ItemDescription
                      className="line-clamp-none truncate text-xs leading-4"
                      title={draft.text}
                    >
                      {summary(draft)}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <span {...itemControlProps} className="relative flex items-center gap-2">
                      <span className="text-xs text-fg-subtle">{formatRelativeTime(draft.at)}</span>
                      {menuOf(key, title, true)}
                    </span>
                  </ItemActions>
                </Item>
              </GridListItem>
            ))}
          </GridList>
        </div>
      )}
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
          confirmIcon="delete"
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
