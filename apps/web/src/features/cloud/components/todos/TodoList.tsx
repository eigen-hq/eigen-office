import {
  cloudAccessAtLeast,
  isOpenTodo,
  markdownToRich,
  MAX_MILESTONE_NAME,
  MAX_PROJECT_NAME,
  searchFold,
  TODO_PRIORITIES,
  TODO_PRIORITY_LABELS,
  TODO_STATUS_LABELS,
  TODO_STATUSES,
  type Attachment,
  type CloudAgentSummary,
  type CloudArea,
  type CloudPerson,
  type Todo,
  type TodoProject,
  type TodoChange,
  type TodoPriority,
  type TodoStatus,
} from '@slider/shared';
import { Fold, PanelPresence } from '@/components/motion';
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  AttachButton,
  AttachmentChips,
  SentAttachments,
  useAttachments,
} from '@/features/attachments';
import {
  useCloudAgents,
  useCloudPeople,
  useCreateMilestone,
  useCreateProject,
  useUpdateProject,
  useMe,
  useMilestones,
  useProjects,
  useNewTodoAgent,
  useOpenChatDirect,
  useSendTodoAgent,
  useTodos,
  useUpdateTodo,
} from '@/lib/api';
import { isTextTarget } from '@/lib/dom';
import {
  CLOUD_CALL_PARAM,
  CLOUD_PROFILE_PARAM,
  CLOUD_THREAD_PARAM,
  CLOUD_EVENT_PARAM,
  CLOUD_FILE_PARAM,
  CLOUD_TODO_PARAM,
  routes,
} from '@/lib/routes';
import { useContextMenuAt } from '../../hooks/useContextMenuAt';
import { useChatOrNull } from '@/features/chat';
import { RichText } from '../chat/rich-text';
import { canCreateDecks } from '@/features/workspaces';
import { SidePanel, SidePanelClose } from '@/components/side-panel';
import { Autocomplete } from 'react-aria-components';
import { SELECT_ID } from '@/components/ui/grid-list';
import { ListBox, ListBoxItem, ListBoxSeparator } from '@/components/ui/list-box';
import { cn } from '@/lib/utils';
import { pageRowClass, pageRowsClass, PLAIN_ROW_INSET } from '@/lib/page-row';
import { useCloud } from '../../hooks/useCloud';
import {
  ALL_SCOPE,
  NO_PROJECT,
  OWN_SCOPE,
  scopeTabs,
  useProjectParam,
  useScope,
  WORKSPACE_SCOPE,
} from '../../lib/scopes';
import { AgentAvatar } from '../AgentAvatar';
import { AreaMark } from '../AreaMark';
import { DueCalendar } from './DueCalendar';
import { TodoThread } from './TodoThread';
import { TodoSubtasks } from './TodoSubtasks';
import { TodoActions, TodoTriage } from './TodoActions';
import { PriorityMark, StatusMark } from './TodoMarks';
import type { CloudItems } from '../FileBrowser';
import { heldUpBy } from './timeline';
import { AiWords, WebTextarea } from '@/lib/links';
import { overlayOpen } from '@/lib/overlays';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ChoiceGroup } from '@/components/choice-group';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { useAreaChoices } from '../../hooks/useAreaChoices';
import { areaPeople, placeIdOf } from '../../lib/areas';
import { UserAvatar } from '@/components/user-avatar';
import { Separator } from '@/components/ui/separator';
import { Card, CardContent } from '@/components/ui/card';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item';
import {
  ArrowRightIcon,
  ArrowSquareOutIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CaretRightIcon,
  ClockIcon,
  EnvelopeSimpleIcon,
  FlagIcon,
  LayoutIcon,
  LinkSimpleIcon,
  ListChecksIcon,
  MagnifyingGlassIcon,
  PaperPlaneTiltIcon,
  PlusIcon,
  RobotIcon,
  SparkleIcon,
  UserIcon,
  UserMinusIcon,
  XIcon,
} from '@phosphor-icons/react';

/** How one comes to „Aufgaben“ (`location.state`): „Neu › Neue Aufgabe“. */
export interface TodosArrival {
  newTodo?: boolean;
}

/** The to-dos a page's search finds: every word in the title, the description or whose it is. */
export function todosSaying(todos: readonly Todo[], query: string) {
  const words = searchFold(query.trim()).split(/\s+/).filter(Boolean);
  if (words.length === 0) return todos;
  return todos.filter((todo) => {
    const hay = searchFold(
      `${todo.title} ${todo.description} ${todo.assignee?.name ?? ''} ${todo.assigneeAgent?.title ?? ''}`,
    );
    return words.every((word) => hay.includes(word));
  });
}

/** The to-do open in the side panel (`?aufgabe=`); clicked again, it closes. */
export function useShownTodo() {
  const [params, setParams] = useSearchParams();
  const id = params.get(CLOUD_TODO_PARAM);
  const set = (next: string | null, replace = false) =>
    setParams(
      (current) => {
        const after = new URLSearchParams(current);
        if (next) after.set(CLOUD_TODO_PARAM, next);
        else after.delete(CLOUD_TODO_PARAM);
        // One panel beside the page: a file's details or an event make way.
        after.delete(CLOUD_FILE_PARAM);
        after.delete(CLOUD_EVENT_PARAM);
        after.delete(CLOUD_CALL_PARAM);
        after.delete(CLOUD_PROFILE_PARAM);
        after.delete(CLOUD_THREAD_PARAM);
        return after;
      },
      { replace },
    );
  return { id, toggle: (todoId: string) => set(id === todoId ? null : todoId), close: set };
}

/**
 * A to-do in the side panel beside the page, as a file's details (`Preview`): its words typed in
 * place, its properties under them. Esc or ✕ closes it; the list stays where it was.
 */
export function TodoPanel() {
  const ui = useCloud();
  const shown = useShownTodo();
  const todos = useTodos(ui.workspace.id, null, shown.id !== null);
  const todo = todos.data?.find((each) => each.id === shown.id) ?? null;
  const change = useChange(todo);
  const missing = shown.id !== null && todos.data !== undefined && !todo;
  useEffect(() => {
    // Deleted (here or by someone else) or never seen: nothing to show.
    if (missing) shown.close(null, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once it is gone
  }, [missing]);
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!shown.id || event.key !== 'Escape' || event.defaultPrevented) return;
    if (isTextTarget(event.target) || overlayOpen()) return;
    event.preventDefault();
    shown.close(null);
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  if (!shown.id || !todo) return <PanelPresence loading={!!shown.id && todos.isPending} />;
  return (
    <PanelPresence>
      <SidePanel aria-label={`Aufgabe #${todo.number}`} onClose={() => shown.close(null)}>
        <TodoDetail key={todo.id} todo={todo} onChange={change} onClose={() => shown.close(null)} />
      </SidePanel>
    </PanelPresence>
  );
}

/**
 * Where „Aufgaben“ stands: the area open – in the overview the open tab's place – its project
 * open and the milestones there. The title, the list and the row over it share it.
 */
