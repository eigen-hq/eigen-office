import {
  cloudAccessAtLeast,
  inInbox,
  isOpenTodo,
  MAX_MILESTONE_NAME,
  MAX_PROJECT_NAME,
  searchFold,
  TODO_PRIORITIES,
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
import { Fold } from '@/components/motion';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { useSearchParams } from 'react-router';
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
  useTodos,
  todoNumber,
  useUpdateTodo,
} from '@/lib/api';
import { CLOUD_TODO_PARAM, SIDE_PANEL_PARAMS } from '@/lib/routes';
import { useContextMenuAt } from '../../hooks/useContextMenuAt';
import { canUseAgents } from '@/features/workspaces';
import { Autocomplete } from 'react-aria-components';
import { SELECT_ID } from '@/components/ui/grid-list';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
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
import { PriorityMark, StatusMark } from './TodoMarks';
import type { CloudItems } from '../FileBrowser';
import { heldUpBy } from './timeline';
import { isTodoDraft, useNewTodo } from './useNewTodo';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { ChoiceGroup } from '@/components/choice-group';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { useAreaChoices } from '../../hooks/useAreaChoices';
import { areaPeople, placeIdOf } from '../../lib/areas';
import { AvatarStack, UserAvatar } from '@/components/user-avatar';
import { Separator } from '@/components/ui/separator';
import {
  CaretRightIcon,
  FlagIcon,
  LayoutIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  RobotIcon,
  UserIcon,
  UserMinusIcon,
  XIcon,
} from '@phosphor-icons/react';
import { locale, t } from '@/lib/i18n';
import { TODO_STATUS_LABELS, TODO_PRIORITY_LABELS } from '@/lib/labels';

// The panel beside the page, where its layout looks for it.
export { TodoPanel } from './TodoPanel';

/** Who does it, by name: „Anna Becker, Max Kern“; nobody: empty. */
export const assigneeNames = (todo: Pick<Todo, 'assignees'>) =>
  todo.assignees.map((each) => each.name).join(', ');

/** The faces of who does it: one's own, or several over each other with a „+n“ (`AvatarStack`). */
export function AssigneeFaces({ todo }: { todo: Pick<Todo, 'assignees'> }) {
  const [first, ...others] = todo.assignees;
  if (!first) return null;
  return others.length > 0 ? (
    <AvatarStack authors={todo.assignees} max={ASSIGNEE_FACES} className="shrink-0" />
  ) : (
    <UserAvatar author={first} size="sm" className="shrink-0" />
  );
}
/** As many faces before the „+n“. */
export const ASSIGNEE_FACES = 2;

/** The to-dos a page's search finds: every word in the title, the description or whose it is. */
export function todosSaying(todos: readonly Todo[], query: string) {
  const words = searchFold(query.trim()).split(/\s+/).filter(Boolean);
  if (words.length === 0) return todos;
  return todos.filter((todo) => {
    const hay = searchFold(
      `${todo.title} ${todo.description} ${assigneeNames(todo)} ${todo.assigneeAgent?.title ?? ''}`,
    );
    return words.every((word) => hay.includes(word));
  });
}

