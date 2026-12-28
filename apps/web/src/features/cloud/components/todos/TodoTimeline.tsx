import {
  inInbox,
  isOpenTodo,
  MAX_MILESTONE_NAME,
  type Todo,
  type TodoChange,
  type TodoMilestone,
  type TodoStatus,
} from '@slider/shared';
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  useCreateMilestone,
  useDeleteMilestone,
  useUpdateMilestone,
  useUpdateTodo,
} from '@/lib/api';
import { ROW_MENU_CLASS, useRowMenus } from '@/hooks/use-row-menu';
import {
  PLAIN_ROW_INSET,
  pageRowClass,
  rowMarkClass,
  rowHeightClass,
  rowSizes,
} from '@/lib/page-row';
import { openRowClass, selectedRowClass } from '@/lib/selection-classes';
import { dayFormat } from '@/lib/format';
import { UnderHead } from '@/lib/head-row';
import { cn } from '@/lib/utils';
import { Fold, useMotionTiming, useStripGlide } from '@/components/motion';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import { BarHandle } from '@/shell/BarHandle';
import { useMediaQuery } from '@/hooks/use-media-query';
import { PHONE_QUERY } from '@/lib/path-end';
import { holdMs } from '@/lib/preferences/motion-ms';
import { tick } from '@/lib/press';
import { roundedPath } from '@/lib/rounded-path';
import { useCloud } from '../../hooks/useCloud';
import { at, between, iso, monthFormat, plus, todayNoon, weekNumber } from '../calendar/days';
import { useKeptWidth } from '../AgentAside';
import { AgentAvatar } from '../AgentAvatar';
import { TodoActions } from './TodoActions';
import { LIST_FOOT_ROOM } from '../CloudPage';
import { ASSIGNEE_FACES, AssigneeFaces, assigneeNames, StatusPicker, useChange } from './TodoList';
import { StatusMark } from './TodoMarks';
import { SubtaskProgress } from './TodoSubtasks';
import {
  chevronsAlong,
  heldUpBy,
  linkRoute,
  rangeOf,
  spanOf,
  startingTooEarly,
  type BarBox,
} from './timeline';
import { Button } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionMenu } from '@/components/action-menu';
import { PageAction } from '@/components/page-action';
import { PageTools } from '@/features/workspaces';
import {
  CalendarBlankIcon,
  CalendarDotIcon,
  CaretRightIcon,
  FlagIcon,
  NotePencilIcon,
  PlusIcon,
  TrashIcon,
  TicketIcon,
  UserIcon,
  WarningIcon,
} from '@phosphor-icons/react';

/** One day's width (px). */
const DAY = 28;
/** The names' width as one pulls it, kept in this browser; before that, and how far it goes (px). */
const NAMES_WIDTH_KEY = 'slider.todos.timelineNamesWidth';
// As wide as the side bar open (`w-64`, shadcn's 16rem – the user, 2026-12-22).
const NAMES_WIDTH = 256;
const NAMES_MIN = 192;
/** What the days keep at least beside them, the gap between the two included (px). */
const DAYS_MIN = 10 * DAY;
/** A bar's gap to its line's edge, above and below (px): shadcn's xs button (24px) in the 36px line. */
const BAR_INSET = 6;
/** Room a bar's words need beside them in it: its padding, and the avatar at its start (px). */
const BAR_PAD = 20;
const BAR_AVATAR = 22;
/** One face more over the first (px): shadcn's avatar group, 24px faces 8px over each other. */
const BAR_AVATAR_MORE = 16;
/**
 * A line from what one waits on to it: a band, chevrons cut out of it the way it runs – its width,
 * its corners' radius, a chevron's depth and stroke, the room between two (px). Its ends meet the
 * bars' edges (the bars let what is under them show).
 */
const LINK = { width: 6, radius: 8, depth: 4.5, stroke: 2, spacing: 2 * DAY } as const;
/** Its tone: quiet; of the one open or dragged; starting too early. */
const LINK_TONES = {
  plain: 'var(--foreground)',
  marked: 'var(--color-accent-blue)',
  late: 'var(--destructive)',
} as const;
type LinkTone = keyof typeof LINK_TONES;
/** Finger travel (px) that turns the press into scrolling (before), or into a move (after). */
const HOLD_SLOP = 10;

const dayLabel = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });

/** A bar's colour: its status mark's (`StatusMark`), on the page's ground. */
const BAR_TONES: Record<TodoStatus, string> = {
  backlog: 'var(--muted-foreground)',
  todo: 'var(--color-accent-blue)',
  in_progress: 'var(--color-accent-yellow)',
  done: 'var(--color-accent-green)',
  canceled: 'var(--muted-foreground)',
};

/** How wide a bar's words stand (shadcn's xs button: 12px, medium) – in the bar, or beside it. */
let measure: CanvasRenderingContext2D | null = null;
function wordsWidth(text: string) {
  measure ??= document.createElement('canvas').getContext('2d');
  if (!measure) return 0;
  measure.font = `500 12px ${getComputedStyle(document.body).fontFamily}`;
  return measure.measureText(text).width;
}

/** A span kept: one day is a due day alone; longer, from start to due. */
const asChange = ([start, end]: [string, string]): TodoChange =>
  start === end ? { startOn: null, dueOn: end } : { startOn: start, dueOn: end };

type Grip = 'move' | 'start' | 'end' | 'new';
interface Drag {
  key: string;
  grip: Grip;
  x: number;
  y: number;
  /** As it stood when grabbed – every move counted from there. */
  origin: [string, string];
  /** As it stands while dragged. */
  span: [string, string];
  moved: boolean;
}

/** A line dragged up or down – to another place in its group or another's: from where, where to. */
interface Lift {
  id: string;
  y: number;
  dy: number;
  /** The group it would go to (`none`: without one); `null`: over none that takes it. */
  over: string | null;
  /** The line it would go before there; `null`: last. */
  before: string | null;
  /** The names' left edge on the screen and their width – where its name follows the pointer. */
  left: number;
  width: number;
}

/**
 * The to-dos on a timeline („Zeitplan“) – Linear's, simpler: one line each, grouped under the
 * milestone they lead to (its date a diamond, a dashed line down the chart), those without one
 * last. A bar runs from start to due; dragged it moves, its ends change start or due; a line with
 * no dates is drawn on. The diamond is dragged to another day. A click opens the to-do. A line
 * runs from what one waits on to it (`linkRoute`): a band with round corners as the comments' lines
 * (`roundedPath`), chevrons cut out of it the way it runs (`chevronsAlong`).
 *
 * Laid out as the list and the board: straight on the page, no frame, its head standing still, its
 * lines the list's rows on the 36px grid. Two panes side by side – the names, and the days, which
 * alone scroll sideways –, a gap with a handle between them.
 * On a phone the days alone (the user, 2026-12-23): a milestone's name stands in its line there, and
 * a to-do without dates, which would be a bare line, is in the list and on the board only.
 */