export function useTodoPlace(area: CloudArea | null) {
  const ui = useCloud();
  const workspaceId = ui.workspace.id;
  const projects = useProjects(workspaceId, placeIdOf(area));
  const allMilestones = useMilestones(workspaceId, placeIdOf(area));
  const [projectParam, setProject] = useProjectParam();
  // The overview's open tab (the page's title); in an area all are the area's.
  const { current } = useTodoScope();
  const areas = ui.home?.areas ?? [];
  const scope = area || current === ALL_SCOPE ? null : current;
  // The overview's „Alle“: every place at once.
  const everywhere = !area && !scope;
  // A tab's area: the workspace's own, an area – none for „Alle“ and „Meine“.
  const areaOfTab = (key: string | null) =>
    key === WORKSPACE_SCOPE
      ? (areas.find((each) => each.root) ?? null)
      : key && key !== OWN_SCOPE
        ? (areas.find((each) => each.id === key) ?? null)
        : null;
  // The tab's place: the area open – in the overview the tab's.
  const place = area ?? areaOfTab(scope);
  // Projects: an area's, or one's own on „Meine“; on „Alle“ every place's (the user, 2026-12-21).
  const own = !area && scope === OWN_SCOPE;
  const projectPlace = !!place || own;
  const placeProjects = projectPlace
    ? (projects.data ?? []).filter((each) => each.areaId === placeIdOf(place))
    : everywhere
      ? (projects.data ?? [])
      : [];
  // The project open; none picked: every to-do of the place, in a project or none (the user,
  // 2026-12-21: a place starts without a project – no „Standard“).
  const project = placeProjects.find((each) => each.id === projectParam) ?? null;
  // One is named, not known yet which: its views wait for it.
  const projectComes = !project && !!projectParam && projects.isPending;
  const allProjects = projectPlace && !project;
  const projectId = project?.id ?? null;
  // Where a new one goes: the tab's place – on „Alle“ the picked project's, else one's own.
  const target =
    everywhere && project?.areaId
      ? (areas.find((each) => each.id === project.areaId) ?? null)
      : place;
  // A tab whose place is not known (yet): nothing of it – never one's own under its name.
  const lost = !!scope && scope !== OWN_SCOPE && !target;
  // The place's milestones, area and project (on „Alle“ every place's, or the picked project's).
  const milestones = lost
    ? []
    : (allMilestones.data ?? []).filter(
        (milestone) =>
          (everywhere && !project) ||
          (milestone.areaId === placeIdOf(target) &&
            (allProjects || milestone.projectId === projectId)),
      );
  return {
    setProject,
    everywhere,
    target,
    own,
    projectPlace,
    placeProjects,
    project,
    projectId,
    projectComes,
    allProjects,
    lost,
    milestones,
  };
}

/** The overview's tabs (`PlaceTitle`) and the open one – as „Agenten“'s. */
export function useTodoScope() {
  const ui = useCloud();
  return scopeTabs(
    ui.home?.areas ?? [],
    useScope(),
    {
      own: 'Nur du siehst sie',
      workspace: 'Alle im Workspace sehen sie',
    },
    ui.workspace.name,
    ui.ownFiles.name,
  );
}

/** To-dos under one heading („Eingang“, a status): a click on it folds them, its „+“ types one in. */
export function Group({
  lead,
  title,
  count,
  add,
  list,
}: {
  lead?: ReactNode;
  title: string;
  count: number;
  /** Its „+“: a new one typed as its first row, put in with Enter. */
  add?: ((title: string) => void) | undefined;
  /** Its to-dos as a list of their own (a GridList), drawn with the group's look. */
  list: (className: string) => ReactNode;
}) {
  const [shut, setShut] = useState(false);
  const [typing, setTyping] = useState(false);
  const startTyping = () => {
    setShut(false);
    setTyping(true);
  };
  return (
    // Its rows 4px apart, as the side bar's – each level with one of the bar's.
    <section className="flex flex-col gap-1">
      {/* One row: a click on it folds the group, its „+“ inside it at its end (shadcn's
          collapsible, not a link – no underline). */}
      <Collapsible
        isExpanded={!shut}
        onExpandedChange={(open) => setShut(!open)}
        className={cn(pageRowClass, PLAIN_ROW_INSET, 'flex gap-2 has-data-focus-visible:bg-muted')}
      >
        {/* The arrow in the middle of the whole line, its „+“ counted – a click anywhere folds it. */}
        <span className="pointer-events-none absolute left-1/2 z-10 flex -translate-x-1/2">
          <CaretRightIcon
            className={cn('size-3 shrink-0', 'text-muted-foreground', !shut && 'rotate-90')}
          />
        </span>
        <CollapsibleTrigger className="flex h-full min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium text-foreground outline-none">
          {/* Its mark 10px in from the page's edge, level with its rows' first sign (`pageRowClass`). */}
          {lead && <span className="flex shrink-0">{lead}</span>}
          <span className="truncate">{title}</span>
          <span className="font-mono text-muted-foreground tabular-nums">{count}</span>
        </CollapsibleTrigger>
        {add && (
          <Button
            aria-label={`Neue Aufgabe in „${title}“`}
            // 4px from the row's edges all round, as the Bereiche rows' buttons (the user, 2026-12-21).
            size="icon-xs"
            onPress={startTyping}
            variant="ghost"
            title={`Neue Aufgabe in „${title}“`}
            className="shrink-0"
          >
            <PlusIcon />
          </Button>
        )}
      </Collapsible>
      {!shut && typing && add && (
        <NewTodoRow
          placeholder={`Neue Aufgabe in „${title}“ …`}
          onAdd={add}
          onClose={() => setTyping(false)}
        />
      )}
      {/* Folded and unfolded: Aufklappen as everywhere (`Fold`, the user, 2026-12-21); open as the
          page opens, it unfolds from the top (`appear`), as Post's and Gemeinschaft's lists. */}
      <Fold open={!shut} appear>
        {list(pageRowsClass)}
      </Fold>
    </section>
  );
}

/**
 * A new to-do typed where it goes, as its group's first row: Enter puts it in and stays for the
 * next one; Esc, or leaving it empty, closes it.
 */
export function NewTodoRow({
  placeholder,
  onAdd,
  onClose,
  lead,
}: {
  placeholder: string;
  onAdd: (title: string) => void;
  onClose: () => void;
  /** In front of the title instead of its plus: where it goes, picked before (`NewTodoFields`). */
  lead?: ReactNode;
}) {
  const [title, setTitle] = useState('');
  // Over its group's list, not in it: a field among the items would lose its keys to the list.
  return (
    <div>
      <InputGroup>
        <InputGroupAddon>{lead ?? <PlusIcon />}</InputGroupAddon>
        <InputGroupInput
          autoFocus
          value={title}
          maxLength={300}
          placeholder={placeholder}
          aria-label="Neue Aufgabe"
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              onClose();
            }
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            const text = title.trim();
            if (!text) return;
            setTitle('');
            onAdd(text);
          }}
          onBlur={(event) => {
            // To one of its pickers in front: still writing it.
            if (
              event.currentTarget.closest('[data-slot=input-group]')?.contains(event.relatedTarget)
            )
              return;
            if (!title.trim()) onClose();
          }}
        />
      </InputGroup>
    </div>
  );
}

const dueFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const today = () => new Date().toLocaleDateString('sv-SE');
const dueLabel = (dueOn: string) => dueFormat.format(new Date(`${dueOn}T12:00:00`));

/**
 * What a row and a card share – an item of its group's list (GridList), picked as a file is: its
 * id for the box, its menu at a right click – on one of several picked their shared one.
 */
export function useTodoItem(todo: Todo, selection: CloudItems | undefined) {
  // A right click opens its menu at the pointer, as on an agent – where it has one.
  const { menuProps, ...contextMenu } = useContextMenuAt();
  const selected = selection?.selected.has(todo.id) ?? false;
  const alone = selected && selection?.selected.size === 1;
  const props = {
    id: todo.id,
    textValue: todo.title,
    [SELECT_ID]: todo.id,
    ...(todo.canEdit && menuProps),
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      if (selection && selected && selection.selected.size > 1) {
        event.preventDefault();
        return selection.onSelectionMenu({ x: event.clientX, y: event.clientY });
      }
      if (todo.canEdit) menuProps.onContextMenu(event);
    },
  };
  return { props, contextMenu, selected, alone };
}