/** The to-do open in the side panel (`?aufgabe=`); clicked again, it closes. */
export function useShownTodo() {
  const [params, setParams] = useSearchParams();
  const id = params.get(CLOUD_TODO_PARAM);
  const set = (
    next: string | null,
    replace = false,
    /** What else the address says from now on – a second way right after this one would undo it. */
    also?: (after: URLSearchParams) => void,
  ) =>
    setParams(
      (current) => {
        const after = new URLSearchParams(current);
        // One panel beside the page: a file's details or an event make way.
        for (const each of SIDE_PANEL_PARAMS) after.delete(each);
        if (next) after.set(CLOUD_TODO_PARAM, next);
        also?.(after);
        return after;
      },
      // A new one at once: typing would keep React Router's transition waiting, and a way back before
      // it came left the panel standing.
      { replace, flushSync: !!also },
    );
  return { id, toggle: (todoId: string) => set(id === todoId ? null : todoId), close: set };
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

/** The overview's tabs (`PlaceTitle`) and the open one. */
export function useTodoScope() {
  const ui = useCloud();
  return scopeTabs(ui.home?.areas ?? [], useScope(), ui.workspace.name, ui.ownFiles.name);
}

/** To-dos under one heading („Eingang“, a status): a click on it folds them, its „+“ begins one in it. */
export function Group({
  lead,
  title,
  count,
  add,
  list,
}: {
  lead: ReactNode;
  title: string;
  count: number;
  /** Its „+“: a new one, in the panel beside the page and as its first row. */
  add?: (() => void) | undefined;
  /** Its to-dos as a list of their own (a GridList), drawn with the group's look. */
  list: (className: string) => ReactNode;
}) {
  const [shut, setShut] = useState(false);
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
          <span className="flex shrink-0">{lead}</span>
          <span className="truncate">{title}</span>
          <span className="font-mono text-muted-foreground tabular-nums">{count}</span>
        </CollapsibleTrigger>
        {add && (
          <Button
            aria-label={t('Neue Aufgabe in „{{title}}“', { title })}
            // 4px from the row's edges all round, as the Bereiche rows' buttons (the user, 2026-12-21).
            size="icon-xs"
            onPress={() => {
              setShut(false);
              add();
            }}
            variant="ghost"
            title={t('Neue Aufgabe in „{{title}}“', { title })}
            className="shrink-0"
          >
            <PlusIcon />
          </Button>
        )}
      </Collapsible>
      {/* Folded and unfolded: Aufklappen as everywhere (`Fold`, the user, 2026-12-21). */}
      <Fold open={!shut}>{list(pageRowsClass)}</Fold>
    </section>
  );
}

/**
 * A sub-task typed where it goes: Enter puts it in and stays for the next one; Esc, or leaving it
 * empty, closes it.
 */
export function NewTodoRow({
  placeholder,
  onAdd,
  onClose,
}: {
  placeholder: string;
  onAdd: (title: string) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  // Under the list, not in it: a field among the items would lose its keys to the list.
  return (
    <div>
      <InputGroup>
        <InputGroupAddon>
          <PlusIcon />
        </InputGroupAddon>
        <InputGroupInput
          autoFocus
          value={title}
          maxLength={300}
          placeholder={placeholder}
          aria-label={t('Neue Aufgabe')}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              // It alone: not the panel it may stand in.
              event.stopPropagation();
              onClose();
            }
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            const text = title.trim();
            if (!text) return;
            setTitle('');
            onAdd(text);
          }}
          onBlur={() => {
            if (!title.trim()) onClose();
          }}
        />
      </InputGroup>
    </div>
  );
}

const dueFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
export const today = () => new Date().toLocaleDateString('sv-SE');
export const dueLabel = (dueOn: string) => dueFormat.format(new Date(`${dueOn}T12:00:00`));

