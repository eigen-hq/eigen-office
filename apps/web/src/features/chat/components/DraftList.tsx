import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { ROW_MENU_CLASS, useRowMenu, type RowMenuOptions } from '@/hooks/use-row-menu';
import { AreaMark, Empty, usePagePicks } from '@/features/cloud';
import { dropDraft } from '@/lib/drafts';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { GridList, GridListItem, itemControlProps, SELECT_ID } from '@/components/ui/grid-list';
import { gridSelectionProps } from '@/hooks/use-grid-selection';
import { selectedRowClass } from '@/lib/selection-classes';
import { useChat } from '../hooks/useChat';
import { useWorkspaceDrafts, type DraftPlace } from '../hooks/useWorkspaceDrafts';
import { DRAFT_KINDS, draftsOf, kindOf, summary, type DraftKind } from '../lib/draft-kinds';
import { NEW_MAIL } from '../lib/mail';
import { dateTimeOf } from '../lib/time';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import { MagnifyingGlassIcon, PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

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
  const ui = useChat();
  const areaId =
    place.kind === 'conversation'
      ? place.channel.areaId
      : place.kind === 'agent'
        ? place.agent.areaId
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
  query,
  kind,
}: {
  /** The page's search: only drafts with every word in their name or text. */
  query: string;
  kind: DraftKind;
}) {
  const ui = useChat();
  const all = useWorkspaceDrafts();
  const entries = draftsOf(all, kind, query);
  const [deleting, setDeleting] = useState<readonly string[] | null>(null);
  // Picked as files are – a box, ⌘/Shift-click, ⌘A –, then deleted together.
  const selection = usePagePicks({
    ids: entries.map((entry) => entry.key),
    label: t('Ausgewählte Entwürfe'),
    actions: (keys) => [
      {
        label: t('Löschen'),
        icon: <TrashIcon />,
        tone: 'danger',
        onSelect: () => setDeleting(keys),
      },
    ],
    remove: (keys) => () => setDeleting(keys),
  });
  const navigate = useNavigate();
  const isPicked = (key: string) => selection?.selected.has(key) ?? false;
  // One picked alone is the one in hand: lit, not marked as one of several (as a file).
  const alone = (key: string) => isPicked(key) && selection?.selected.size === 1;
  if (!ui.home) return null;
  if (all.length === 0) {
    return (
      // At the height of every empty list there.
      <div className="m-auto in-data-empty-frame:my-0">
        <Empty
          icon={PencilSimpleIcon}
          title={t('Keine Entwürfe')}
          message={t(
            'Was du in einem Chat, an einen Agenten oder als Mail schreibst und nicht abschickst, steht hier.',
          )}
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
            query.trim()
              ? t('Keine Treffer für „{{query}}“', { query: query.trim() })
              : t('Keine Entwürfe unter „{{label}}“', { label })
          }
          message={
            query.trim()
              ? t('Gesucht wird im Namen und im Text.')
              : t('Was du dort schreibst und nicht abschickst, steht hier.')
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
        : routes.cloudAgents(ui.workspace.id);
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
  const labelOf = (title: string) => t('Aktionen für den Entwurf in „{{title}}“', { title });
  const actionsOf = (key: string): MenuAction[] => [
    {
      label: t('Löschen'),
      icon: <TrashIcon />,
      tone: 'danger',
      onSelect: () => setDeleting([key]),
    },
  ];
  return (
    <>
      <div className="@container">
        <ListHeader className="flex gap-3">
          <ColumnLabel label={t('Text')} afterMark className={COLUMNS.text} />
          <ColumnLabel label={t('Name')} className={COLUMNS.name} />
          <ColumnLabel label={t('Ort')} className={COLUMNS.place} />
          <span className={cn('flex items-center gap-2', COLUMNS.date)}>
            <ColumnLabel label={t('Geändert')} className="ml-auto @max-lg:hidden" />
            {/* The rows' menu. */}
            <span aria-hidden className="w-8 shrink-0" />
          </span>
        </ListHeader>
        {/* Rows as every page's (`pageRowClass`, `pageRowsClass`): what kind it is, what was
            written, to whom or what, where that lies, when – its menu at the end. */}
        <GridList aria-label={t('Entwürfe')} {...listProps} className={pageRowsClass}>
          {entries.map(({ key, place, name: title, draft }) => (
            <DraftRow
              key={key}
              id={key}
              textValue={title}
              menuLabel={labelOf(title)}
              actions={actionsOf(key)}
              instead={isPicked(key) && !alone(key) && selection?.onSelectionMenu}
              className={cn(pageRowClass, 'flex gap-3', isPicked(key) && selectedRowClass)}
            >
              <span className={cn('flex items-center gap-3', COLUMNS.text)}>
                <span className={rowMarkClass}>
                  <KindMark place={place} />
                </span>
                {/* Only a subject or files so far: said, not left empty. */}
                <span title={draft.text} className="truncate text-sm text-foreground">
                  {summary(draft) || (
                    <span className="text-muted-foreground">{t('Ohne Text')}</span>
                  )}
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
              <span {...itemControlProps} className={cn('flex items-center gap-2', COLUMNS.date)}>
                <span className="ml-auto text-xs whitespace-nowrap text-muted-foreground tabular-nums @max-lg:hidden">
                  {dateTimeOf(draft.at)}
                </span>
                <span className="flex w-8 shrink-0 justify-center">
                  {/* At a row's end as small as every row's (`pageRowClass`). */}
                  <ActionMenu
                    label={labelOf(title)}
                    triggerSize="icon-sm"
                    actions={actionsOf(key)}
                  />
                </span>
              </span>
            </DraftRow>
          ))}
        </GridList>
      </div>
      {deleting && (
        <ConfirmDialog
          onClose={() => setDeleting(null)}
          title={
            deleting.length === 1
              ? t('Entwurf löschen?')
              : t('{{deleting}} Entwürfe löschen?', { deleting: deleting.length })
          }
          description={
            deleting.length === 1
              ? t('Was du in „{{name}}“ geschrieben hast, ist dann weg.', {
                  name: name(deleting[0] ?? ''),
                })
              : t('Was du dort geschrieben hast, ist dann weg.')
          }
          confirmLabel={t('Löschen')}
          confirmIcon={TrashIcon}
          onConfirm={() => {
            for (const key of deleting) dropDraft(key);
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}

/** A draft's row: its id for the box, its menu – on one of several picked their shared one. */
function DraftRow({
  id,
  menuLabel,
  actions,
  instead,
  className,
  children,
  ...props
}: {
  id: string;
  textValue: string;
  menuLabel: string;
  actions: readonly MenuAction[];
  instead: RowMenuOptions['instead'];
  className: string;
  children: ReactNode;
}) {
  const menu = useRowMenu({ instead });
  return (
    <GridListItem
      {...props}
      id={id}
      {...{ [SELECT_ID]: id }}
      {...menu.captureProps}
      className={cn(className, ROW_MENU_CLASS)}
    >
      {children}
      {menu.at && (
        <ActionContextMenu label={menuLabel} actions={actions} at={menu.at} onClose={menu.close} />
      )}
    </GridListItem>
  );
}