/** A change, at once (`useUpdateTodo`); refused, a toast says why and the list is back. */
export function useChange(todo: Todo | null) {
  const ui = useCloud();
  const update = useUpdateTodo(ui.workspace.id);
  return (change: TodoChange, files?: Attachment[]) =>
    todo &&
    update.mutate(
      { id: todo.id, change, files },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
}

/**
 * How pickers look in a to-do's panel: `chip` – a hairline round them (its state under the title);
 * `row` – a line across, its mark in front (its details); `card` – the agent docked at its foot,
 * its panel opening upwards. Elsewhere (`plain`) they sit small in a row of the list.
 */
type PickerLookKind = 'plain' | 'chip' | 'row' | 'card';
export const PickerLook = createContext<PickerLookKind>('plain');

/** A property's button, in the look of where it stands (`PickerLook`). */
function PickerButton({
  label,
  disabled,
  icon = false,
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, 'className'> & {
  label: string;
  disabled: boolean;
  icon?: boolean;
  className?: string;
}) {
  const look = useContext(PickerLook);
  return (
    <Button
      {...props}
      variant={look === 'chip' ? 'outline' : 'ghost'}
      size={look === 'row' ? 'lg' : icon ? 'icon-sm' : 'sm'}
      isDisabled={disabled}
      aria-label={label}
      title={label}
      className={cn(look === 'row' && 'w-full min-w-0 shrink justify-start', className)}
    />
  );
}

/**
 * A property's choice in a small panel beside it (the kit's popover), closed on pick – Linear's
 * pickers. The choices are a `PickList`; a day to pick (`calendar`) the kit's calendar.
 */
export function Picker({
  label,
  trigger,
  disabled,
  wide = false,
  calendar = false,
  fluid = false,
  icon = false,
  className,
  children,
}: {
  label: string;
  /** Its trigger a mark alone (a row's status): shadcn's icon button, square in its column. */
  icon?: boolean;
  trigger: ReactNode;
  disabled: boolean;
  wide?: boolean;
  /** Narrows with its line, its words cut short („…“) – a long agent's name. */
  fluid?: boolean;
  /** A month to pick a day from: a dialog, wide enough for a week. */
  calendar?: boolean;
  className?: string;
  children: (close: () => void) => ReactNode;
}) {
  const { open, close, wrapperRef, triggerProps, popoverProps } = usePopover({
    hasPopup: calendar ? 'dialog' : 'listbox',
  });
  const look = useContext(PickerLook);
  const across = look === 'row' || look === 'card';
  return (
    <div
      ref={wrapperRef}
      className={cn('relative flex', across ? 'w-full' : fluid ? 'min-w-0' : 'shrink-0')}
    >
      {look === 'card' ? (
        // The agent docked at the panel's foot: its face and two lines – shadcn's item as a button.
        <Item
          {...triggerProps}
          isDisabled={disabled}
          aria-label={label}
          title={label}
          className={className}
        >
          {trigger}
        </Item>
      ) : (
        <PickerButton
          {...triggerProps}
          label={label}
          disabled={disabled}
          icon={icon}
          // Narrows with its line, its words cut short; what the value says: none yet, past its day.
          className={cn(fluid && 'min-w-0 shrink', className)}
        >
          {trigger}
        </PickerButton>
      )}
      {open && (
        <Popover
          {...popoverProps}
          placement={look === 'card' ? 'top start' : 'bottom start'}
          offset={8}
          // A dialog (React Aria's popover), named as its button.
          aria-label={label}
          className={cn('overflow-y-auto', calendar ? 'w-72' : wide ? 'w-64' : 'w-52')}
        >
          {children(close)}
        </Popover>
      )}
    </div>
  );
}

/**
 * A picker's choices: the kit's ListBox (React Aria) – ↑ ↓ move, ↵ picks, typed letters jump,
 * the current one ticked and focused as it opens. A press closes the picker, on the current one
 * too (it stays) – `onPick` hears which and whether it was picked. `actions` are no choice but
 * something done („Neuer Agent“): never ticked, pressed they run.
 * With `filter`, a field over them (React Aria's Autocomplete): typed into, ↑ ↓ still move, ↵
 * takes the one moved to – none yet, `filter.onEnter` (the first).
 */
export function PickList({
  label,
  picked,
  multiple = false,
  actions,
  onPick,
  filter,
  empty,
  className,
  children,
}: {
  label: string;
  picked: readonly string[];
  /** Several may be picked („Wartet auf“): a press adds one or takes it away. */
  multiple?: boolean;
  /** By the id of their `PickItem`. */
  actions?: Readonly<Record<string, () => void>>;
  onPick: (id: string, wasPicked: boolean) => void;
  filter?: {
    value: string;
    onChange: (value: string) => void;
    label: string;
    placeholder: string;
    onEnter: () => void;
    onEscape: () => void;
  };
  /** Said where nothing is to pick (no hits). */
  empty?: string;
  className?: string;
  children: ReactNode;
}) {
  const list = (
    <ListBox
      aria-label={label}
      selectionMode={multiple ? 'multiple' : 'single'}
      selectedKeys={picked}
      // Esc closes the picker; it never empties the choice.
      escapeKeyBehavior="none"
      autoFocus={!filter}
      onSelectionChange={(keys) => {
        if (keys === 'all') return;
        const was = new Set(picked);
        const added = [...keys].map(String).find((key) => !was.has(key));
        const gone = picked.find((key) => !keys.has(key));
        const action = added === undefined ? undefined : actions?.[added];
        if (action) return action();
        const id = added ?? gone;
        if (id !== undefined) onPick(id, added === undefined);
      }}
      renderEmptyState={
        empty
          ? () => <p className="px-2 py-1.5 text-sm text-muted-foreground">{empty}</p>
          : undefined
      }
      className={cn('max-h-80', className)}
    >
      {children}
    </ListBox>
  );
  if (!filter) return list;
  return (
    <Autocomplete inputValue={filter.value} onInputChange={filter.onChange}>
      <TextField value={filter.value} aria-label={filter.label} onChange={filter.onChange}>
        <InputGroup>
          <InputGroupAddon>
            <MagnifyingGlassIcon />
          </InputGroupAddon>
          <InputGroupInput
            autoFocus
            placeholder={filter.placeholder}
            onKeyDownCapture={(event) => {
              if (event.key === 'Escape') filter.onEscape();
            }}
            onKeyDown={(event) => {
              // Moved to one (↑ ↓): the Autocomplete took it already.
              if (event.key !== 'Enter' || event.defaultPrevented) return;
              event.preventDefault();
              filter.onEnter();
            }}
          />
        </InputGroup>
      </TextField>
      {list}
    </Autocomplete>
  );
}

/** One choice of a `PickList`: its mark, its name cut short („…“), what stands after it. */
export function PickItem({
  id,
  label,
  icon,
  trailing,
  title,
  children,
}: {
  id: string;
  /** What it is called – typed letters find it by this; shown unless `children` are. */
  label: string;
  icon?: ReactNode;
  trailing?: ReactNode;
  title?: string;
  children?: ReactNode;
}) {
  return (
    <ListBoxItem id={id} textValue={label}>
      {icon !== undefined && icon !== null && (
        <span className="flex size-5 shrink-0 items-center justify-center">{icon}</span>
      )}
      <span title={title} className="min-w-0 flex-1 truncate">
        {children ?? label}
      </span>
      {trailing}
    </ListBoxItem>
  );
}

/** The choice of none in a `PickList` („Kein Meilenstein“, „Standard“) – no id of a thing. */
const NONE = ':keiner';

/** A choice of one: the panel closes, the property changes only to another. */
const pickOne =
  (close: () => void, current: string, change: (id: string) => void) => (id: string) => {
    close();
    if (id !== current) change(id);
  };

export function StatusPicker({
  todo,
  onChange,
  labelled = false,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
  labelled?: boolean;
}) {
  return (
    <Picker
      label={`Status: ${TODO_STATUS_LABELS[todo.status]}`}
      disabled={!todo.canEdit}
      icon={!labelled}
      trigger={
        <>
          <StatusMark status={todo.status} triage={todo.triage} />
          {labelled && <span>{TODO_STATUS_LABELS[todo.status]}</span>}
        </>
      }
    >
      {(close) => (
        <PickList
          label="Status"
          picked={[todo.status]}
          onPick={pickOne(close, todo.status, (status) =>
            onChange({ status: status as TodoStatus }),
          )}
        >
          {TODO_STATUSES.map((status) => (
            <PickItem
              key={status}
              id={status}
              label={TODO_STATUS_LABELS[status]}
              icon={<StatusMark status={status} />}
            />
          ))}
        </PickList>
      )}
    </Picker>
  );
}

function PriorityPicker({
  todo,
  onChange,
  labelled = false,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
  labelled?: boolean;
}) {
  // None first, then urgent down to low.
  return (
    <Picker
      label={`Priorität: ${TODO_PRIORITY_LABELS[todo.priority]}`}
      disabled={!todo.canEdit}
      trigger={
        <>
          <PriorityMark priority={todo.priority} />
          {labelled && <span>{TODO_PRIORITY_LABELS[todo.priority]}</span>}
        </>
      }
    >
      {(close) => (
        <PickList
          label="Priorität"
          picked={[String(todo.priority)]}
          onPick={pickOne(close, String(todo.priority), (priority) =>
            onChange({ priority: Number(priority) as TodoPriority }),
          )}
        >
          {TODO_PRIORITIES.map((priority) => (
            <PickItem
              key={priority}
              id={String(priority)}
              label={TODO_PRIORITY_LABELS[priority]}
              icon={<PriorityMark priority={priority} />}
            />
          ))}
        </PickList>
      )}
    </Picker>
  );
}

/** Who may do it: oneself on one's own; on an area's, whoever sees the area. */
export function peopleFor(
  todo: Todo,
  people: readonly CloudPerson[],
  area: CloudArea | undefined,
  areas: readonly CloudArea[],
  me: string,
) {
  if (!todo.areaId) return people.filter((person) => person.id === me);
  const sees = area && areaPeople(areas, area);
  return sees ? people.filter(sees) : people;
}

/**
 * Which agent may be sent: on one's own, one's own private agent (others would read along in a
 * shared one's chat); on an area's, also one shared in that very area.
 */
const agentsFor = (todo: Todo, agents: readonly CloudAgentSummary[]) =>
  agents.filter((agent) =>
    agent.shared ? todo.areaId !== null && agent.areaId === todo.areaId : agent.mine,
  );

/**
 * Sends the agent given it on it (`useSendTodoAgent`) – given and sent are two steps, so who
 * does what can be planned first; refused (no AI, busy), a toast says why.
 */
function useSendAgent(todo: Todo) {
  const ui = useCloud();
  const send = useSendTodoAgent(ui.workspace.id);
  return () =>
    send.mutate(todo.id, {
      onSuccess: () =>
        ui.notify(`${todo.assigneeAgent?.title ?? 'Agent'} arbeitet an #${todo.number}`),
      onError: (error) => ui.notify(error.message, 'danger'),
    });
}

/**
 * The agent given it, as the agents' list knows it: whether it works now, and whether one may
 * send it (`agentsFor`) and it is free to start.
 */
function useTodoAgent(todo: Todo) {
  const ui = useCloud();
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  const agent = todo.assigneeAgent
    ? agentsFor(todo, agents).find((each) => each.id === todo.assigneeAgent?.id)
    : undefined;
  // At this to-do, not at another of its orders.
  const working =
    agents
      .find((each) => each.id === todo.assigneeAgent?.id)
      ?.orders.some(
        (order) =>
          order.from?.kind === 'todo' && order.from.todoId === todo.id && order.state === 'working',
      ) ?? false;
  return { working, sendable: todo.canEdit && !!agent && !working };
}

/** „Niemand“ among the people; the agent picker's actions – no agent's id. */
const NOBODY = ':niemand';
const NEW_AGENT = ':neuer-agent';
const NO_AGENT = ':kein-agent';
const SEND_AGENT = ':losschicken';

/**
 * The one doing it – a person, an agent given it, or both; the agent's face pulses while it
 * works. Picking an agent only gives it the to-do; „Losschicken“ starts it. `part`: only the
 * person or only the agent – a mark of its own in a row or tile, named in the to-do's panel
 * (a line for each).
 */
export function WhoPicker({
  todo,
  onChange,
  part,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
  part: 'person' | 'agent';
}) {
  const showPerson = part !== 'agent';
  const showAgent = part !== 'person';
  const ui = useCloud();
  const people = useCloudPeople(ui.workspace.id).data ?? [];
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  const area = ui.home?.areas.find((each) => each.id === todo.areaId);
  const { working, sendable: canSend } = useTodoAgent(todo);
  const send = useSendAgent(todo);
  const newAgent = useNewTodoAgent(ui.workspace.id);
  const makes = canCreateDecks(ui.workspace.role);
  const look = useContext(PickerLook);
  const label = [
    showPerson && todo.assignee ? todo.assignee.name : null,
    showAgent && todo.assigneeAgent
      ? `${todo.assigneeAgent.title}${working ? ' arbeitet daran' : ''}`
      : null,
  ]
    .filter(Boolean)
    .join(' | ');
  const candidates = peopleFor(todo, people, area, ui.home?.areas ?? [], ui.userId);
  const sendable = agentsFor(todo, agents);
  const agentLine = showAgent && (makes || sendable.length > 0);
  if (part === 'agent' && !agentLine && !todo.assigneeAgent) return null;
  const nobody = part === 'agent' ? 'Kein Agent' : 'Zuständig';
  // In a row or tile only its mark; in the panel its name beside it.
  const named = look !== 'plain';
  // Docked as a card: the agent's face larger, how it stands under its name.
  const card = look === 'card' && part === 'agent';
  const state = working
    ? 'Arbeitet daran'
    : todo.assigneeAgent
      ? canSend
        ? 'Wartet aufs Losschicken'
        : 'Zugeteilt'
      : 'Einen Agenten zuteilen';
  return (
    <Picker
      wide
      fluid={named}
      label={`${part === 'agent' ? 'Agent' : 'Zuständig'}: ${label || (part === 'agent' ? 'kein Agent' : 'niemand')}`}
      disabled={!todo.canEdit}
      className={!label && !card ? 'text-muted-foreground' : undefined}
      trigger={
        card ? (
          <>
            <ItemMedia>
              {todo.assigneeAgent ? (
                <AgentAvatar id={todo.assigneeAgent.id} size="default" />
              ) : (
                <span className="flex size-8 items-center justify-center rounded-full border border-dashed border-muted-foreground text-muted-foreground">
                  <SparkleIcon className="size-4 shrink-0" />
                </span>
              )}
            </ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle className={cn(!todo.assigneeAgent && 'text-muted-foreground')}>
                {todo.assigneeAgent?.title ?? nobody}
              </ItemTitle>
              <ItemDescription>{state}</ItemDescription>
            </ItemContent>
            {todo.canEdit && (
              <ItemActions>
                <CaretDownIcon className="size-4 shrink-0 text-muted-foreground" />
              </ItemActions>
            )}
          </>
        ) : (
          <>
            <span className="flex shrink-0 items-center -space-x-1">
              {showAgent && todo.assigneeAgent && <AgentAvatar id={todo.assigneeAgent.id} />}
              {showPerson && todo.assignee && (
                <UserAvatar author={todo.assignee} size="sm" nativeTitle={false} />
              )}
              {!label && (
                <span className="flex size-5 items-center justify-center rounded-full border border-dashed border-muted-foreground text-muted-foreground">
                  {part === 'agent' ? (
                    <RobotIcon className="size-3 shrink-0" />
                  ) : (
                    <UserIcon className="size-3 shrink-0" />
                  )}
                </span>
              )}
            </span>
            {named && <span className="truncate">{label || nobody}</span>}
          </>
        )
      }
    >
      {(close) =>
        part === 'person' ? (
          <PickList
            label="Zuständig"
            picked={[todo.assignee?.id ?? NOBODY]}
            onPick={pickOne(close, todo.assignee?.id ?? NOBODY, (id) =>
              onChange({ assigneeId: id === NOBODY ? null : id }),
            )}
          >
            <PickItem id={NOBODY} label="Niemand" icon={<UserMinusIcon />} />
            {candidates.map((person) => (
              <PickItem
                key={person.id}
                id={person.id}
                label={person.id === ui.userId ? `${person.name} (du)` : person.name}
                icon={<UserAvatar author={person} size="sm" nativeTitle={false} />}
              />
            ))}
          </PickList>
        ) : (
          <PickList
            label="Agent"
            picked={todo.assigneeAgent ? [todo.assigneeAgent.id] : []}
            actions={{
              [NEW_AGENT]: () => {
                close();
                newAgent.mutate(todo.id, {
                  onError: (error) => ui.notify(error.message, 'danger'),
                });
              },
              [NO_AGENT]: () => {
                close();
                onChange({ assigneeAgentId: null });
              },
              [SEND_AGENT]: () => {
                close();
                send();
              },
            }}
            onPick={pickOne(close, todo.assigneeAgent?.id ?? '', (id) =>
              onChange({ assigneeAgentId: id }),
            )}
          >
            {agentLine && makes && (
              <PickItem id={NEW_AGENT} label="Neuer Agent" trailing={<RobotIcon />} />
            )}
            {todo.assigneeAgent && <PickItem id={NO_AGENT} label="Kein Agent" icon={<XIcon />} />}
            {agentLine &&
              sendable.map((agent) => (
                <PickItem
                  key={agent.id}
                  id={agent.id}
                  label={agent.title}
                  icon={<AgentAvatar id={agent.id} />}
                />
              ))}
            {agentLine && canSend && (
              <>
                <ListBoxSeparator />
                <PickItem id={SEND_AGENT} label="Losschicken" icon={<PaperPlaneTiltIcon />} />
              </>
            )}
          </PickList>
        )
      }
    </Picker>
  );
}

/** A date picked with the system's own calendar; „Kein Datum“ takes it back. */
function DuePicker({ todo, onChange }: { todo: Todo; onChange: (change: TodoChange) => void }) {
  const overdue = todo.dueOn !== null && isOpenTodo(todo.status) && todo.dueOn < today();
  return (
    <Picker
      calendar
      label={todo.dueOn ? `Fällig am ${dueLabel(todo.dueOn)}` : 'Fällig am'}
      disabled={!todo.canEdit}
      className={
        overdue ? 'text-destructive' : todo.dueOn ? 'text-foreground' : 'text-muted-foreground'
      }
      trigger={
        <>
          <span className="flex size-5 shrink-0 items-center justify-center">
            <ClockIcon className="size-4 shrink-0" />
          </span>
          {todo.dueOn ? dueLabel(todo.dueOn) : 'Fällig am'}
        </>
      }
    >
      {(close) => (
        <DueCalendar
          value={todo.dueOn}
          onPick={(dueOn) => {
            close();
            if (dueOn !== todo.dueOn) onChange({ dueOn });
          }}
        />
      )}
    </Picker>
  );
}

/** When work on it begins – its bar's start on the timeline. */
function StartPicker({ todo, onChange }: { todo: Todo; onChange: (change: TodoChange) => void }) {
  return (
    <Picker
      calendar
      label={todo.startOn ? `Beginn am ${dueLabel(todo.startOn)}` : 'Beginn'}
      disabled={!todo.canEdit}
      className={todo.startOn ? 'text-foreground' : 'text-muted-foreground'}
      trigger={
        <>
          <span className="flex size-5 shrink-0 items-center justify-center">
            <CalendarBlankIcon className="size-4 shrink-0" />
          </span>
          {todo.startOn ? `Ab ${dueLabel(todo.startOn)}` : 'Beginn'}
        </>
      }
    >
      {(close) => (
        <DueCalendar
          value={todo.startOn}
          onPick={(startOn) => {
            close();
            if (startOn !== todo.startOn) onChange({ startOn });
          }}
        />
      )}
    </Picker>
  );
}

/**
 * The milestone it leads to: one of its place's, or a new one typed where it stands at the foot
 * of the choice – made and given at once.
 */
function MilestonePicker({
  todo,
  onChange,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
}) {
  const ui = useCloud();
  const here = (useMilestones(ui.workspace.id).data ?? []).filter(
    (milestone) =>
      milestone.areaId === todo.areaId && milestone.projectId === (todo.project?.id ?? null),
  );
  const create = useCreateMilestone(ui.workspace.id);
  const [name, setName] = useState('');
  return (
    <Picker
      wide
      label={todo.milestone ? `Meilenstein: ${todo.milestone.name}` : 'Meilenstein'}
      disabled={!todo.canEdit}
      className={todo.milestone ? 'text-foreground' : 'text-muted-foreground'}
      trigger={
        <>
          <span className="flex size-5 shrink-0 items-center justify-center">
            <FlagIcon className="size-4 shrink-0" />
          </span>
          <span className="truncate">{todo.milestone?.name ?? 'Meilenstein'}</span>
          {todo.milestone?.dueOn && (
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {dueLabel(todo.milestone.dueOn)}
            </span>
          )}
        </>
      }
    >
      {(close) => (
        <>
          {(todo.milestone || here.length > 0) && (
            <>
              <PickList
                label="Meilenstein"
                picked={[todo.milestone?.id ?? NONE]}
                onPick={pickOne(close, todo.milestone?.id ?? NONE, (id) =>
                  onChange({ milestoneId: id === NONE ? null : id }),
                )}
              >
                {todo.milestone && <PickItem id={NONE} label="Kein Meilenstein" />}
                {here.map((milestone) => (
                  <PickItem
                    key={milestone.id}
                    id={milestone.id}
                    label={milestone.name}
                    icon={<FlagIcon />}
                    trailing={
                      milestone.dueOn && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {dueLabel(milestone.dueOn)}
                        </span>
                      )
                    }
                  />
                ))}
              </PickList>
              <Separator />
            </>
          )}
          <InputGroup>
            <InputGroupAddon>
              <PlusIcon />
            </InputGroupAddon>
            <InputGroupInput
              autoFocus={!todo.milestone && here.length === 0}
              value={name}
              maxLength={MAX_MILESTONE_NAME}
              placeholder="Neuer Meilenstein …"
              aria-label="Neuer Meilenstein"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                // Typed letters stay in the field; Esc closes the picker as anywhere in it.
                if (event.key !== 'Escape') event.stopPropagation();
                if (event.key !== 'Enter' || !name.trim()) return;
                const text = name.trim();
                setName('');
                close();
                create
                  .mutateAsync({
                    name: text,
                    areaId: todo.areaId,
                    projectId: todo.project?.id ?? null,
                  })
                  .then(
                    (made) => onChange({ milestoneId: made.id }),
                    (error: Error) => ui.notify(error.message, 'danger'),
                  );
              }}
            />
          </InputGroup>
        </>
      )}
    </Picker>
  );
}