export function TodoTimeline({
  todos,
  milestones,
  openId,
  onToggle,
  newIn,
  addTo,
  lead,
}: {
  todos: readonly Todo[];
  milestones: readonly TodoMilestone[];
  openId: string | null;
  onToggle: (id: string) => void;
  /** Where a new milestone goes (the place shown); `undefined`: none can be made here. */
  newIn: { areaId: string | null; projectId: string | null } | undefined;
  /** A line's „+“: a new to-do typed into that milestone (`null`: without one) – where it may go. */
  addTo?: (milestone: TodoMilestone | null) => ((title: string) => void) | undefined;
  /** Its place's mark beside a milestone – on the overview, where places mix. */
  lead?: (areaId: string | null) => ReactNode;
}) {
  const ui = useCloud();
  const update = useUpdateTodo(ui.workspace.id);
  const moveMilestone = useUpdateMilestone(ui.workspace.id);
  const phone = useMediaQuery(PHONE_QUERY);
  const [namesWidth, setNamesWidth] = useKeptWidth(NAMES_WIDTH_KEY);
  // Never so wide that the days are gone (a small window, a to-do open beside).
  const names = `clamp(${NAMES_MIN}px, ${namesWidth ?? NAMES_WIDTH}px, calc(100% - ${DAYS_MIN}px))`;
  const today = todayNoon();
  const { from, count } = rangeOf(todos, milestones, today);
  const xOf = (day: string) => between(from, at(day)) * DAY;
  const dayAt = (x: number) => iso(plus(from, Math.floor(x / DAY)));
  const scroller = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLElement>(null);
  const daysHead = useRef<HTMLDivElement | null>(null);
  // Mounted anew as a phone is turned (`UnderHead`): at the days shown, not at the first.
  const mountHead = useCallback((part: HTMLDivElement | null) => {
    daysHead.current = part;
    if (part && scroller.current) part.scrollLeft = scroller.current.scrollLeft;
  }, []);
  const namesColumn = useRef<HTMLDivElement>(null);
  // The line under the pointer: lit in both panes.
  const [hovered, setHovered] = useState<string | null>(null);
  // Folding: the lines between bars step out until the rows stand again.
  const { ms, still } = useMotionTiming();
  const [folding, setFolding] = useState(false);
  const [shut, setShut] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!folding) return;
    const timer = setTimeout(() => setFolding(false), ms);
    return () => clearTimeout(timer);
  }, [folding, shut, ms]);
  const linkId = `todo-link-${useId().replace(/[^\w-]/g, '')}`;
  const [drag, setDrag] = useState<Drag | null>(null);
  const [lift, setLift] = useState<Lift | null>(null);
  // A name pressed (not yet moved); a line let go after a lift is no click.
  const pressed = useRef<{ id: string; x: number; y: number } | null>(null);
  const lifted = useRef(false);
  // A touch on a name: the timer that lifts its line, and whether that line is carried by touch.
  const hold = useRef<number | null>(null);
  const byTouch = useRef(false);
  const groupBoxes = useRef(new Map<string, HTMLDivElement>());
  // A line's menu, as on a tile or row: a right click, or held.
  const menu = useRowMenus<Todo>();

  // „Heute“ glides there; scrolled by hand meanwhile, it lets go.
  const glideTo = useStripGlide();
  const stopGlide = useRef<(() => void) | null>(null);
  const takeOver = () => stopGlide.current?.();
  useEffect(() => () => stopGlide.current?.(), []);

  // Opened at today, a few days before it on the left.
  const todayX = between(from, today) * DAY;
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = Math.max(0, todayX - 3 * DAY);
    // Only when first shown – later the person scrolls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Another first day (a bar dropped weeks back, a search): the days in sight stay where they are.
  const firstDay = iso(from);
  const shownFrom = useRef(firstDay);
  useLayoutEffect(() => {
    const by = between(at(firstDay), at(shownFrom.current)) * DAY;
    shownFrom.current = firstDay;
    if (!by || !scroller.current) return;
    scroller.current.scrollLeft += by;
    // In this frame already: the scroll's own event comes a frame later.
    if (daysHead.current) daysHead.current.scrollLeft = scroller.current.scrollLeft;
  }, [firstDay]);

  const changeTodo = (todo: Todo, change: TodoChange) =>
    update.mutate(
      { id: todo.id, change },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  const dateMilestone = (milestone: TodoMilestone, dueOn: string) =>
    moveMilestone.mutate(
      { id: milestone.id, change: { dueOn } },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );

  /** Pointer down on a bar, its end, a diamond, or an empty line: dragged by whole days. */
  const grab = (key: string, grip: Grip, span: [string, string]) => (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ key, grip, x: event.clientX, y: event.clientY, origin: span, span, moved: false });
  };
  const follow = (event: PointerEvent) => {
    if (lift) return moveLift(event);
    if (!drag) return;
    // A bar first pulled up or down goes to another milestone, not to other days (not by touch:
    // there that is scrolling).
    const dy = event.clientY - drag.y;
    const lifting = drag.grip === 'move' && !drag.moved && event.pointerType !== 'touch';
    const todo = lifting ? byId.get(drag.key) : undefined;
    if (todo && Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(event.clientX - drag.x)) {
      setDrag(null);
      return startLift(todo, drag.y, event.clientY);
    }
    const by = Math.round((event.clientX - drag.x) / DAY);
    if (by === 0 && !drag.moved) return;
    const span = shifted(drag, by);
    // Still the same day: nothing is drawn anew.
    if (drag.moved && span[0] === drag.span[0] && span[1] === drag.span[1]) return;
    setDrag({ ...drag, moved: true, span });
  };
  const shifted = (state: Drag, by: number): [string, string] => {
    const [start, end] = state.grip === 'new' ? [state.origin[0], state.origin[0]] : state.origin;
    const move = (day: string) => iso(plus(at(day), by));
    if (state.grip === 'move') return [move(start), move(end)];
    if (state.grip === 'start') return move(start) <= end ? [move(start), end] : [end, move(start)];
    const to = move(end);
    return to >= start ? [start, to] : [to, start];
  };
  /** Let go: kept when moved (or drawn on a line); not moved, a bar was clicked – `onClick`. */
  const drop = (
    event: PointerEvent,
    original: [string, string] | null,
    keep: (span: [string, string]) => void,
    onClick?: () => void,
  ) => {
    if (lift) return endLift();
    if (!drag) return;
    const by = Math.round((event.clientX - drag.x) / DAY);
    const span = drag.moved ? shifted(drag, by) : drag.span;
    const changed = !original || span[0] !== original[0] || span[1] !== original[1];
    if ((drag.moved || drag.grip === 'new') && changed) keep(span);
    else if (!drag.moved) onClick?.();
    setDrag(null);
  };
  /** The browser took the pointer (a touch turned into scrolling, a system gesture): nothing kept. */
  const cancel = () => {
    setDrag(null);
    setLift(null);
    pressed.current = null;
    letGo();
  };
  /** A touch ended: no lift waiting, the page scrolls again. */
  const letGo = () => {
    if (hold.current !== null) clearTimeout(hold.current);
    hold.current = null;
    byTouch.current = false;
  };
  useEffect(() => letGo, []);
  // Kept from scrolling while a line is carried by touch – listening from the start, not once
  // lifted, as Safari heeds only a listener there before the finger came down.
  useEffect(() => {
    const section = box.current;
    const hold = (event: TouchEvent) => {
      if (byTouch.current) event.preventDefault();
    };
    section?.addEventListener('touchmove', hold, { passive: false });
    return () => section?.removeEventListener('touchmove', hold);
  }, []);
  const preview = (key: string, span: [string, string] | null) =>
    drag?.key === key ? drag.span : span;

  // What waits on what: the one dragged (or open) marks those it holds up and those it waits on;
  // one starting on or before an open one it waits on is due stands red – while dragged, where it
  // would go.
  const byId = new Map(todos.map((todo) => [todo.id, todo]));
  const late = startingTooEarly(todos, (id) => {
    const todo = byId.get(id);
    return todo ? preview(id, spanOf(todo)) : null;
  });
  const focus = byId.get(drag?.key ?? openId ?? '');
  const held = focus ? heldUpBy(todos, focus.id) : new Set<string>();
  const linked = focus
    ? new Set([...held, ...focus.blockedBy.filter((id) => byId.has(id))])
    : new Set<string>();

  // Lines dragged up or down: to another place among its milestone's, or into another milestone of
  // its own place (or none).
  const known = new Set(milestones.map((milestone) => milestone.id));
  const groupOf = (todo: Todo) =>
    todo.milestone && known.has(todo.milestone.id) ? todo.milestone.id : 'none';
  /** A group's lines as they stand: by the place each was put (the same: by number). */
  const linesOf = (key: string) =>
    todos
      .filter((todo) => groupOf(todo) === key && (!phone || spanOf(todo)))
      .sort((a, b) => a.position - b.position || a.number - b.number);
  const takes = (key: string, todo: Todo) => {
    const milestone = milestones.find((each) => each.id === key);
    return (
      key === 'none' ||
      (!!milestone &&
        milestone.areaId === todo.areaId &&
        milestone.projectId === (todo.project?.id ?? null))
    );
  };
  /** Under the pointer: the group that takes it, and before which of its lines (by their halves). */
  const placeAt = (y: number, todo: Todo): Pick<Lift, 'over' | 'before'> => {
    for (const [key, box] of groupBoxes.current) {
      const rect = box.getBoundingClientRect();
      if (y < rect.top || y >= rect.bottom) continue;
      if (!takes(key, todo)) break;
      const lines = [...box.querySelectorAll<HTMLElement>('[data-line]')].filter(
        (line) => line.dataset.line !== todo.id,
      );
      const below = lines.find((line) => {
        const at = line.getBoundingClientRect();
        return y < at.top + at.height / 2;
      });
      return { over: key, before: below?.dataset.line ?? null };
    }
    return { over: null, before: null };
  };
  /** Where it would go changes nothing: its own group, right where it stands. */
  const staysAt = (todo: Todo, place: Pick<Lift, 'over' | 'before'>) => {
    if (place.over !== groupOf(todo)) return false;
    const lines = linesOf(place.over);
    return (lines[lines.findIndex((line) => line.id === todo.id) + 1]?.id ?? null) === place.before;
  };
  const startLift = (todo: Todo, from: number, y: number) => {
    const left = box.current?.getBoundingClientRect().left ?? 0;
    const width = namesColumn.current?.offsetWidth ?? 0;
    setLift({ id: todo.id, y: from, dy: y - from, left, width, ...placeAt(y, todo) });
  };
  const moveLift = (event: PointerEvent) => {
    const todo = lift && byId.get(lift.id);
    if (!lift || !todo) return;
    setLift({ ...lift, dy: event.clientY - lift.y, ...placeAt(event.clientY, todo) });
  };
  /** Let go: between its new neighbours (halfway), into that group's milestone if another. */
  const endLift = () => {
    const todo = lift && byId.get(lift.id);
    setLift(null);
    if (!todo || !lift.over || staysAt(todo, lift)) return;
    const lines = linesOf(lift.over).filter((line) => line.id !== todo.id);
    const at =
      lift.before === null ? lines.length : lines.findIndex((line) => line.id === lift.before);
    const [prev, next] = [lines[at - 1], lines[at]];
    const position =
      prev && next
        ? (prev.position + next.position) / 2
        : prev
          ? prev.position + 1
          : next
            ? next.position - 1
            : undefined;
    changeTodo(todo, {
      ...(lift.over !== groupOf(todo)
        ? { milestoneId: lift.over === 'none' ? null : lift.over }
        : {}),
      ...(position !== undefined ? { position } : {}),
    });
  };
  /**
   * A name: pressed and pulled up or down, its line goes along; let go unmoved, a click. By touch
   * a long press lifts it (moved before, the page scrolls): carried, it goes along; let go
   * unmoved, its menu opens there – as a long press on a phone.
   */
  const press = (todo: Todo) => ({
    onPointerDown: (event: PointerEvent) => {
      lifted.current = false;
      letGo();
      if (event.button !== 0 || !todo.canEdit) return;
      const from = { id: todo.id, x: event.clientX, y: event.clientY };
      pressed.current = from;
      if (event.pointerType !== 'touch') {
        event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }
      hold.current = window.setTimeout(() => {
        hold.current = null;
        pressed.current = null;
        lifted.current = true;
        byTouch.current = true;
        tick();
        startLift(todo, from.y, from.y);
      }, holdMs());
    },
    onPointerMove: (event: PointerEvent) => {
      if (lift) return moveLift(event);
      const from = pressed.current;
      if (from?.id !== todo.id) return;
      if (hold.current !== null) {
        // Moved before the press lifted it: scrolling.
        if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > HOLD_SLOP) {
          letGo();
          pressed.current = null;
        }
        return;
      }
      if (Math.abs(event.clientY - from.y) > 4) {
        pressed.current = null;
        // Let go, the name's click is none.
        lifted.current = true;
        startLift(todo, from.y, event.clientY);
      }
    },
    onPointerUp: () => {
      pressed.current = null;
      const touched = byTouch.current;
      letGo();
      if (!lift) return;
      if (touched && Math.abs(lift.dy) <= HOLD_SLOP) {
        setLift(null);
        // Under its line, as every held row's.
        const line = box.current?.querySelector(`[data-line="${CSS.escape(todo.id)}"]`);
        const { top: y, height } = line?.getBoundingClientRect() ?? { top: lift.y, height: 0 };
        menu.open(todo, { x: lift.left, y, width: lift.width, height });
        return;
      }
      endLift();
    },
    onPointerCancel: cancel,
    onPress: () => {
      if (!lifted.current) onToggle(todo.id);
      lifted.current = false;
    },
  });

  /** ← → move it a day; with ⇧ only its due day. */
  const nudge = (todo: Todo, span: [string, string] | null) => (event: KeyboardEvent) => {
    if (!span || !todo.canEdit || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    const by = event.key === 'ArrowLeft' ? -1 : 1;
    const move = (day: string) => iso(plus(at(day), by));
    const next: [string, string] = event.shiftKey
      ? [span[0], move(span[1]) < span[0] ? span[0] : move(span[1])]
      : [move(span[0]), move(span[1])];
    changeTodo(todo, asChange(next));
  };

  // Under each milestone (by date), those without one last; in each, as put there by hand.
  const groups = [
    ...milestones.map((milestone) => ({
      key: milestone.id,
      milestone,
      todos: linesOf(milestone.id),
    })),
    { key: 'none', milestone: null, todos: linesOf('none') },
    // Without one: shown while it has some.
  ].filter((group) => group.milestone || group.todos.length > 0);
  // On a phone, with no milestone at all: no line over the to-dos, it would stand empty.
  const headed = !phone || groups.some((group) => group.milestone);

  // What waits on what, drawn: a line from the blocker's end to the start of each that waits on
  // it – both planned and shown (not in a folded milestone). Where each line's middle stands, by
  // the order drawn: each milestone's line and its lines, an empty one between.
  // A line's height, with the gap after it, and between groups (`gap-10`, on touch `gap-11`: a row
  // and two gaps), in px.
  const { row: ROW, line: LINE, gap } = rowSizes();
  const GROUP_GAP = LINE + gap;
  const middles = new Map<string, number>();
  let top = 0;
  for (const group of groups) {
    top += headed ? ROW : ROW - LINE;
    if (!shut.has(group.key))
      for (const todo of group.todos) {
        middles.set(todo.id, top + LINE - ROW / 2);
        top += LINE;
      }
    top += GROUP_GAP;
  }
  const barOf = (todo: Todo): BarBox | null => {
    const y = middles.get(todo.id);
    const span = preview(todo.id, spanOf(todo));
    if (y === undefined || !span) return null;
    return { y, left: xOf(span[0]) + 2, right: xOf(span[1]) + DAY - 2 };
  };
  const links = todos.flatMap((todo) => {
    const to = barOf(todo);
    if (!to) return [];
    return todo.blockedBy.flatMap((id) => {
      const blocker = byId.get(id);
      const from = blocker && barOf(blocker);
      if (!from) return [];
      // Red where it starts too early; marked from the one open or dragged on to what it holds
      // up, and into it from what it waits on.
      const tone: LinkTone = late.get(todo.id)?.some((one) => one.id === id)
        ? 'late'
        : focus &&
            (todo.id === focus.id || (held.has(todo.id) && (id === focus.id || held.has(id))))
          ? 'marked'
          : 'plain';
      const route = linkRoute(from, to, LINE, LINE / 2 - BAR_INSET);
      const chevrons = chevronsAlong(route, LINK.radius, LINK.spacing, LINK.depth + 6);
      const d = roundedPath(route, LINK.radius);
      return [{ key: `${id}>${todo.id}`, from: id, tone, d, chevrons }];
    });
  });

  // Those a line runs out of: their words beside the bar stand clear of it.
  const leading = new Set(links.map((link) => link.from));
  const width = count * DAY;
  const days = Array.from({ length: count }, (_, index) => plus(from, index));
  // The months shown, each from its first day here to its last: its name stays while it is in sight.
  const months = days.reduce<{ start: number; length: number }[]>((found, day, index) => {
    const last = found.at(-1);
    if (!last || day.getDate() === 1) found.push({ start: index, length: 1 });
    else last.length += 1;
    return found;
  }, []);
  // The weeks: from a Monday on (`rangeOf`).
  const weeks = Array.from({ length: Math.ceil(count / 7) }, (_, index) => index * 7);
  const fold = (key: string) => {
    if (!still) setFolding(true);
    setShut((now) => {
      const next = new Set(now);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const toToday = () => {
    const el = scroller.current;
    const head = daysHead.current;
    if (!el || !head) return;
    takeOver();
    const left = Math.min(Math.max(0, todayX - 3 * DAY), el.scrollWidth - el.clientWidth);
    // The head by itself beside it: by the scroll's event it would come a frame behind.
    const stops = [el, head].map((part) => glideTo(part, left, 0, () => {}));
    stopGlide.current = () => stops.forEach((stop) => stop());
  };
  const lifting = lift ? byId.get(lift.id) : undefined;
  /** Another group the line lifted would go to. */
  const isTarget = (key: string) => !!lifting && lift?.over === key && groupOf(lifting) !== key;
  /** Where it would go there: before which line, `null` last – `undefined`, not there. */
  const slotIn = (key: string) =>
    lift && lifting && lift.over === key && !staysAt(lifting, lift) ? lift.before : undefined;
  const slotLine = (edge: string) => (
    <span
      aria-hidden
      className={cn('pointer-events-none absolute inset-x-0 z-30 h-0.5 bg-foreground', edge)}
    />
  );
  const lineProps = (todo: Todo) => ({
    onPointerEnter: () => setHovered(todo.id),
    onPointerLeave: () => setHovered((now) => (now === todo.id ? null : now)),
  });
  /** On its name a long press lifts the line, its menu once let go unmoved (`press`). */
  const nameMenu = (todo: Todo) => {
    const { onContextMenu } = menu.propsFor(todo).props;
    return {
      // Android's own long press comes amid that one.
      // eslint-disable-next-line no-restricted-syntax -- held it is `press`'s
      onContextMenu: (event: MouseEvent<HTMLElement>) => {
        if (byTouch.current || hold.current !== null) return event.preventDefault();
        onContextMenu(event);
      },
    };
  };
  /** Both panes' part of a line: lit together, faint while lifted. */
  const lineClass = (todo: Todo) =>
    cn(
      hovered === todo.id && !drag && !lift && 'bg-muted',
      openId === todo.id && selectedRowClass,
      lift?.id === todo.id && 'opacity-40',
    );

  return (
    <section
      ref={box}
      aria-label="Zeitplan"
      // Its drags are its own (bars, diamonds, lines drawn on): never the page's selection box.
      data-own-drag
      className="relative flex min-h-0 flex-1 flex-col"
    >
      {/* The line lifted: its name under the pointer, over the place it would go. */}
      {lift && lifting && (
        <div
          aria-hidden
          className={cn(pageRowClass, 'pointer-events-none fixed z-50 flex gap-3 bg-muted')}
          style={{
            top: lift.y + lift.dy - ROW / 2,
            left: lift.left,
            width: lift.width,
          }}
        >
          <span className={rowMarkClass}>
            <StatusMark status={lifting.status} triage={inInbox(lifting, ui.userId)} />
          </span>
          <span className="w-10 shrink-0 text-xs text-muted-foreground tabular-nums">
            #{lifting.number}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{lifting.title}</span>
        </div>
      )}
      {/* On a phone among the head's buttons, as the calendar's sign for it. */}
      {phone && (
        <PageTools inHead>
          <PageAction icon={<CalendarDotIcon />} label="Heute" word="Heute" onPress={toToday} />
        </PageTools>
      )}
      {/* Two rows, standing still while the lines scroll under them: the list's column names and
          „Neuer Meilenstein“ – beside both, sharing their height, month, week and days (the user,
          2026-12-22). None can be made: the names alone, down at their column. */}
      <UnderHead className="flex">
        {!phone && (
          <div className="mr-4 flex shrink-0 flex-col justify-end" style={{ width: names }}>
            <ListHeader className="flex gap-3">
              <ColumnLabel label="Nr." afterMark className="w-19 shrink-0" />
              <ColumnLabel label="Titel" className="min-w-0 flex-1" />
              <Button variant="ghost" size="xs" onPress={toToday}>
                Heute
              </Button>
            </ListHeader>
            {newIn && (
              <div className="mb-1 flex items-center pointer-coarse:h-9">
                <NewMilestone areaId={newIn.areaId} projectId={newIn.projectId} />
              </div>
            )}
          </div>
        )}
        {/* The months over their weeks over their days, a third each; moved along by the days
            under it. Two rows and the gap between them high, the weekends on through the gap
            under it to the top (the user, 2026-12-22). */}
        <div
          ref={mountHead}
          className="isolate h-18 pointer-coarse:h-20 min-w-0 flex-1 overflow-hidden pb-1 select-none"
        >
          <div className="relative h-full" style={{ width }}>
            <Weekends className="-bottom-1" />
            {months.map(({ start, length }) => (
              <div
                key={start}
                className="absolute top-0 flex h-1/3 items-center overflow-x-clip"
                style={{ left: start * DAY, width: length * DAY }}
              >
                <span className="sticky left-0 truncate px-2 text-xs font-medium text-foreground">
                  {monthFormat.format(days[start]!)}
                </span>
              </div>
            ))}
            {weeks.map((start) => (
              <Fragment key={start}>
                {/* A line where the week begins, beside its number and its days. */}
                <span
                  aria-hidden
                  className="absolute top-1/3 -bottom-1 border-l"
                  style={{ left: start * DAY }}
                />
                <div
                  className="absolute top-1/3 flex h-1/3 items-center overflow-x-clip"
                  style={{ left: start * DAY, width: 7 * DAY }}
                >
                  <span className="sticky left-0 truncate px-2 text-xs text-muted-foreground tabular-nums">
                    KW {weekNumber(days[start]!)}
                  </span>
                </div>
              </Fragment>
            ))}
            {days.map((day, index) => {
              const isToday = index === between(from, today);
              return (
                <span
                  key={index}
                  title={dayFormat.format(day)}
                  aria-current={isToday ? 'date' : undefined}
                  className={cn(
                    'absolute bottom-0 flex h-1/3 items-center justify-center text-xs tabular-nums',
                    isToday ? 'font-semibold text-destructive' : 'text-muted-foreground',
                  )}
                  style={{ left: index * DAY, width: DAY }}
                >
                  {day.getDate()}
                </span>
              );
            })}
          </div>
        </div>
      </UnderHead>
      {/* In the gap between the names and the days, as wide as between „Bereiche“'s list and its page:
          beside the head too, standing still while the lines scroll. */}
      {!phone && (
        <div className="absolute inset-y-0 z-10 flex" style={{ left: names }}>
          <BarHandle
            before
            even
            label="Breite der Liste"
            target={namesColumn}
            min={NAMES_MIN}
            max={() => Math.max(NAMES_MIN, (box.current?.clientWidth ?? 0) - DAYS_MIN)}
            onSize={setNamesWidth}
            onReset={() => setNamesWidth(null)}
          />
        </div>
      )}
      <div className="head-list head-room min-h-0 flex-1 overflow-x-clip overflow-y-auto overscroll-contain">
        <div className="flex min-h-full">
          {/* The names: the list's rows, their status picked where it stands. */}
          {!phone && (
            <div
              ref={namesColumn}
              className={cn('mr-4 flex shrink-0 flex-col gap-1', LIST_FOOT_ROOM)}
              style={{ width: names }}
            >
              <div className="flex flex-col gap-10 pointer-coarse:gap-11">
                {groups.map((group) => {
                  const folded = shut.has(group.key);
                  const done = group.todos.filter((todo) => !isOpenTodo(todo.status)).length;
                  const slot = slotIn(group.key);
                  return (
                    <div
                      key={group.key}
                      role="group"
                      aria-label={group.milestone?.name ?? 'Ohne Meilenstein'}
                      className={cn(
                        'relative flex flex-col gap-1 rounded-md',
                        isTarget(group.key) && 'bg-accent',
                      )}
                      ref={(part) => {
                        if (part) groupBoxes.current.set(group.key, part);
                        else groupBoxes.current.delete(group.key);
                      }}
                    >
                      {slot === null && slotLine('-bottom-0.5')}
                      <MilestoneLine
                        milestone={group.milestone}
                        onAdd={addTo?.(group.milestone)}
                        folded={folded}
                        onFold={() => fold(group.key)}
                        count={`${done}/${group.todos.length}`}
                        lead={lead && group.milestone ? lead(group.milestone.areaId) : undefined}
                      />
                      {group.todos.length > 0 && (
                        <Fold open={!folded} className="flex flex-col gap-1">
                          {group.todos.map((todo) => (
                            <NameLine
                              key={todo.id}
                              todo={todo}
                              open={openId === todo.id}
                              marked={linked.has(todo.id)}
                              tooEarly={late.get(todo.id)?.map((one) => one.number)}
                              press={press(todo)}
                              className={cn(lineClass(todo), openId === todo.id && openRowClass)}
                              {...lineProps(todo)}
                              {...(todo.canEdit && nameMenu(todo))}
                            >
                              {slot === todo.id && slotLine('-top-[3px]')}
                            </NameLine>
                          ))}
                        </Fold>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {/* The days, down to the window's foot. */}
          <div
            ref={scroller}
            onScroll={(event) => {
              if (daysHead.current) daysHead.current.scrollLeft = event.currentTarget.scrollLeft;
            }}
            onWheel={takeOver}
            onPointerDownCapture={takeOver}
            // Its own layer: the scroll bar lies over the weekends, the bars and today's line.
            className="relative isolate flex min-w-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain"
          >
            <div className="relative shrink-0 overflow-x-clip" style={{ width }}>
              <Weekends />
              {/* Over a lit line, under the bars: today, each milestone's day. */}
              <div aria-hidden className="pointer-events-none absolute inset-0 z-1">
                {milestones.map(
                  (milestone) =>
                    milestone.dueOn && (
                      <span
                        key={milestone.id}
                        className="absolute inset-y-0 border-l border-dashed border-muted-foreground"
                        style={{
                          left:
                            xOf(preview(milestone.id, [milestone.dueOn, milestone.dueOn])![0]) +
                            DAY / 2,
                        }}
                      />
                    ),
                )}
                <span
                  className="absolute inset-y-0 w-px bg-destructive"
                  style={{ left: todayX + DAY / 2 }}
                />
              </div>

              {/* What waits on what: under the bars, over weekends and today. */}
              {links.length > 0 && !folding && (
                <svg
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 left-0 z-2 overflow-visible"
                  style={{ width }}
                >
                  {/* The chevrons cut out of every band: what lies under shows through. */}
                  <defs>
                    <mask
                      id={linkId}
                      maskUnits="userSpaceOnUse"
                      x={-1e5}
                      y={-1e5}
                      width={2e5}
                      height={2e5}
                    >
                      <rect x={-1e5} y={-1e5} width={2e5} height={2e5} fill="white" />
                      {links.flatMap((link) =>
                        link.chevrons.map((at) => (
                          <path
                            key={`${link.key}@${at.x},${at.y}`}
                            d={`M${-LINK.depth / 2} ${-LINK.width / 2 - 1}L${LINK.depth / 2} 0L${-LINK.depth / 2} ${LINK.width / 2 + 1}`}
                            transform={`translate(${at.x} ${at.y}) rotate(${at.angle})`}
                            fill="none"
                            stroke="black"
                            strokeWidth={LINK.stroke}
                            strokeLinejoin="miter"
                          />
                        )),
                      )}
                    </mask>
                  </defs>
                  {/* One group per tone, the marked and red over the quiet: where lines of a tone run
                  together they stay as one, never darker. One open or dragged: the others step
                  back. */}
                  {(['plain', 'marked', 'late'] as const).map((tone) => (
                    <g
                      key={tone}
                      mask={`url(#${linkId})`}

                      style={{
                        stroke: LINK_TONES[tone],
                        opacity: tone === 'plain' ? (focus ? 0.12 : 0.28) : 1,
                      }}
                    >
                      {links
                        .filter((link) => link.tone === tone)
                        .map((link) => (
                          <path
                            key={link.key}
                            d={link.d}
                            fill="none"
                            strokeWidth={LINK.width}
                            strokeLinejoin="round"
                          />
                        ))}
                    </g>
                  ))}
                </svg>
              )}
              <div className={cn('flex flex-col gap-10 pointer-coarse:gap-11', LIST_FOOT_ROOM)}>
                {groups.map((group) => {
                  const done = group.todos.filter((todo) => !isOpenTodo(todo.status)).length;
                  const slot = slotIn(group.key);
                  return (
                    <div
                      key={group.key}
                      className={cn(
                        'relative flex flex-col gap-1',
                        isTarget(group.key) && 'bg-accent',
                      )}
                    >
                      {slot === null && slotLine('-bottom-0.5')}
                      {headed && (
                        <div className={cn('relative', rowHeightClass)}>
                          {/* No names beside: its name here, in sight however far one scrolls. */}
                          {phone && (
                            <InlineButton
                              aria-expanded={!shut.has(group.key)}
                              onPress={() => fold(group.key)}
                              className="sticky left-0 z-20 flex h-full w-fit items-center gap-2 rounded-md bg-background px-2 text-sm font-medium text-foreground"
                            >
                              <FlagIcon className="size-3.5 text-muted-foreground" />
                              {group.milestone?.name ?? 'Ohne Meilenstein'}
                            </InlineButton>
                          )}
                          {(() => {
                            const milestone = group.milestone;
                            if (!milestone) return null;
                            const span = preview(
                              milestone.id,
                              milestone.dueOn ? [milestone.dueOn, milestone.dueOn] : null,
                            );
                            const keep = (next: [string, string]) =>
                              dateMilestone(milestone, next[1]);
                            const dueOn = milestone.dueOn;
                            // No date yet: a click on its line gives it one (the line stays under the
                            // pointer while it is dragged, its diamond only shown).
                            if (!dueOn)
                              return (
                                milestone.canEdit && (
                                  <div
                                    className="absolute inset-0 cursor-crosshair"
                                    title="Klicken, um ein Datum zu setzen"
                                    onPointerDown={(event) => {
                                      const box = event.currentTarget.getBoundingClientRect();
                                      const day = dayAt(event.clientX - box.left);
                                      grab(milestone.id, 'new', [day, day])(event);
                                    }}
                                    onPointerMove={follow}
                                    onPointerUp={(event) => drop(event, null, keep)}
                                    onPointerCancel={cancel}
                                  >
                                    {span && (
                                      <span
                                        className="absolute inset-y-0 my-auto size-3.5 rotate-45 rounded-xs bg-foreground"
                                        style={{ left: xOf(span[1]) + DAY / 2 - 7 }}
                                      />
                                    )}
                                  </div>
                                )
                              );
                            if (!span) return null;
                            return (
                              <InlineButton
                                aria-label={`${milestone.name}: ${dayLabel.format(at(span[1]))}`}
                                title={`${milestone.name} | ${dayLabel.format(at(span[1]))}${milestone.canEdit ? ' – ziehen, um es zu verschieben' : ''}`}
                                isDisabled={!milestone.canEdit}
                                style={{ left: xOf(span[1]) + DAY / 2 - 7 }}
                                onPointerDown={
                                  milestone.canEdit ? grab(milestone.id, 'move', span) : undefined
                                }
                                onPointerMove={follow}
                                onPointerUp={(event) => drop(event, [dueOn, dueOn], keep)}
                                onPointerCancel={cancel}
                                onKeyDown={(event) => {
                                  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
                                    return;
                                  event.preventDefault();
                                  const day = iso(
                                    plus(at(span[1]), event.key === 'ArrowLeft' ? -1 : 1),
                                  );
                                  dateMilestone(milestone, day);
                                }}
                                className={cn(
                                  'absolute inset-y-0 z-10 flex items-center gap-2',
                                  milestone.canEdit
                                    ? 'cursor-ew-resize touch-none'
                                    : 'cursor-default',
                                )}
                              >
                                <span
                                  className={cn(
                                    'size-3.5 rotate-45 rounded-xs',
                                    group.todos.length > 0 && done === group.todos.length
                                      ? 'bg-green-600'
                                      : 'bg-foreground',
                                  )}
                                />
                                <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                                  {dayLabel.format(at(span[1]))}
                                </span>
                              </InlineButton>
                            );
                          })()}
                        </div>
                      )}
                      {group.todos.length > 0 && (
                        <Fold open={!shut.has(group.key)} className="flex flex-col gap-1">
                          {group.todos.map((todo) => {
                            const own = spanOf(todo);
                            const span = preview(todo.id, own);
                            const open = openId === todo.id;
                            const overdue =
                              isOpenTodo(todo.status) && !!todo.dueOn && todo.dueOn < iso(today);
                            const keep = (next: [string, string]) =>
                              changeTodo(todo, asChange(next));
                            const tooEarly = late.get(todo.id);
                            const marked = linked.has(todo.id);
                            const waitWords = tooEarly
                              ? ` | beginnt, bevor ${tooEarly.map((one) => `#${one.number}`).join(', ')} fertig ist`
                              : '';
                            const barWidth = span
                              ? (between(at(span[0]), at(span[1])) + 1) * DAY - 4
                              : 0;
                            // Several do it: their faces after each other, then the words.
                            const faces =
                              Math.max(0, Math.min(todo.assignees.length, ASSIGNEE_FACES + 1) - 1) *
                              BAR_AVATAR_MORE;
                            const fits =
                              wordsWidth(todo.title) + BAR_PAD + BAR_AVATAR + faces <= barWidth;
                            const who =
                              assigneeNames(todo) ||
                              (todo.assigneeAgent?.title ?? 'Niemand zuständig');
                            return (
                              <div
                                key={todo.id}
                                className={cn(
                                  'relative',
                                  rowHeightClass,
                                  !span && todo.canEdit && 'cursor-crosshair',
                                  lineClass(todo),
                                )}
                                {...lineProps(todo)}
                                {...(todo.canEdit && menu.propsFor(todo).groundProps)}
                                // Not planned yet: drawn on its line.
                                onPointerDown={
                                  !span && todo.canEdit
                                    ? (event) => {
                                        const line = event.currentTarget.getBoundingClientRect();
                                        const day = dayAt(event.clientX - line.left);
                                        grab(todo.id, 'new', [day, day])(event);
                                      }
                                    : undefined
                                }
                                onPointerMove={follow}
                                onPointerUp={!own ? (event) => drop(event, null, keep) : undefined}
                                onPointerCancel={cancel}
                              >
                                {slot === todo.id && slotLine('-top-[3px]')}
                                {!span && todo.canEdit && hovered === todo.id && !lift && (
                                  <span
                                    className="pointer-events-none absolute inset-y-0 z-10 flex items-center text-xs text-muted-foreground"
                                    style={{ left: todayX + DAY }}
                                  >
                                    Ziehen, um sie zu planen
                                  </span>
                                )}
                                {span && (
                                  // Its place is this box's: on the button shadcn's transition would
                                  // take it there, late for the lines that run to it.
                                  <div
                                    className="absolute inset-y-0 z-10 flex items-center"
                                    style={{ left: xOf(span[0]) + 2, width: barWidth }}
                                  >
                                    <Button
                                      variant="ghost"
                                      aria-label={`${todo.title}: ${dayLabel.format(at(span[0]))} bis ${dayLabel.format(at(span[1]))}`}
                                      title={`${todo.title} | ${span[0] === span[1] ? dayLabel.format(at(span[1])) : `${dayLabel.format(at(span[0]))} – ${dayLabel.format(at(span[1]))}`} | ${who}${waitWords}`}
                                      style={
                                        {
                                          // As high as the avatar in it: its colour under its clear edge too.
                                          backgroundClip: 'border-box',
                                          backgroundColor:
                                            'color-mix(in oklab, var(--tone) var(--mix), var(--background))',
                                          '--tone': tooEarly
                                            ? 'var(--destructive)'
                                            : inInbox(todo, ui.userId)
                                              ? 'var(--color-accent-violet)'
                                              : BAR_TONES[todo.status],
                                        } as CSSProperties
                                      }
                                      onPointerDown={
                                        todo.canEdit ? grab(todo.id, 'move', span) : undefined
                                      }
                                      onPointerUp={(event) =>
                                        drop(event, own, keep, () => onToggle(todo.id))
                                      }
                                      // Not to be moved: a plain click (to be moved, `drop` tells it).
                                      onPress={todo.canEdit ? undefined : () => onToggle(todo.id)}
                                      onKeyDown={(event) => {
                                        if (event.key === 'Enter' || event.key === ' ') {
                                          event.preventDefault();
                                          onToggle(todo.id);
                                        } else nudge(todo, own)(event);
                                      }}
                                      size="xs"
                                      className={cn(
                                        // shadcn's xs button, in the middle of its line (`BAR_INSET`).
                                        'relative w-full justify-start select-none',
                                        // Its line under the pointer: a step stronger.
                                        hovered === todo.id
                                          ? '[--mix:42%] dark:[--mix:60%]'
                                          : '[--mix:28%] dark:[--mix:45%]',
                                        tooEarly && 'ring-2 ring-destructive',
                                        overdue &&
                                          !tooEarly &&
                                          'inset-ring inset-ring-destructive/60',
                                        !tooEarly && marked && 'ring-2 ring-accent-blue',
                                        !tooEarly && open && 'ring-2 ring-foreground',
                                        todo.canEdit
                                          ? 'cursor-grab touch-none active:cursor-grabbing'
                                          : 'cursor-pointer',
                                      )}
                                    >
                                      {/* Whose it is, in the bar's own corners. */}
                                      <span className="absolute -inset-px flex overflow-clip rounded-[inherit]">
                                        <BarFace todo={todo} />
                                      </span>
                                      {/* Its title: whole in the bar, or whole beside it. */}
                                      <span
                                        style={fits && faces ? { marginLeft: faces } : undefined}
                                        className={cn(
                                          'flex items-center gap-1.5',
                                          isOpenTodo(todo.status)
                                            ? 'text-foreground'
                                            : 'text-muted-foreground',
                                          fits && 'pl-5.5',
                                          !fits && 'absolute left-full',
                                          !fits && (leading.has(todo.id) ? 'pl-5' : 'pl-1.5'),
                                        )}
                                      >
                                        <span
                                          className={cn(
                                            todo.status === 'canceled' && 'line-through',
                                          )}
                                        >
                                          {todo.title}
                                        </span>
                                      </span>
                                      {todo.canEdit && (
                                        <>
                                          <span
                                            aria-hidden
                                            className="absolute inset-y-0 left-0 w-2 cursor-ew-resize"
                                            onPointerDown={grab(todo.id, 'start', span)}
                                          />
                                          <span
                                            aria-hidden
                                            className="absolute inset-y-0 right-0 w-2 cursor-ew-resize"
                                            onPointerDown={grab(todo.id, 'end', span)}
                                          />
                                        </>
                                      )}
                                    </Button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </Fold>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
      {menu.of && (
        <TodoActions
          key={menu.of.id}
          todo={todos.find((each) => each.id === menu.of?.id) ?? menu.of}
          contextAt={menu.at}
          onContextClose={menu.close}
        />
      )}
    </section>
  );
}

/** The weekends, as quiet as the board's cards. */
function Weekends({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-0 -z-1 opacity-60 dark:opacity-35',
        className,
      )}
      style={{
        backgroundImage: `linear-gradient(to right, transparent ${5 * DAY}px, var(--muted) ${5 * DAY}px)`,
        backgroundSize: `${7 * DAY}px 100%`,
      }}
    />
  );
}

/**
 * Who does it, always at the bar's start, on its first day – a single day's too (the user,
 * 2026-12-22): the people, else the agent, else a grey person on the bar's own colour.
 */
function BarFace({ todo }: { todo: Todo }) {
  if (todo.assignees.length > 0) return <AssigneeFaces todo={todo} />;
  if (todo.assigneeAgent) return <AgentAvatar id={todo.assigneeAgent.id} />;
  return (
    <span className="flex size-6 shrink-0 items-center justify-center text-muted-foreground">
      <UserIcon />
    </span>
  );
}

/** A line's name: the list's row (`TodoInboxRow`) – status, number, title –, dragged by its title. */
function NameLine({
  todo,
  open,
  marked,
  tooEarly,
  press,
  className,
  children,
  ...line
}: {
  todo: Todo;
  open: boolean;
  /** Held up by the one open or dragged, or waited on by it. */
  marked: boolean;
  /** Starts before these (their numbers) are done. */
  tooEarly: readonly number[] | undefined;
  press: Partial<ComponentProps<typeof Button>>;
  className: string;
  children: ReactNode;
} & Pick<ComponentProps<'div'>, 'onPointerEnter' | 'onPointerLeave' | 'onContextMenu'>) {
  const ui = useCloud();
  const change = useChange(todo);
  const early = tooEarly?.map((number) => `#${number}`).join(', ');
  return (
    <div
      {...line}
      data-line={todo.id}
      className={cn(
        pageRowClass,
        'flex shrink-0 gap-0.5',
        // Its mark where the bar may be scrolled away: red, or held up.
        early ? 'bg-destructive/15' : marked && !open && 'bg-accent-blue/10',
        className,
      )}
    >
      {children}
      <span className={rowMarkClass}>
        <StatusPicker todo={todo} onChange={change} />
      </span>
      <Button
        variant="ghost"
        aria-pressed={open}
        {...press}
        // The row lights, in both panes – not the button in it again.
        style={{ backgroundColor: 'transparent' }}
        title={
          todo.canEdit
            ? 'Ziehen, um sie zu verschieben – auch in einen anderen Meilenstein'
            : undefined
        }
        className={cn(
          ROW_MENU_CLASS,
          'min-w-0 flex-1 justify-start gap-3 text-left',
          // On the open row too, whose buttons tint under the pointer (`openRowClass`).
          open && '[&&&&]:hover:bg-transparent!',
        )}
      >
        <span
          className={cn(
            'w-10 shrink-0 text-xs font-normal tabular-nums',
            !open && 'text-muted-foreground',
          )}
        >
          #{todo.number}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span
            className={cn(
              'truncate font-medium',
              !open && (isOpenTodo(todo.status) ? 'text-foreground' : 'text-muted-foreground'),
            )}
          >
            {todo.title}
          </span>
          <SubtaskProgress todo={todo} lit={open} />
        </span>
        {/* In the „Eingang“: not taken in yet (a plan's line stays put). */}
        {inInbox(todo, ui.userId) && (
          <TicketIcon
            className="size-3.5 text-accent-violet"
            aria-label="Im Eingang, noch nicht angenommen"
            role="img"
          />
        )}
        {early && (
          <WarningIcon
            className="text-destructive"
            aria-label={`Beginnt, bevor ${early} fertig ist`}
            role="img"
          />
        )}
      </Button>
    </div>
  );
}

/** A milestone's line: fold, its flag and name (renamed where it stands), done of all, its menu. */
function MilestoneLine({
  milestone,
  onAdd,
  folded,
  onFold,
  count,
  lead,
}: {
  milestone: TodoMilestone | null;
  /** Its „+“: a new to-do typed in its name's place, put into it with Enter. */
  onAdd?: ((title: string) => void) | undefined;
  folded: boolean;
  onFold: () => void;
  count: string;
  lead?: ReactNode;
}) {
  const ui = useCloud();
  const rename = useUpdateMilestone(ui.workspace.id);
  const remove = useDeleteMilestone(ui.workspace.id);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(milestone?.name ?? '');
  const [deleting, setDeleting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const startAdding = () => {
    if (folded) onFold();
    setNaming(false);
    setAdding(true);
  };
  // Its name as it is now (renamed elsewhere meanwhile), not as it was when the line came.
  const startNaming = () => {
    setName(milestone?.name ?? '');
    setNaming(true);
  };
  const save = () => {
    setNaming(false);
    const text = name.trim();
    if (!milestone || !text || text === milestone.name) return setName(milestone?.name ?? '');
    rename.mutate(
      { id: milestone.id, change: { name: text } },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  };
  return (
    <div className={cn(pageRowClass, PLAIN_ROW_INSET, 'flex shrink-0 gap-2')}>
      {lead}
      <FlagIcon className="size-3.5 shrink-0 text-muted-foreground" />
      {adding && onAdd ? (
        <Input
          autoFocus
          value={title}
          maxLength={300}
          placeholder="Neue Aufgabe …"
          aria-label={`Neue Aufgabe in „${milestone?.name ?? 'Ohne Meilenstein'}“`}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => {
            if (!title.trim()) setAdding(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              setTitle('');
              setAdding(false);
            }
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            const text = title.trim();
            if (!text) return;
            setTitle('');
            onAdd(text);
          }}
          className="min-w-0 flex-1"
        />
      ) : naming && milestone ? (
        <Input
          autoFocus
          value={name}
          maxLength={MAX_MILESTONE_NAME}
          aria-label="Name des Meilensteins"
          onChange={(event) => setName(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') {
              setName(milestone.name);
              setNaming(false);
            }
          }}
          className="min-w-0 flex-1"
        />
      ) : (
        <InlineButton
          onDoubleClick={milestone?.canEdit ? startNaming : undefined}
          onPress={onFold}
          title={milestone?.canEdit ? 'Doppelklick: umbenennen' : undefined}
          className="flex h-full min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium text-foreground"
          style={{ textDecoration: 'none' }}
        >
          <span className="truncate">{milestone?.name ?? 'Ohne Meilenstein'}</span>
          <span className="font-mono text-muted-foreground tabular-nums">{count}</span>
        </InlineButton>
      )}
      {milestone?.canEdit && (
        <ActionMenu
          label="Mehr zum Meilenstein"
          triggerSize="icon-xs"
          triggerClassName="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
          actions={[
            { label: 'Umbenennen', icon: <NotePencilIcon />, onSelect: startNaming },
            ...(milestone.dueOn
              ? [
                  {
                    label: 'Datum entfernen',
                    icon: <CalendarBlankIcon />,
                    onSelect: () =>
                      rename.mutate(
                        { id: milestone.id, change: { dueOn: null } },
                        { onError: (error) => ui.notify(error.message, 'danger') },
                      ),
                  },
                ]
              : []),
            {
              label: 'Löschen',
              icon: <TrashIcon />,
              tone: 'danger' as const,
              onSelect: () => setDeleting(true),
            },
          ]}
        />
      )}
      <Button
        aria-label={folded ? 'Aufklappen' : 'Zuklappen'}
        size="icon-xs"
        onPress={onFold}
        variant="ghost"
        title={folded ? 'Aufklappen' : 'Zuklappen'}
      >
        <CaretRightIcon className={cn('text-muted-foreground', !folded && 'rotate-90')} />
      </Button>
      {onAdd && !adding && (
        <Button
          aria-label={`Neue Aufgabe in „${milestone?.name ?? 'Ohne Meilenstein'}“`}
          size="icon-xs"
          onPress={startAdding}
          variant="ghost"
          title={`Neue Aufgabe in „${milestone?.name ?? 'Ohne Meilenstein'}“`}
          className="shrink-0"
        >
          <PlusIcon />
        </Button>
      )}
      {deleting && milestone && (
        <ConfirmDialog
          onClose={() => setDeleting(false)}
          title={`„${milestone.name}“ löschen?`}
          description="Seine Aufgaben bleiben, nur ohne Meilenstein."
          confirmLabel="Löschen"
          confirmIcon={TrashIcon}
          onConfirm={() => {
            setDeleting(false);
            remove
              .mutateAsync(milestone.id)
              .catch((error: Error) => ui.notify(error.message, 'danger'));
          }}
        />
      )}
    </div>
  );
}

/**
 * The line over the milestones, as „Neuer Bereich“ is among the areas: pressed, its name is typed where it
 * stands; Enter makes it – the place's, without a date yet – and stays for the next one.
 */
function NewMilestone({ areaId, projectId }: { areaId: string | null; projectId: string | null }) {
  const ui = useCloud();
  const create = useCreateMilestone(ui.workspace.id);
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState('');
  const close = () => {
    setName('');
    setTyping(false);
  };
  if (!typing)
    return (
      <Button
        variant="ghost"
        onPress={() => setTyping(true)}
        // No clear edge: its marks level with the groups' under it.
        className="w-full justify-start gap-2 border-0 text-muted-foreground"
      >
        <FlagIcon className="size-3.5" />
        <span className="min-w-0 flex-1 truncate text-left">Neuer Meilenstein</span>
        <PlusIcon className="size-3" />
      </Button>
    );
  return (
    <InputGroup>
      <InputGroupAddon>
        <FlagIcon className="size-3.5" />
      </InputGroupAddon>
      <InputGroupInput
        autoFocus
        value={name}
        maxLength={MAX_MILESTONE_NAME}
        placeholder="Neuer Meilenstein …"
        aria-label="Neuer Meilenstein"
        onChange={(event) => setName(event.target.value)}
        onBlur={() => {
          if (!name.trim()) close();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            close();
          }
          if (event.key !== 'Enter' || event.nativeEvent.isComposing || !name.trim()) return;
          const text = name.trim();
          setName('');
          create.mutate(
            { name: text, areaId, projectId },
            { onError: (error) => ui.notify(error.message, 'danger') },
          );
        }}
      />
    </InputGroup>
  );
}
