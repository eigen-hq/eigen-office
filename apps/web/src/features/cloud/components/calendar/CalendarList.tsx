import {
  keptHiddenCalendarsKey,
  MAX_KEPT_HIDDEN_CALENDARS,
  type Calendar,
  type CloudAreaColor,
} from '@slider/shared';
import {
  useId,
  useMemo,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { useCreateCalendar, useDeleteCalendar, useKept, useUpdateCalendar } from '@/lib/api';
import { routes } from '@/lib/routes';
import { pageRowsClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { useCloud } from '../../hooks/useCloud';
import { AreaColorPicker } from '../AreaColorPicker';
import { useCalendarAccounts, type CalendarAccount } from './CalendarAccounts';
import { colorOf, TODOS } from './entries';
import { WORKSPACE_SOURCE } from './sources';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import {
  KeyIcon,
  ListChecksIcon,
  PaletteIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react';

const hiddenKey = (workspaceId: string) => `slider.calendar.hidden:${workspaceId}`;
const NONE_HIDDEN: readonly string[] = [];
const hiddenList = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((each): each is string => typeof each === 'string') : [];

/** The calendars one hid here – kept on the account, the same on the phone beside the computer. */
export function useHiddenCalendars(workspaceId: string) {
  const [list, keep] = useKept(
    keptHiddenCalendarsKey(workspaceId),
    hiddenKey(workspaceId),
    hiddenList,
    NONE_HIDDEN,
  );
  const hidden = useMemo<ReadonlySet<string>>(() => new Set(list), [list]);
  const toggle = (id: string) =>
    keep((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return [...next].slice(-MAX_KEPT_HIDDEN_CALENDARS);
    });
  return { hidden, toggle };
}

interface Node {
  calendar: Calendar;
  children: Node[];
}

/**
 * Areas' calendars as their areas stand (an area in an area after it), the ones made in an area or
 * in one's own after theirs – all side by side in the list, none indented.
 */
function tree(
  calendars: readonly Calendar[],
  areaOrder: (areaId: string) => number,
  areaParent: (areaId: string) => string | null,
) {
  const nodes = new Map(
    calendars.map((calendar) => [calendar.id, { calendar, children: [] } as Node]),
  );
  const areaRoot = new Map(
    calendars
      .filter((each) => each.kind === 'area' && !each.parentId)
      .map((each) => [each.areaId!, each.id]),
  );
  const roots: Node[] = [];
  for (const node of nodes.values()) {
    const { calendar } = node;
    const above =
      calendar.parentId ??
      (calendar.kind === 'area' && calendar.areaId && areaParent(calendar.areaId)
        ? (areaRoot.get(areaParent(calendar.areaId)!) ?? null)
        : null);
    const parent = above ? nodes.get(above) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const order = (node: Node) =>
    node.calendar.kind === 'area' && !node.calendar.parentId
      ? areaOrder(node.calendar.areaId!)
      : 1e6;
  const sort = (list: Node[]) => {
    list.sort((a, b) => order(a) - order(b));
    for (const node of list) sort(node.children);
  };
  sort(roots);
  return roots;
}

/**
 * The calendars one sees, beside the calendar as Apple's: the workspace's areas, one's private
 * ones, each account's under its name, the to-dos – each shown or hidden with its box, one under
 * the other (none under another: the user, 2026-11-26). A new one is typed in place: an area's by
 * the area's „+“, one's own by „Meine Kalender“'s, an account's by the account's. A calendar's „…“ or a
 * right click on it renames it in place, colours it (not an area's: the area's colour; not one's
 * private one: one's own) and deletes it. The accounts themselves – connected, signed in anew,
 * renamed, deleted – are on „Konten“.
 */
export function CalendarList({
  calendars,
  hidden,
  source = null,
  onToggle,
}: {
  calendars: readonly Calendar[];
  hidden: ReadonlySet<string>;
  /** The page's source (`sources.ts`): its groups alone – the workspace's with the to-dos. */
  source?: string | null;
  onToggle: (id: string) => void;
}) {
  const ui = useCloud();
  const areas = ui.home?.areas ?? [];
  const areaIndex = (areaId: string) => {
    const index = areas.findIndex((area) => area.id === areaId);
    return index < 0 ? -1 : index;
  };
  const areaParent = (areaId: string) => areas.find((area) => area.id === areaId)?.parentId ?? null;
  const own = calendars.filter((each) => each.kind !== 'mail');
  const shared = tree(
    own.filter((each) => each.kind === 'area'),
    areaIndex,
    areaParent,
  );
  const mine = tree(
    own.filter((each) => each.kind === 'private'),
    areaIndex,
    areaParent,
  );
  const accounts = useCalendarAccounts(ui.workspace.id, calendars) ?? [];
  const ofWorkspace = !source || source === WORKSPACE_SOURCE;
  return (
    <nav aria-label="Kalender" className="flex flex-col gap-4">
      {ofWorkspace && (
        <>
          <Group title={ui.workspace.name}>
            {shared.map((node) => (
              <Row key={node.calendar.id} node={node} hidden={hidden} onToggle={onToggle} />
            ))}
          </Group>
          <MineGroup nodes={mine} hidden={hidden} onToggle={onToggle} />
        </>
      )}
      {accounts
        .filter((account) => account.calendars.length > 0 && (!source || source === account.id))
        .map((account) => (
          <AccountGroup key={account.id} account={account} hidden={hidden} onToggle={onToggle} />
        ))}
      {ofWorkspace && (
        <Group title="Weiteres">
          <Check
            label="Aufgaben"
            color="var(--muted-foreground)"
            checked={!hidden.has(TODOS)}
            onChange={() => onToggle(TODOS)}
            lead={<ListChecksIcon className="size-3 shrink-0 text-muted-foreground" />}
          />
        </Group>
      )}
    </nav>
  );
}

/** One's own calendars: a new one made in one's own (`parentId` its first, which every user has). */
function MineGroup({
  nodes,
  hidden,
  onToggle,
}: {
  nodes: Node[];
  hidden: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  const ui = useCloud();
  const create = useCreateCalendar(ui.workspace.id);
  const [adding, setAdding] = useState(false);
  const own = nodes.find((node) => !node.calendar.parentId)?.calendar;
  return (
    <Group
      title="Meine Kalender"
      action={
        own?.canEdit && (
          <Button
            aria-label="Neuer Kalender in Meine Kalender"
            size="icon-xs"
            onPress={() => setAdding(true)}
            variant="ghost"
            title="Neuer Kalender in Meine Kalender"
          >
            <PlusIcon />
          </Button>
        )
      }
    >
      {nodes.map((node) => (
        <Row key={node.calendar.id} node={node} hidden={hidden} onToggle={onToggle} />
      ))}
      {adding && own && (
        <NameField
          initial=""
          label="Neuer Kalender"
          onDone={(name) => {
            setAdding(false);
            if (name) {
              create.mutate(
                { parentId: own.id, name },
                { onError: (error: Error) => ui.notify(error.message, 'danger') },
              );
            }
          }}
        />
      )}
    </Group>
  );
}

/**
 * An account's calendars under its name: a new one made in it with its „+“ (typed in place, as a
 * sub-calendar). Signed out or kept to reading: a quiet mark to „Konten“, where it signs in anew.
 */
function AccountGroup({
  account,
  hidden,
  onToggle,
}: {
  account: CalendarAccount;
  hidden: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  const ui = useCloud();
  const create = useCreateCalendar(ui.workspace.id);
  const [adding, setAdding] = useState(false);
  const canAdd = account.calendars.some((each) => each.canAddCalendar);
  const why = account.signedOut
    ? 'Nicht verbunden – mehr unter „Konten“'
    : account.readOnly
      ? 'Nur zum Ansehen'
      : null;
  return (
    <Group
      title={account.name}
      hint={
        why && (
          <TooltipTrigger>
            <Link
              to={routes.cloudCalendarAccounts(ui.workspace.id)}
              aria-label={why}
              className="flex shrink-0 text-muted-foreground"
            >
              <KeyIcon className="size-3 shrink-0" />
            </Link>
            <Tooltip placement="bottom">{why}</Tooltip>
          </TooltipTrigger>
        )
      }
      action={
        canAdd && (
          <Button
            aria-label={`Neuer Kalender in ${account.name}`}
            size="icon-xs"
            onPress={() => setAdding(true)}
            variant="ghost"
            title={`Neuer Kalender in ${account.name}`}
          >
            <PlusIcon />
          </Button>
        )
      }
    >
      {account.calendars.map((calendar) => (
        <Row
          key={calendar.id}
          node={{ calendar, children: [] }}
          hidden={hidden}
          onToggle={onToggle}
        />
      ))}
      {adding && (
        <NameField
          initial=""
          label="Neuer Kalender"
          onDone={(name) => {
            setAdding(false);
            if (name) {
              create.mutate(
                { mailAccountId: account.id, name },
                { onError: (error: Error) => ui.notify(error.message, 'danger') },
              );
            }
          }}
        />
      )}
    </Group>
  );
}

function Group({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  /** Right after the title, always there (an account to sign in anew). */
  hint?: ReactNode;
  /** At the end, e.g. the group's „+“ – there on pointing or focus. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-0.5">
      {action || hint ? (
        <div className="group flex h-6 min-w-0 items-center gap-1">
          <h3 className="min-w-0 truncate text-xs font-medium text-muted-foreground">{title}</h3>
          {hint}
          {/* As a calendar's „…“: there on pointing or focus. */}
          <span className="ml-auto flex items-center opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
            {action}
          </span>
        </div>
      ) : (
        <h3 className="truncate pb-1 text-xs font-medium text-muted-foreground">{title}</h3>
      )}
      <ul className={pageRowsClass}>{children}</ul>
    </section>
  );
}

/** A box in the calendar's colour: filled while it is shown. */
function Check({
  label,
  color,
  checked,
  onChange,
  lead,
  trailing,
  onContextMenu,
}: {
  label: string;
  color: string;
  checked: boolean;
  onChange: () => void;
  lead?: ReactNode;
  trailing?: ReactNode;
  /** A right click: the row's „…“ at the pointer. */
  onContextMenu?: (event: MouseEvent) => void;
}) {
  const id = useId();
  return (
    <li
      // Free in the aside, its box level with the words above: no inset of its own.
      className="group flex h-8 min-w-0 items-center gap-2"
      style={{ '--check': color } as CSSProperties}
      title={checked ? `${label} ausblenden` : `${label} einblenden`}
      onContextMenu={onContextMenu}
    >
      {/* shadcn's checkbox in the calendar's colour; its label beside it clicks it too. */}
      <Checkbox
        id={id}
        isSelected={checked}
        onChange={onChange}
        aria-labelledby={`${id}-label`}
        className="border-(--check) data-selected:border-(--check) data-selected:bg-(--check) data-selected:text-white dark:data-selected:bg-(--check)"
      />
      <label htmlFor={id} className="flex h-full min-w-0 flex-1 items-center gap-2 text-sm">
        {lead}
        <span
          id={`${id}-label`}
          className={cn('truncate', checked ? 'text-foreground' : 'text-muted-foreground')}
        >
          {label}
        </span>
      </label>
      {trailing && <span className="flex shrink-0 items-center">{trailing}</span>}
    </li>
  );
}

function Row({
  node,
  hidden,
  onToggle,
}: {
  node: Node;
  hidden: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  const ui = useCloud();
  const create = useCreateCalendar(ui.workspace.id);
  const update = useUpdateCalendar(ui.workspace.id);
  const remove = useDeleteCalendar(ui.workspace.id);
  const { calendar } = node;
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [coloring, setColoring] = useState(false);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  /** Deleted – or, someone else's at a mailbox's provider, only taken off one's list there. */
  const [deleting, setDeleting] = useState<'delete' | 'remove' | null>(null);
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  // A new one in an area: by the area's own calendar (one's own: „Meine Kalender“'s „+“).
  const canAdd = calendar.canEdit && calendar.kind === 'area' && !calendar.parentId;
  const actions: MenuAction[] = [];
  if (calendar.canManage) {
    actions.push({
      label: 'Umbenennen',
      icon: <PencilSimpleIcon />,
      onSelect: () => setRenaming(true),
    });
    // An area's calendars are in the area's colour.
    if (calendar.kind !== 'area') {
      actions.push({
        label: 'Farbe …',
        icon: <PaletteIcon />,
        onSelect: () => setColoring(true),
      });
    }
  }
  if (calendar.canDelete) {
    actions.push({
      label: 'Löschen',
      icon: <TrashIcon />,
      tone: 'danger',
      onSelect: () => setDeleting('delete'),
    });
  }
  if (calendar.canRemove) {
    actions.push({
      label: 'Entfernen',
      icon: <TrashIcon />,
      tone: 'danger',
      onSelect: () => setDeleting('remove'),
    });
  }
  return (
    <>
      {renaming ? (
        <NameField
          initial={calendar.name}
          label="Name des Kalenders"
          onDone={(name) => {
            setRenaming(false);
            if (name && name !== calendar.name) {
              update.mutate({ id: calendar.id, change: { name } }, { onError: fail });
            }
          }}
        />
      ) : (
        <Check
          label={calendar.name}
          color={colorOf(calendar.color)}
          checked={!hidden.has(calendar.id)}
          onChange={() => onToggle(calendar.id)}
          onContextMenu={
            actions.length > 0
              ? (event) => {
                  if (event.shiftKey) return;
                  event.preventDefault();
                  setMenuAt({ x: event.clientX, y: event.clientY });
                }
              : undefined
          }
          trailing={
            (canAdd || actions.length > 0) && (
              <span className="flex items-center opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                {canAdd && (
                  <Button
                    aria-label={`Neuer Kalender in ${calendar.name}`}
                    size="icon-xs"
                    onPress={() => setAdding(true)}
                    variant="ghost"
                    title={`Neuer Kalender in ${calendar.name}`}
                  >
                    <PlusIcon />
                  </Button>
                )}
                {actions.length > 0 && (
                  <ActionMenu
                    label={`Mehr zu ${calendar.name}`}
                    triggerSize="icon-xs"
                    actions={actions}
                  />
                )}
              </span>
            )
          }
        />
      )}
      {node.children.map((child) => (
        <Row key={child.calendar.id} node={child} hidden={hidden} onToggle={onToggle} />
      ))}
      {adding && (
        <NameField
          initial=""
          label="Neuer Kalender"
          onDone={(name) => {
            setAdding(false);
            if (name) create.mutate({ parentId: calendar.id, name }, { onError: fail });
          }}
        />
      )}
      {menuAt && (
        <ActionContextMenu
          label={`Aktionen für ${calendar.name}`}
          at={menuAt}
          onClose={() => setMenuAt(null)}
          actions={actions}
        />
      )}
      {coloring && (
        <CalendarColorDialog
          calendar={calendar}
          onClose={() => setColoring(false)}
          onPick={(color) => {
            setColoring(false);
            if (color !== calendar.color) {
              update.mutate({ id: calendar.id, change: { color } }, { onError: fail });
            }
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          onClose={() => setDeleting(null)}
          title={`„${calendar.name}“ ${deleting === 'remove' ? 'entfernen' : 'löschen'}?`}
          description={
            deleting === 'remove'
              ? 'Er verschwindet aus deiner Liste. Der Kalender selbst und seine Termine bleiben.'
              : calendar.kind === 'mail'
                ? 'Der Kalender und alle seine Termine sind dann auch beim Anbieter weg.'
                : 'Der Kalender und alle seine Termine sind dann für alle weg.'
          }
          confirmLabel={deleting === 'remove' ? 'Entfernen' : 'Löschen'}
          confirmIcon={TrashIcon}
          onConfirm={() => {
            const how = deleting;
            setDeleting(null);
            remove
              .mutateAsync(calendar.id)
              .then(
                () => ui.notify(`„${calendar.name}“ ${how === 'remove' ? 'entfernt' : 'gelöscht'}`),
                fail,
              );
          }}
        />
      )}
    </>
  );
}

/** „Farbe …“: a calendar's colour – one on offer or one of one's own, as a folder's. */
function CalendarColorDialog({
  calendar,
  onClose,
  onPick,
}: {
  calendar: Calendar;
  onClose: () => void;
  onPick: (color: CloudAreaColor) => void;
}) {
  const label = useId();
  const [color, setColor] = useState<CloudAreaColor>(calendar.color as CloudAreaColor);
  return (
    <ConfirmDialog
      onClose={onClose}
      title="Farbe des Kalenders"
      tone="primary"
      confirmLabel="Sichern"
      onConfirm={() => onPick(color)}
    >
      <div className="flex flex-col gap-2">
        <span id={label} className="truncate text-xs text-muted-foreground">
          {calendar.name}
        </span>
        <AreaColorPicker
          value={color}
          onChange={(next) => next && setColor(next)}
          labelledBy={label}
        />
      </div>
    </ConfirmDialog>
  );
}

/** A name typed where the calendar will stand: Enter keeps it, Esc or leaving empty drops it. */
function NameField({
  initial,
  label,
  onDone,
}: {
  initial: string;
  label: string;
  onDone: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <li className="flex h-8 items-center">
      <Input
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => onDone(name.trim())}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur();
          if (event.key === 'Escape') {
            event.stopPropagation();
            onDone('');
          }
        }}
        maxLength={80}
        placeholder={label}
        aria-label={label}
        className="min-w-0 flex-1"
      />
    </li>
  );
}