/**
 * „Wartet auf“: the to-dos of its place it is to start after – picked one by one (a pick adds or
 * takes one away and closes, as every picker); those waiting on it already are not offered (a
 * loop never ends). Under it, which wait on it. The timeline marks red one that starts too early.
 */
function BlockedByPicker({
  todo,
  onChange,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
}) {
  const ui = useCloud();
  const all = useTodos(ui.workspace.id).data ?? [];
  const [query, setQuery] = useState('');
  const here = all.filter(
    (each) =>
      each.areaId === todo.areaId && (each.project?.id ?? null) === (todo.project?.id ?? null),
  );
  const byId = new Map(here.map((each) => [each.id, each]));
  const blockers = todo.blockedBy
    .flatMap((id) => byId.get(id) ?? [])
    .sort((a, b) => a.number - b.number);
  const waiting = heldUpBy(here, todo.id);
  const waitingOn = here.filter((each) => each.blockedBy.includes(todo.id));
  const words = searchFold(query.trim()).split(/\s+/).filter(Boolean);
  const offered = here
    .filter(
      (each) =>
        each.id !== todo.id &&
        !waiting.has(each.id) &&
        (todo.blockedBy.includes(each.id) || isOpenTodo(each.status)),
    )
    .filter((each) => {
      const hay = searchFold(`#${each.number} ${each.title}`);
      return words.every((word) => hay.includes(word));
    })
    .sort(
      (a, b) =>
        Number(todo.blockedBy.includes(b.id)) - Number(todo.blockedBy.includes(a.id)) ||
        a.number - b.number,
    );
  const names = blockers.map((each) => `#${each.number}`).join(', ');
  /** One more to wait on, or one less – the picker closes, as every picker. */
  const pick = (each: Todo, close: () => void) => {
    close();
    setQuery('');
    const picked = todo.blockedBy.includes(each.id);
    onChange({
      blockedBy: picked
        ? todo.blockedBy.filter((id) => id !== each.id)
        : [...todo.blockedBy, each.id],
    });
  };
  return (
    <>
      <Picker
        wide
        label={blockers.length ? `Wartet auf ${names}` : 'Wartet auf'}
        disabled={!todo.canEdit}
        className={blockers.length ? 'text-foreground' : 'text-muted-foreground'}
        trigger={
          <>
            <span className="flex size-5 shrink-0 items-center justify-center">
              <LinkSimpleIcon className="size-4 shrink-0" />
            </span>
            <span className="truncate">
              {blockers.length === 1
                ? `Wartet auf #${blockers[0]!.number} ${blockers[0]!.title}`
                : blockers.length
                  ? `Wartet auf ${names}`
                  : 'Wartet auf'}
            </span>
          </>
        }
      >
        {(close) => (
          <PickList
            label="Aufgaben"
            multiple
            picked={todo.blockedBy}
            onPick={(id) => {
              const each = here.find((one) => one.id === id);
              if (each) pick(each, close);
            }}
            empty={words.length ? 'Keine Treffer' : 'Keine andere offene Aufgabe hier'}
            filter={
              here.length > 9
                ? {
                    value: query,
                    onChange: setQuery,
                    label: 'Aufgabe suchen',
                    placeholder: 'Aufgabe suchen …',
                    onEnter: () => {
                      if (offered[0]) pick(offered[0], close);
                    },
                    onEscape: () => {
                      close();
                      setQuery('');
                    },
                  }
                : undefined
            }
          >
            {offered.map((each) => (
              <PickItem
                key={each.id}
                id={each.id}
                label={each.title}
                trailing={
                  <span className="text-xs text-muted-foreground tabular-nums">#{each.number}</span>
                }
              />
            ))}
          </PickList>
        )}
      </Picker>
      {waitingOn.length > 0 && (
        <p className="flex h-9 min-w-0 items-center gap-1.5 px-2.5 text-sm text-muted-foreground">
          <span className="flex size-5 shrink-0 items-center justify-center">
            <ArrowRightIcon className="size-4 shrink-0" />
          </span>
          <span className="truncate">
            {waitingOn.map((each) => `#${each.number}`).join(', ')}{' '}
            {waitingOn.length === 1 ? 'wartet' : 'warten'} darauf
          </span>
        </p>
      )}
    </>
  );
}