/** As an event's day in its panel. */
const dayFormat = new Intl.DateTimeFormat(locale, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const dayWords = (day: string | null) =>
  day ? dayFormat.format(new Date(`${day}T12:00:00`)) : t('Kein Datum');

/**
 * What a to-do and an agent share as an item of their list (GridList), picked as a file is: its
 * id for the box, its menu at a right click – on one of several picked their shared one.
 */
export function useListItem(
  item: { id: string; title: string },
  hasMenu: boolean,
  selection: CloudItems | undefined,
) {
  const selected = selection?.selected.has(item.id) ?? false;
  const alone = selected && selection?.selected.size === 1;
  const several = selected && !alone;
  const { menuProps, ...contextMenu } = useContextMenuAt({
    instead: several && selection?.onSelectionMenu,
  });
  const props = {
    id: item.id,
    textValue: item.title,
    [SELECT_ID]: item.id,
    ...((several || hasMenu) && menuProps),
  };
  return { props, contextMenu, selected, alone };
}

/** A change, at once (`useUpdateTodo`); refused, a toast says why and the list is back. */
export function useChange(todo: Todo | null) {
  const ui = useCloud();
  const update = useUpdateTodo(ui.workspace.id);
  const { change: changeDraft } = useNewTodo();
  return (change: TodoChange, files?: Attachment[]) => {
    if (!todo) return;
    if (isTodoDraft(todo.id)) return changeDraft(change, files);
    update.mutate(
      { id: todo.id, change, files },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  };
}

/**
 * How pickers look where they stand: `value` – beside their name in a side panel's row (`PanelFact`),
 * their words level with the other rows'. Elsewhere (`plain`) they sit small in a row of the list.
 */
type PickerLookKind = 'plain' | 'value';
export const PickerLook = createContext<PickerLookKind>('plain');

/** A property's button, in the look of where it stands (`PickerLook`). */
export function PickerButton({
  label,
  disabled = false,
  icon = false,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, 'className' | 'children'> & {
  label: string;
  disabled?: boolean;
  icon?: boolean;
  className?: string | undefined;
  children: ReactNode;
}) {
  const look = useContext(PickerLook);
  // Not one's to change: the value's words as any other row's – a button switched off is hard to read.
  if (look === 'value' && disabled)
    return (
      <span title={label} className={cn('flex min-w-0 items-center gap-1.5 text-sm', className)}>
        {children}
      </span>
    );
  return (
    <Button
      {...props}
      variant="ghost"
      size={look === 'value' ? 'default' : icon ? 'icon-sm' : 'sm'}
      isDisabled={disabled}
      aria-label={label}
      title={label}
      className={cn(look === 'value' && '-ml-[5px] min-w-0 shrink px-1 font-normal', className)}
    >
      {children}
    </Button>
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
  return (
    <div ref={wrapperRef} className={cn('relative flex', fluid ? 'min-w-0' : 'shrink-0')}>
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
      {open && (
        <Popover
          {...popoverProps}
          placement="bottom start"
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
}: {
  id: string;
  /** What it is called – typed letters find it by this. */
  label: string;
  icon?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <ListBoxItem id={id} textValue={label}>
      {icon !== undefined && icon !== null && (
        <span className="flex size-5 shrink-0 items-center justify-center">{icon}</span>
      )}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing}
    </ListBoxItem>
  );
}

/** The choice of none in a `PickList` („Kein Meilenstein“, „Kein Projekt“) – no id of a thing. */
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
  const ui = useCloud();
  return (
    <Picker
      label={t('Status: {{todoStatusLabels}}', {
        todoStatusLabels: TODO_STATUS_LABELS[todo.status],
      })}
      disabled={!todo.canEdit}
      icon={!labelled}
      trigger={
        <>
          <StatusMark status={todo.status} triage={inInbox(todo, ui.userId)} />
          {labelled && <span>{TODO_STATUS_LABELS[todo.status]}</span>}
        </>
      }
    >
      {(close) => (
        <PickList
          label={t('Status')}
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

export function PriorityPicker({
  todo,
  onChange,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
}) {
  // None first, then urgent down to low.
  return (
    <Picker
      label={t('Priorität: {{todoPriorityLabels}}', {
        todoPriorityLabels: TODO_PRIORITY_LABELS[todo.priority],
      })}
      disabled={!todo.canEdit}
      trigger={
        <>
          <PriorityMark priority={todo.priority} />
          <span>{TODO_PRIORITY_LABELS[todo.priority]}</span>
        </>
      }
    >
      {(close) => (
        <PickList
          label={t('Priorität')}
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
 * Which agent may be given it: on one's own, one's own private agent (others would read along in a
 * shared one's chat); on an area's, also one shared in that very area.
 */
export const agentsFor = (todo: Todo, agents: readonly CloudAgentSummary[]) =>
  agents.filter((agent) =>
    agent.shared ? todo.areaId !== null && agent.areaId === todo.areaId : agent.mine,
  );

/** „Niemand“ among the people; the agent picker's actions – no agent's id. */
const NOBODY = ':niemand';
const NEW_AGENT = ':neuer-agent';
const NO_AGENT = ':kein-agent';

/**
 * Who does it: `part` the people – picked one by one, a pick adds one or takes them away and
 * closes, as every picker –, or the agent given it.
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
  const ui = useCloud();
  const people = useCloudPeople(ui.workspace.id).data ?? [];
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  const area = ui.home?.areas.find((each) => each.id === todo.areaId);
  const newAgent = useNewTodoAgent(ui.workspace.id);
  const makes = canUseAgents(ui.workspace);
  // In a panel's row its name stands before it: „Niemand“ rather than what it is, and no empty face.
  const named = useContext(PickerLook) === 'value';
  const label = part === 'agent' ? todo.assigneeAgent?.title : assigneeNames(todo);
  const assigned = todo.assignees.map((each) => each.id);
  const candidates = peopleFor(todo, people, area, ui.home?.areas ?? [], ui.userId);
  const sendable = agentsFor(todo, agents);
  return (
    <Picker
      wide
      fluid
      label={`${part === 'agent' ? t('Agent') : t('Zuständig')}: ${label || (part === 'agent' ? t('kein Agent') : t('niemand'))}`}
      disabled={!todo.canEdit}
      className={!label ? 'text-muted-foreground' : undefined}
      trigger={
        <>
          {part === 'agent'
            ? todo.assigneeAgent && <AgentAvatar id={todo.assigneeAgent.id} />
            : label && <AssigneeFaces todo={todo} />}
          {!label && !named && (
            <span className="flex size-5 items-center justify-center rounded-full border border-dashed border-muted-foreground text-muted-foreground">
              <UserIcon className="size-3 shrink-0" />
            </span>
          )}
          <span className="truncate">
            {label || (part === 'agent' ? t('Kein Agent') : named ? t('Niemand') : t('Zuständig'))}
          </span>
        </>
      }
    >
      {(close) =>
        part === 'person' ? (
          <PickList
            label={t('Zuständig')}
            multiple
            picked={assigned.length ? assigned : [NOBODY]}
            onPick={(id, wasPicked) => {
              close();
              if (id !== NOBODY)
                onChange({
                  assigneeIds: wasPicked ? assigned.filter((one) => one !== id) : [...assigned, id],
                });
              else if (!wasPicked) onChange({ assigneeIds: [] });
            }}
          >
            <PickItem id={NOBODY} label={t('Niemand')} icon={<UserMinusIcon />} />
            {candidates.map((person) => (
              <PickItem
                key={person.id}
                id={person.id}
                label={
                  person.id === ui.userId ? t('{{name}} (du)', { name: person.name }) : person.name
                }
                icon={<UserAvatar author={person} size="sm" />}
              />
            ))}
          </PickList>
        ) : (
          <PickList
            label={t('Agent')}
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
            }}
            onPick={pickOne(close, todo.assigneeAgent?.id ?? '', (id) =>
              onChange({ assigneeAgentId: id }),
            )}
          >
            {/* Made for one the server has. */}
            {makes && todo.number > 0 && (
              <PickItem id={NEW_AGENT} label={t('Neuer Agent')} trailing={<RobotIcon />} />
            )}
            {todo.assigneeAgent && (
              <PickItem id={NO_AGENT} label={t('Kein Agent')} icon={<XIcon />} />
            )}
            {sendable.map((agent) => (
              <PickItem
                key={agent.id}
                id={agent.id}
                label={agent.title}
                icon={<AgentAvatar id={agent.id} />}
              />
            ))}
          </PickList>
        )
      }
    </Picker>
  );
}

/** A date picked from the likely days or the calendar (`DueCalendar`); „Kein Datum“ takes it back. */
export function DuePicker({
  todo,
  onChange,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
}) {
  const overdue = todo.dueOn !== null && isOpenTodo(todo.status) && todo.dueOn < today();
  return (
    <Picker
      calendar
      label={
        todo.dueOn
          ? t('Fällig am {{dueLabel}}', { dueLabel: dueLabel(todo.dueOn) })
          : t('Fällig: kein Datum')
      }
      disabled={!todo.canEdit}
      className={
        overdue ? 'text-destructive' : todo.dueOn ? 'text-foreground' : 'text-muted-foreground'
      }
      trigger={dayWords(todo.dueOn)}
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
export function StartPicker({
  todo,
  onChange,
}: {
  todo: Todo;
  onChange: (change: TodoChange) => void;
}) {
  return (
    <Picker
      calendar
      label={
        todo.startOn
          ? t('Beginn am {{dueLabel}}', { dueLabel: dueLabel(todo.startOn) })
          : t('Beginn: kein Datum')
      }
      disabled={!todo.canEdit}
      className={todo.startOn ? 'text-foreground' : 'text-muted-foreground'}
      trigger={dayWords(todo.startOn)}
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
export function MilestonePicker({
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
      fluid
      label={t('Meilenstein: {{name}}', { name: todo.milestone?.name ?? t('keiner') })}
      disabled={!todo.canEdit}
      className={todo.milestone ? 'text-foreground' : 'text-muted-foreground'}
      trigger={
        <>
          <span className="truncate">{todo.milestone?.name ?? t('Kein Meilenstein')}</span>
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
                label={t('Meilenstein')}
                picked={[todo.milestone?.id ?? NONE]}
                onPick={pickOne(close, todo.milestone?.id ?? NONE, (id) =>
                  onChange({ milestoneId: id === NONE ? null : id }),
                )}
              >
                {todo.milestone && <PickItem id={NONE} label={t('Kein Meilenstein')} />}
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
              placeholder={t('Neuer Meilenstein …')}
              aria-label={t('Neuer Meilenstein')}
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
 * loop never ends). The timeline marks red one that starts too early.
 */
export function BlockedByPicker({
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
  const words = searchFold(query.trim()).split(/\s+/).filter(Boolean);
  const offered = here
    .filter(
      (each) =>
        each.id !== todo.id &&
        !waiting.has(each.id) &&
        (todo.blockedBy.includes(each.id) || isOpenTodo(each.status)),
    )
    .filter((each) => {
      const hay = searchFold(`${todoNumber(each)} ${each.title}`);
      return words.every((word) => hay.includes(word));
    })
    .sort(
      (a, b) =>
        Number(todo.blockedBy.includes(b.id)) - Number(todo.blockedBy.includes(a.id)) ||
        a.number - b.number,
    );
  const names = blockers.map((each) => todoNumber(each) || `„${each.title}“`).join(', ');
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
    <Picker
      wide
      fluid
      label={t('Wartet auf {{value}}', { value: blockers.length ? names : t('nichts') })}
      disabled={!todo.canEdit}
      className={blockers.length ? 'text-foreground' : 'text-muted-foreground'}
      trigger={
        <span className="truncate">
          {blockers.length === 1
            ? `${todoNumber(blockers[0]!)} ${blockers[0]!.title}`.trim()
            : names || t('Nichts')}
        </span>
      }
    >
      {(close) => (
        <PickList
          label={t('Aufgaben')}
          multiple
          picked={todo.blockedBy}
          onPick={(id) => {
            const each = here.find((one) => one.id === id);
            if (each) pick(each, close);
          }}
          empty={words.length ? t('Keine Treffer') : t('Keine andere offene Aufgabe hier')}
          filter={
            here.length > 9
              ? {
                  value: query,
                  onChange: setQuery,
                  label: t('Aufgabe suchen'),
                  placeholder: t('Aufgabe suchen …'),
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
                <span className="text-xs text-muted-foreground tabular-nums">
                  {todoNumber(each)}
                </span>
              }
            />
          ))}
        </PickList>
      )}
    </Picker>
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
      placeholder={t('Neues Projekt …')}
      aria-label={t('Neues Projekt')}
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
      aria-label={t('Name des Projekts')}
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
 * Its project in its place: „Kein Projekt“ or one of the area's – or a new one typed where it stands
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
  const named = useContext(PickerLook) === 'value';
  return (
    <Picker
      wide
      fluid={named}
      label={t('Projekt: {{label}}', { label })}
      disabled={!todo.canEdit}
      className={named && !todo.project ? 'text-muted-foreground' : undefined}
      trigger={
        <>
          {!named && (
            <span className="flex size-5 shrink-0 items-center justify-center">
              <LayoutIcon className="size-4 shrink-0" />
            </span>
          )}
          <span className="truncate">{label}</span>
        </>
      }
    >
      {(close) => (
        <>
          <PickList
            label={t('Projekt')}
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
              placeholder={t('Neues Projekt …')}
              aria-label={t('Neues Projekt')}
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
const MINE = t('Meine Aufgaben');
export function MeAvatar() {
  const me = useMe().data?.viewer.author;
  return me ? <UserAvatar author={me} size="sm" /> : <UserIcon className="size-3.5 shrink-0" />;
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
  const named = useContext(PickerLook) === 'value';
  // Only the one who wrote one's own can move it; an area's, whoever may change it.
  const button = (
    <PickerButton
      label={t('Ort: {{value}}', { value: here ? here.name : MINE })}
      disabled={!todo.canEdit}
    >
      <span className="flex size-5 shrink-0 items-center justify-center">
        {here ? <AreaMark area={here} /> : <MeAvatar />}
      </span>
      <span className="truncate">{here ? here.name : MINE}</span>
    </PickerButton>
  );
  // Words alone: no menu waits for a button.
  if (named && !todo.canEdit) return button;
  return (
    <DropdownMenuTrigger>
      {button}
      <DropdownMenu className="w-max">
        <ChoiceGroup
          label={t('Ort')}
          options={[
            { key: NONE, label: MINE, mark: <MeAvatar /> },
            // One's own area is „Meine Aufgaben“ here.
            ...areaChoices(
              (area) => !area.personal && cloudAccessAtLeast(area.access, 'edit'),
              todo.areaId,
            )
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