/**
 * The focus in a field as it appears, its text picked. In an effect, not `autoFocus`: picked in a
 * menu, the page is still inert as the field comes, and the focus would be lost.
 */
function useFocusedField() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return ref;
}

/** „Neues Projekt“ typed where it stands: made on Enter and opened, Esc or leaving drops it. */
export function NewProjectField({
  areaId,
  onMade,
  onDone,
  className,
}: {
  areaId: string | null;
  onMade: (projectId: string) => void;
  onDone: () => void;
  className?: string;
}) {
  const ui = useCloud();
  const create = useCreateProject(ui.workspace.id);
  const [name, setName] = useState('');
  const ref = useFocusedField();
  const stop = () => {
    onDone();
    setName('');
  };
  return (
    <Input
      ref={ref}
      value={name}
      maxLength={MAX_PROJECT_NAME}
      placeholder="Neues Projekt …"
      aria-label="Neues Projekt"
      onChange={(event) => setName(event.target.value)}
      onBlur={stop}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          stop();
        }
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        const text = name.trim();
        stop();
        if (!text) return;
        create.mutateAsync({ name: text, areaId }).then(
          (made) => onMade(made.id),
          (error: Error) => ui.notify(error.message, 'danger'),
        );
      }}
      className={className}
    />
  );
}

/** A project's name typed where it stands: kept on Enter or leaving, Esc drops it. */
export function ProjectNameField({
  project,
  onDone,
  className,
}: {
  project: TodoProject;
  onDone: () => void;
  className?: string;
}) {
  const ui = useCloud();
  const rename = useUpdateProject(ui.workspace.id);
  const [name, setName] = useState(project.name);
  const ref = useFocusedField();
  // Done once: the blur as the field goes keeps nothing more.
  const done = useRef(false);
  const stop = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone();
    const text = name.trim();
    if (!keep || !text || text === project.name) return;
    rename.mutate(
      { id: project.id, change: { name: text } },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  };
  return (
    <Input
      ref={ref}
      value={name}
      maxLength={MAX_PROJECT_NAME}
      aria-label="Name des Projekts"
      onChange={(event) => setName(event.target.value)}
      onBlur={() => stop(true)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          stop(false);
        }
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        stop(true);
      }}
      className={className}
    />
  );
}

/**
 * Its project in its place: „Standard“ or one of the area's – or a new one typed where it stands
 * at the foot of the choice, made and given at once (as a milestone).
 */
export function ProjectPicker({
  todo,
  onChange,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
}) {
  const ui = useCloud();
  const projects = (useProjects(ui.workspace.id, todo.areaId).data ?? []).filter(
    (each) => each.areaId === todo.areaId,
  );
  const create = useCreateProject(ui.workspace.id);
  const [name, setName] = useState('');
  const label = todo.project?.name ?? NO_PROJECT;
  return (
    <Picker
      wide
      label={`Projekt: ${label}`}
      disabled={!todo.canEdit}
      trigger={
        <>
          <span className="flex size-5 shrink-0 items-center justify-center">
            <LayoutIcon className="size-4 shrink-0" />
          </span>
          <span className="truncate">{label}</span>
        </>
      }
    >
      {(close) => (
        <>
          <PickList
            label="Projekt"
            picked={[todo.project?.id ?? NONE]}
            onPick={pickOne(close, todo.project?.id ?? NONE, (id) =>
              onChange({ projectId: id === NONE ? null : id }),
            )}
          >
            <PickItem id={NONE} label={NO_PROJECT} icon={<LayoutIcon />} />
            {projects.map((each) => (
              <PickItem key={each.id} id={each.id} label={each.name} icon={<LayoutIcon />} />
            ))}
          </PickList>
          <Separator />
          <InputGroup>
            <InputGroupAddon>
              <PlusIcon />
            </InputGroupAddon>
            <InputGroupInput
              value={name}
              maxLength={MAX_PROJECT_NAME}
              placeholder="Neues Projekt …"
              aria-label="Neues Projekt"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                // Typed letters stay in the field; Esc closes the picker as anywhere in it.
                if (event.key !== 'Escape') event.stopPropagation();
                if (event.key !== 'Enter' || !name.trim()) return;
                const text = name.trim();
                setName('');
                close();
                create.mutateAsync({ name: text, areaId: todo.areaId }).then(
                  (made) => onChange({ projectId: made.id }),
                  (error: Error) => ui.notify(error.message, 'danger'),
                );
              }}
            />
          </InputGroup>
        </>
      )}
    </Picker>
  );
}

/** One's own to-dos stand under one's own picture, as „Mein Bereich“ are one's own. */
const MINE = 'Meine Aufgaben';
export function MeAvatar() {
  const me = useMe().data?.viewer.author;
  return me ? (
    <UserAvatar author={me} size="sm" nativeTitle={false} />
  ) : (
    <UserIcon className="size-3.5 shrink-0" />
  );
}

/**
 * Who wrote it – in the app, by MCP (the one whose access it came through) or by their agent: a
 * line of its fields like the others, not to be changed.
 */
function AuthorRow({ todo }: { todo: Todo }) {
  const ui = useCloud();
  const author = todo.createdBy;
  const name = author ? (author.id === ui.userId ? 'Du' : author.name) : 'Unbekannt';
  return (
    <div
      title={`Autor: ${name}`}
      className="flex h-9 w-full min-w-0 items-center gap-1.5 px-2.5 text-sm text-muted-foreground"
    >
      <span className="flex size-5 shrink-0 items-center justify-center">
        {author ? (
          <UserAvatar author={author} size="sm" nativeTitle={false} />
        ) : (
          <UserIcon className="size-4 shrink-0" />
        )}
      </span>
      <span className="shrink-0">Autor</span>
      <span className={cn('truncate', author && 'text-foreground')}>{name}</span>
    </div>
  );
}

/** Where it stands: one's own, or an area one may write in. */
export function PlacePicker({
  todo,
  onChange,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
}) {
  const ui = useCloud();
  const areaChoices = useAreaChoices();
  const here = ui.home?.areas.find((area) => area.id === todo.areaId);
  const ownId = ui.home?.ownArea?.id;
  // Only the one who wrote one's own can move it; an area's, whoever may change it.
  return (
    <DropdownMenuTrigger>
      <PickerButton label={`Ort: ${here ? here.name : MINE}`} disabled={!todo.canEdit}>
        <span className="flex size-5 shrink-0 items-center justify-center">
          {here ? <AreaMark area={here} /> : <MeAvatar />}
        </span>
        <span className="truncate">{here ? here.name : MINE}</span>
      </PickerButton>
      <DropdownMenu className="w-max">
        <ChoiceGroup
          label="Ort"
          options={[
            { key: NONE, label: MINE, mark: <MeAvatar /> },
            // One's own area is „Meine Aufgaben“ here.
            ...areaChoices((area) => !area.personal && cloudAccessAtLeast(area.access, 'edit'))
              .filter((each) => each.key !== ownId)
              .map((each) => (each.within === ownId ? { ...each, within: NONE } : each)),
          ]}
          current={todo.areaId ?? NONE}
          onPick={(key) => {
            if (key !== (todo.areaId ?? NONE)) onChange({ areaId: key === NONE ? null : key });
          }}
        />
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}

/**
 * In the panel's head beside ⋯: on to the to-dos' page and to the chat with whoever works on it
 * – the agent given it, the person (not oneself). The panel stays open where one lands
 * (`?aufgabe=` goes along); a way to where one already is is not offered.
 */
/** A face as an icon button: 32px square, the picture its icon. */
function TodoJumps({ todo }: { todo: Todo }) {
  const ui = useCloud();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const chatUi = useChatOrNull();
  const openDirect = useOpenChatDirect(ui.workspace.id);
  const go = (path: string) =>
    void navigate({
      pathname: path,
      search: `?${CLOUD_TODO_PARAM}=${encodeURIComponent(todo.id)}`,
    });
  const todosPaths = [
    routes.cloudTodos(ui.workspace.id),
    todo.areaId ? routes.cloudAreaTodos(ui.workspace.id, todo.areaId) : null,
  ];
  const agent = todo.assigneeAgent;
  const agentPath = agent ? routes.cloudAgent(ui.workspace.id, agent.id) : null;
  const person = chatUi && todo.assignee && todo.assignee.id !== ui.userId ? todo.assignee : null;
  const direct = person && chatUi?.home?.direct.find((each) => each.person?.id === person.id);
  const directPath = direct && chatUi ? chatUi.pathOf(direct) : null;
  const chatWithPerson = () => {
    if (!person || !chatUi || openDirect.isPending) return;
    if (directPath) return go(directPath);
    openDirect.mutate(person.id, {
      onSuccess: (channel) => go(chatUi.pathOf(channel)),
      onError: (error) => ui.notify(error.message, 'danger'),
    });
  };
  return (
    <>
      {!todosPaths.includes(pathname) && (
        <Button
          aria-label="Zu den Aufgaben"
          size="icon"
          onPress={() => go(routes.cloudTodos(ui.workspace.id))}
          variant="ghost"
          title="Zu den Aufgaben"
        >
          <ListChecksIcon />
        </Button>
      )}
      {agent && agentPath && !pathname.startsWith(agentPath) && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Chat mit ${agent.title}`}
          title={`Chat mit ${agent.title}`}
          onPress={() => go(agentPath)}
        >
          <AgentAvatar id={agent.id} />
        </Button>
      )}
      {person && pathname !== directPath && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Chat mit ${person.name}`}
          title={`Chat mit ${person.name}`}
          onPress={chatWithPerson}
        >
          <UserAvatar author={person} size="sm" nativeTitle={false} />
        </Button>
      )}
    </>
  );
}

/**
 * In the side panel: its title with how it stands (status, priority) and its words; who does it,
 * when and where as lines under them; the agent docked at its foot with „Losschicken“, who made
 * it last.
 */
function TodoDetail({
  todo,
  onChange,
  onClose,
}: {
  todo: Todo;
  onChange: (change: TodoChange, files?: Attachment[]) => void;
  onClose: () => void;
}) {
  const ui = useCloud();
  const { sendable: canSend } = useTodoAgent(todo);
  const send = useSendAgent(todo);
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  // A line for the agent where one may give it one, or one is given it.
  const agentShown =
    !!todo.assigneeAgent ||
    (todo.canEdit && (canCreateDecks(ui.workspace.role) || agentsFor(todo, agents).length > 0));
  const [title, setTitle] = useState(todo.title);
  const [words, setWords] = useState(todo.description);
  // Changed elsewhere (live, an agent): the fields follow.
  const [seen, setSeen] = useState(todo);
  if (seen !== todo) {
    setSeen(todo);
    if (seen.title !== todo.title) setTitle(todo.title);
    if (seen.description !== todo.description) setWords(todo.description);
  }
  const saveTitle = () => {
    const text = title.trim();
    if (!text) setTitle(todo.title);
    else if (text !== todo.title) onChange({ title: text });
  };
  const saveWords = () => {
    if (words !== todo.description) onChange({ description: words });
  };
  // Files pasted into its words or picked with the clip: up, they are on it at once.
  const [deletingFile, setDeletingFile] = useState<Attachment | null>(null);
  const attach = useAttachments({
    workspaceId: todo.canEdit ? ui.workspace.id : null,
    onError: (message) => ui.notify(message, 'danger'),
  });
  const setFiles = (files: Attachment[]) =>
    onChange({ attachments: files.map((one) => one.id) }, files);
  const upCount = attach.busy ? 0 : attach.ready.length;
  useEffect(() => {
    if (upCount === 0) return;
    const files = [...(todo.attachments ?? []), ...attach.ready];
    attach.clear();
    setFiles(files);
    // Only once all are up; `todo` is the one shown now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upCount]);
  return (
    <>
      <header className="page-head flex shrink-0 items-center gap-2 border-b border-border px-3 py-2.5">
        <SidePanelClose label="Aufgabe schließen (Esc)" onPress={onClose} />
        <span className="ml-auto text-sm text-muted-foreground tabular-nums">#{todo.number}</span>
        <TodoJumps todo={todo} />
        <TodoActions todo={todo} button />
      </header>
      {/* Scrolls as a whole: nothing in it shrinks (a field would, to nothing, once it is long). */}
      <div
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 *:shrink-0"
        onKeyDown={(event) => {
          // Esc in a field keeps what was typed (its blur saves) and closes the panel.
          if (event.key === 'Escape' && isTextTarget(event.target)) {
            event.stopPropagation();
            (event.target as HTMLElement).blur();
            onClose();
          }
        }}
      >
        {/* A long title wraps, as Linear's; it stays one line of words – Enter puts it in. */}
        <Textarea
          rows={1}
          value={title}
          readOnly={!todo.canEdit}
          onChange={(event) => setTitle(event.target.value.replace(/\s*\n\s*/g, ' '))}
          onBlur={saveTitle}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.blur();
          }}
          maxLength={300}
          aria-label="Titel"
        />
        {/* New from outside: taken in or declined first. */}
        <TodoTriage todo={todo} />
        {/* How it stands, right with its title. */}
        <PickerLook value="chip">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPicker todo={todo} onChange={onChange} labelled />
            <PriorityPicker todo={todo} onChange={onChange} labelled />
          </div>
        </PickerLook>
        <WebTextarea
          value={words}
          readOnly={!todo.canEdit}
          onChange={(event) => setWords(event.target.value)}
          onBlur={saveWords}
          onPaste={attach.onPaste}
          placeholder={todo.canEdit ? 'Beschreibung hinzufügen …' : 'Keine Beschreibung'}
          aria-label="Beschreibung"
          // Markdown (agents write it so) shown formatted; a click shows it as written to type in.
          shown={(text) => (
            <AiWords ai={Boolean(todo.agent || todo.plainLinks)}>
              <RichText
                rich={markdownToRich(text)}
                className="flex flex-col gap-2 [&_li+li]:mt-1"
              />
            </AiWords>
          )}
        />
        {(todo.attachments?.length || attach.items.length > 0 || attach.enabled) && (
          <div className="flex flex-col gap-1.5">
            <SentAttachments
              attachments={todo.attachments}
              onDelete={todo.canEdit ? setDeletingFile : undefined}
            />
            <AttachmentChips files={attach} />
            {attach.enabled && (
              <div className="flex">
                <AttachButton files={attach} />
              </div>
            )}
          </div>
        )}
        {deletingFile && (
          <ConfirmDialog
            title={`„${deletingFile.name}“ löschen?`}
            description="Die Datei geht von der Aufgabe und wird gelöscht."
            confirmLabel="Löschen"
            onClose={() => setDeletingFile(null)}
            onConfirm={() => {
              const gone = deletingFile;
              setDeletingFile(null);
              setFiles((todo.attachments ?? []).filter((one) => one.id !== gone.id));
              ui.notify(`„${gone.name}“ gelöscht`);
            }}
          />
        )}
        {/* Its sub-tasks (or the one it is a sub-task of), as Linear's under the words. */}
        <TodoSubtasks todo={todo} />
        {/* Who else does it, when, where: lines across, each with its mark in front. */}
        <PickerLook value="row">
          <div className="border-t border-border pt-3">
            {/* Each line a ghost button (size lg, px-2.5): its mark level with the words above. */}
            <div className="-mx-2.5 flex flex-col">
              <WhoPicker todo={todo} onChange={onChange} part="person" />
              <StartPicker todo={todo} onChange={onChange} />
              <DuePicker todo={todo} onChange={onChange} />
              <MilestonePicker todo={todo} onChange={onChange} />
              <BlockedByPicker todo={todo} onChange={onChange} />
              <PlacePicker todo={todo} onChange={onChange} />
              <ProjectPicker todo={todo} onChange={onChange} />
              <AuthorRow todo={todo} />
            </div>
          </div>
        </PickerLook>
        {/* What changed and what was said, the field to say something under it. */}
        <TodoThread todo={todo} onClose={onClose} />
        {/* At its foot, whatever the words' length: the agent that works on it, who made it. */}
        <div className="mt-auto flex flex-col gap-3 pt-6">
          {agentShown && (
            <Card size="sm" role="region" aria-label="Agent">
              <CardContent className="flex flex-col gap-(--card-spacing)">
                <PickerLook value="card">
                  <WhoPicker todo={todo} onChange={onChange} part="agent" />
                </PickerLook>
                {canSend && (
                  <Button onPress={send} size="lg" className="w-full">
                    <PaperPlaneTiltIcon data-icon="inline-start" />
                    Losschicken
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
          <p className="flex flex-wrap items-center gap-x-3 border-t border-border pt-3 text-xs text-muted-foreground">
            <span>
              {/* Who wrote it stands in its fields („Autor“); an agent that did it for them here. */}
              {todo.agent ? `Angelegt von ${todo.agent.title}` : 'Angelegt'} am{' '}
              {new Date(todo.createdAt).toLocaleDateString('de-DE')}
            </span>
            {todo.source?.kind === 'mail' && (
              <Link
                to={`${routes.cloudMail(ui.workspace.id)}/${todo.source.threadId}`}
                className="flex items-center gap-1"
              >
                <EnvelopeSimpleIcon className="size-3 shrink-0" />
                Aus einer Mail
              </Link>
            )}
            {todo.source?.url && (
              <a
                href={todo.source.url}
                target="_blank"
                rel="noreferrer noopener"
                className="flex items-center gap-1"
              >
                <ArrowSquareOutIcon className="size-3 shrink-0" />
                {todo.source.label ?? 'Öffnen'}
              </a>
            )}
          </p>
        </div>
      </div>
    </>
  );
}
