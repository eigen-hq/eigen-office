import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  inInbox,
  isOpenTodo,
  markdownToRich,
  waitsFor,
  type Attachment,
  type Author,
  type Todo,
  type TodoChange,
  type TodoSource,
} from '@slider/shared';
import {
  ArrowElbowLeftUpIcon,
  ArrowSquareOutIcon,
  ChatCircleIcon,
  CheckIcon,
  EnvelopeSimpleIcon,
  HashIcon,
  ListChecksIcon,
  PencilSimpleLineIcon,
  ProhibitIcon,
  TicketIcon,
  TrashIcon,
  XCircleIcon,
} from '@phosphor-icons/react';
import {
  useCloudAgents,
  todoNumber,
  useCreateTodo,
  useOpenChatDirect,
  useTodoActivity,
  useTodos,
} from '@/lib/api';
import { closeOnFieldEscape } from '@/lib/dom';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { AiWords, WebTextarea } from '@/lib/links';
import {
  PAGE_ROW_INSET,
  pageRowClass,
  pageRowsClass,
  rowHeightClass,
  rowMarkClass,
  rowMinHeightClass,
} from '@/lib/page-row';
import { CLOUD_THREAD_PARAM, CLOUD_TODO_PARAM, routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { useEscapeToClose } from '@/hooks/use-escape-to-close';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PanelPresence, TabSlide } from '@/components/motion';
import {
  PanelBody,
  PanelFoot,
  PanelHead,
  PanelMarked,
  PanelMarks,
  PanelSection,
  PanelTabs,
  PanelTitleInput,
  PanelTool,
} from '@/components/panel';
import { SidePanel } from '@/components/side-panel';
import { Button } from '@/components/ui/button';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import { Input } from '@/components/ui/input';
import { Link } from '@/components/ui/link';
import { UserAvatar } from '@/components/user-avatar';
import {
  AttachButton,
  AttachmentChips,
  SentAttachments,
  useAttachments,
} from '@/features/attachments';
import { useChatOrNull } from '@/features/chat';
import { canUseAgents } from '@/features/workspaces';
import { useCloud } from '../../hooks/useCloud';
import { AgentAvatar } from '../AgentAvatar';
import { RichText } from '../chat/rich-text';
import {
  agentsFor,
  BlockedByPicker,
  DuePicker,
  MilestonePicker,
  PickerButton,
  PickerLook,
  PlacePicker,
  PriorityPicker,
  ProjectPicker,
  StartPicker,
  StatusPicker,
  useChange,
  useShownTodo,
  WhoPicker,
} from './TodoList';
import { DeleteTodosDialog } from './TodoActions';
import { SubtaskProgress, subtasksOf, takesSubtasks } from './TodoSubtasks';
import { TodoThread } from './TodoThread';
import {
  todoDraftListed,
  todoDraftOpened,
  typeTodoTitle,
  useNewTodo,
  useTodoDraft,
} from './useNewTodo';
import { useTodoTriage } from './useTodoTriage';
import { locale, t } from '@/lib/i18n';

type Tab = 'details' | 'activity';

/**
 * A to-do in the side panel beside the page, as a file's details (`Preview`): its title typed in the
 * head, under „Details“ what is set for it, its words and its sub-tasks, under „Aktivität“ what
 * happened and was said. Esc or ✕ closes it; the list stays where it was.
 */
export function TodoPanel() {
  const ui = useCloud();
  const shown = useShownTodo();
  // A new one: a draft here until it has a title (`useNewTodo`).
  const { draft, opening } = useTodoDraft();
  const { leave } = useNewTodo();
  const id = opening && draft ? draft.id : shown.id;
  const todos = useTodos(ui.workspace.id, null, id !== null);
  const listed = todos.data?.find((each) => each.id === id) ?? null;
  const drafted = !listed && draft?.id === id && draft.workspaceId === ui.workspace.id;
  const todo = listed ?? (drafted ? draft : null);
  // It slides in with it, as a file with its details: nothing pops in on the way. Failed once it is
  // not waited for: what the panel shows asks again as it comes, and it went and came without end.
  const activity = useTodoActivity(ui.workspace.id, todo && todo.number > 0 ? todo.id : null);
  const change = useChange(todo);
  // Kept from one to-do to the next, as a file's.
  const [tab, setTab] = useState<Tab>('details');
  // It stood here as a draft: made, it goes on standing.
  const [stood, setStood] = useState<string | null>(null);
  if (drafted && stood !== id) {
    setStood(id);
    setTab('details');
  }
  const waits = activity.isLoading && activity.errorUpdateCount === 0 && stood !== id;
  const missing = id !== null && todos.data !== undefined && !todo;
  useEffect(() => {
    if (opening && draft?.id === shown.id) todoDraftOpened();
  }, [opening, draft?.id, shown.id]);
  const isListed = !!listed && draft?.id === listed.id;
  useEffect(() => {
    if (isListed) todoDraftListed();
  }, [isListed]);
  useEffect(() => {
    const left = shown.id;
    return left ? () => leave(left) : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once another one, or none, is shown
  }, [shown.id]);
  useEffect(() => {
    // Deleted (here or by someone else) or never seen: nothing to show.
    if (missing) shown.close(null, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once it is gone
  }, [missing]);
  useEscapeToClose(!!id, () => shown.close(null));
  if (!id || !todo || waits) return <PanelPresence loading={!!id && (todos.isPending || waits)} />;
  return (
    <PanelPresence>
      <SidePanel
        aria-label={
          drafted
            ? t('Neue Aufgabe')
            : t('Aufgabe {{todoNumber}}', { todoNumber: todoNumber(todo) || todo.title })
        }
        onClose={() => shown.close(null)}
      >
        <TodoDetail
          key={todo.id}
          todo={todo}
          draft={drafted}
          tab={tab}
          onTab={setTab}
          onChange={change}
          onClose={() => shown.close(null)}
        />
      </SidePanel>
    </PanelPresence>
  );
}

function TodoDetail({
  todo,
  draft,
  tab,
  onTab,
  onChange,
  onClose,
}: {
  todo: Todo;
  /** Not made yet (`useNewTodo`): it is with its title. */
  draft: boolean;
  tab: Tab;
  onTab: (tab: Tab) => void;
  onChange: (change: TodoChange, files?: Attachment[]) => void;
  onClose: () => void;
}) {
  const ui = useCloud();
  const { make, drop } = useNewTodo();
  const said = (
    useTodoActivity(ui.workspace.id, todo.number > 0 ? todo.id : null).data ?? []
  ).filter((each) => each.kind === 'comment').length;
  const [title, setTitle] = useState(todo.title);
  const [words, setWords] = useState(todo.description);
  // Changed elsewhere (live, an agent): the fields follow.
  const [seen, setSeen] = useState(todo);
  if (seen !== todo) {
    setSeen(todo);
    if (seen.title !== todo.title) setTitle(todo.title);
    if (seen.description !== todo.description) setWords(todo.description);
  }
  // A new one's title takes the focus as it comes: within the press, else a phone keeps its keyboard.
  const titleRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (draft) titleRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it comes
  }, []);
  // Its row says it as it is typed.
  useEffect(() => () => typeTodoTitle(todo.id, null), [todo.id]);
  const saveTitle = () => {
    if (draft) return make();
    typeTodoTitle(todo.id, null);
    const text = title.trim();
    if (!text) setTitle(todo.title);
    else if (text !== todo.title) onChange({ title: text });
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
  const jumps = useTodoJumps(todo);
  const [deleting, setDeleting] = useState(false);
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(event) => closeOnFieldEscape(event, onClose)}
    >
      <PanelHead
        title={todo.title}
        typed={
          todo.canEdit ? (
            <PanelTitleInput
              ref={titleRef}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                typeTodoTitle(todo.id, event.target.value);
              }}
              onBlur={saveTitle}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                event.currentTarget.blur();
              }}
              maxLength={300}
              placeholder={t('Neue Aufgabe')}
              aria-label={t('Titel')}
            />
          ) : undefined
        }
        closeLabel={t('Aufgabe schließen (Esc)')}
        onClose={onClose}
      />
      <PanelTabs
        label={t('Zur Aufgabe')}
        segments={[
          { value: 'details', label: t('Details') },
          ...(draft
            ? []
            : [
                {
                  value: 'activity' as const,
                  label: t('Aktivität'),
                  ...(said > 0 && { count: said }),
                },
              ]),
        ]}
        value={tab}
        onChange={onTab}
      />
      <TabSlide fill tab={{ of: 'todo', at: [tab === 'details' ? 0 : 1] }}>
        {tab === 'details' ? (
          <PanelBody>
            <TriageQuestion todo={todo} />
            <Facts todo={todo} onChange={onChange} />
            <PanelSection title={t('Beschreibung')}>
              <WebTextarea
                value={words}
                readOnly={!todo.canEdit}
                onChange={(event) => setWords(event.target.value)}
                onBlur={() => {
                  if (words !== todo.description) onChange({ description: words });
                }}
                onPaste={attach.onPaste}
                placeholder={
                  todo.canEdit ? t('Beschreibung hinzufügen …') : t('Keine Beschreibung')
                }
                aria-label={t('Beschreibung')}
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
              <SentAttachments
                attachments={todo.attachments}
                onDelete={todo.canEdit ? setDeletingFile : undefined}
              />
              <AttachmentChips files={attach} />
            </PanelSection>
            <Subtasks todo={todo} draft={draft} />
          </PanelBody>
        ) : (
          <TodoThread todo={todo} onClose={onClose} />
        )}
      </TabSlide>
      {(todo.canEdit || jumps.length > 0) && (
        <PanelFoot>
          {/* The clip puts files to its words: not under the field of a comment. */}
          {tab === 'details' && <AttachButton files={attach} size="icon" />}
          {jumps.map((jump) => (
            <PanelTool key={jump.label} label={jump.label} onPress={jump.go}>
              {jump.icon}
            </PanelTool>
          ))}
          {todo.canEdit && (
            <PanelTool
              label={t('Löschen')}
              apart
              onPress={() => {
                if (!draft) return setDeleting(true);
                drop();
                onClose();
              }}
            >
              <TrashIcon />
            </PanelTool>
          )}
        </PanelFoot>
      )}
      {deletingFile && (
        <ConfirmDialog
          title={t('„{{name}}“ löschen?', { name: deletingFile.name })}
          description={t('Die Datei geht von der Aufgabe und wird gelöscht.')}
          confirmLabel={t('Löschen')}
          onClose={() => setDeletingFile(null)}
          onConfirm={() => {
            const gone = deletingFile;
            setDeletingFile(null);
            setFiles((todo.attachments ?? []).filter((one) => one.id !== gone.id));
          }}
        />
      )}
      {deleting && <DeleteTodosDialog todos={[todo]} onClose={() => setDeleting(false)} />}
    </div>
  );
}

/** A fact's mark: quieter than what it stands for. */
const MARK = 'size-4 text-muted-foreground';

const SOURCE_CLASS = cn('mr-2 flex min-w-0 items-center gap-1.5', rowHeightClass);

/**
 * The message it was made of, opened where it stands – while one still sees its conversation. The
 * panel stays beside it (`useKeptPanel`), in the conversation itself too; a thread takes its place
 * and leads back to it (`state.todo`).
 */
function MessageSource({
  source,
  todoId,
}: {
  source: Extract<TodoSource, { kind: 'message' }>;
  todoId: string;
}) {
  const chat = useChatOrNull();
  const channel = chat?.channel(source.channelId);
  if (!chat || !channel) return <span>{t('Aus einer Nachricht')}</span>;
  const beside = source.threadId
    ? `${CLOUD_THREAD_PARAM}=${encodeURIComponent(source.threadId)}`
    : `${CLOUD_TODO_PARAM}=${encodeURIComponent(todoId)}`;
  return (
    <Link
      href={`${chat.pathOf(channel)}?${beside}`}
      routerOptions={{ state: { message: source.messageId, todo: todoId } }}
      className={SOURCE_CLASS}
    >
      {t('Aus einer Nachricht')}
    </Link>
  );
}

/** What is set for it, two to a row, and where it comes from. */
function Facts({ todo, onChange }: { todo: Todo; onChange: (change: TodoChange) => void }) {
  const ui = useCloud();
  const shown = useShownTodo();
  const todos = useTodos(ui.workspace.id, null).data ?? [];
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  // A row for the agent where one may give it one, or one is given it.
  const agentShown =
    !!todo.assigneeAgent ||
    (todo.canEdit && (canUseAgents(ui.workspace) || agentsFor(todo, agents).length > 0));
  const parent = todo.parentId ? todos.find((each) => each.id === todo.parentId) : undefined;
  const waiting = todos.filter((each) => each.blockedBy.includes(todo.id));
  const open = (each: Todo, words: string) => (
    <PickerButton
      key={each.id}
      label={t('Aufgabe {{todoNumber}} {{title}} öffnen', {
        todoNumber: todoNumber(each),
        title: each.title,
      })}
      onPress={() => shown.close(each.id, true)}
    >
      <span className="truncate">{words}</span>
    </PickerButton>
  );
  const author = todo.createdBy?.name;
  const maker = todo.agent
    ? `${todo.agent.title}${author ? t(' für {{author}}', { author }) : ''}`
    : (author ?? t('Unbekannt'));
  return (
    <PickerLook value="value">
      <PanelMarks>
        {parent && (
          <PanelMarked label={t('Gehört zu')} mark={<ArrowElbowLeftUpIcon className={MARK} />} wide>
            {open(parent, `#${parent.number} ${parent.title}`)}
          </PanelMarked>
        )}
        <PanelMarked label={t('Status')}>
          <StatusPicker todo={todo} onChange={onChange} labelled />
        </PanelMarked>
        <PanelMarked label={t('Priorität')}>
          <PriorityPicker todo={todo} onChange={onChange} />
        </PanelMarked>
        <PanelMarked label={t('Zuständig')} wide={!agentShown}>
          <WhoPicker todo={todo} onChange={onChange} part="person" />
        </PanelMarked>
        {agentShown && (
          <PanelMarked label={t('Agent')}>
            <WhoPicker todo={todo} onChange={onChange} part="agent" />
          </PanelMarked>
        )}
        {/* From – to, over the whole row: each in its column. */}
        <PanelMarked label={t('Beginn')}>
          <StartPicker todo={todo} onChange={onChange} />
        </PanelMarked>
        <PanelMarked label={t('Fällig')}>
          <DuePicker todo={todo} onChange={onChange} />
        </PanelMarked>
        <PanelMarked label={t('Ort')}>
          <PlacePicker todo={todo} onChange={onChange} />
        </PanelMarked>
        <PanelMarked label={t('Projekt')}>
          <ProjectPicker todo={todo} onChange={onChange} />
        </PanelMarked>
        <PanelMarked label={t('Meilenstein')}>
          <MilestonePicker todo={todo} onChange={onChange} />
        </PanelMarked>
        <PanelMarked label={t('Wartet auf')}>
          <BlockedByPicker todo={todo} onChange={onChange} />
        </PanelMarked>
        {waiting.length > 0 && (
          <PanelMarked label={t('Blockiert')} mark={<ProhibitIcon className={MARK} />} wide>
            <span>{t('Blockiert')}</span>
            {waiting.map((each) =>
              open(
                each,
                waiting.length === 1 ? `#${each.number} ${each.title}` : `#${each.number}`,
              ),
            )}
          </PanelMarked>
        )}
        {todo.source && (
          <PanelMarked
            label={t('Quelle')}
            mark={
              todo.source.kind === 'mail' ? (
                <EnvelopeSimpleIcon className={MARK} />
              ) : (
                <ChatCircleIcon className={MARK} />
              )
            }
            wide
          >
            {todo.source.kind === 'mail' && (
              <Link
                href={`${routes.cloudMail(ui.workspace.id)}/${todo.source.threadId}`}
                className={SOURCE_CLASS}
              >
                {t('Aus einer Mail')}
              </Link>
            )}
            {todo.source.kind === 'message' && (
              <MessageSource source={todo.source} todoId={todo.id} />
            )}
            {todo.source.kind === 'mail' && todo.source.url && (
              <Link
                href={todo.source.url}
                target="_blank"
                rel="noreferrer noopener"
                className={SOURCE_CLASS}
              >
                <ArrowSquareOutIcon className="size-4 shrink-0" />
                <span className="truncate">{todo.source.label ?? t('Öffnen')}</span>
              </Link>
            )}
          </PanelMarked>
        )}
        <PanelMarked label={t('Angelegt von')} mark={<PencilSimpleLineIcon className={MARK} />}>
          <span className="truncate" title={formatDateTime(todo.createdAt)}>
            {maker} | {formatRelativeTime(todo.createdAt)}
          </span>
        </PanelMarked>
        {/* There from the start: the panel does not grow under the pointer as a new one is made. */}
        <PanelMarked label={t('Nummer')} mark={<HashIcon className={MARK} />}>
          {todo.number > 0 ? todo.number : t('Noch keine Nummer')}
        </PanelMarked>
      </PanelMarks>
    </PickerLook>
  );
}

/**
 * First in its details while it waits in the „Eingang“: who made it – or who declined it and why –,
 * and to take it in or decline it, as Linear's triage. In another's: only that it does.
 */
function TriageQuestion({ todo }: { todo: Todo }) {
  const ui = useCloud();
  const triage = useTodoTriage();
  const returned = useReturned(todo);
  if (!inInbox(todo, ui.userId)) return triage.dialog;
  const waiting = waitsFor(todo, ui.userId);
  const maker = todo.agent?.title ?? todo.createdBy?.name;
  return (
    <section aria-label={t('Eingang')} className={pageRowsClass}>
      <div className={cn('flex gap-3 text-sm text-foreground', rowMinHeightClass, PAGE_ROW_INSET)}>
        <span className={rowMarkClass}>
          <TicketIcon className="size-5 text-accent-violet" />
        </span>
        <p className="min-w-0 flex-1 self-center wrap-anywhere whitespace-pre-line">
          {!waiting
            ? t('Wartet im Eingang von {{map}}.', {
                map: new Intl.ListFormat(locale).format(todo.assignees.map((each) => each.name)),
              })
            : (returned ??
              t('Neu im Eingang{{value}}.', {
                value: maker ? t(', angelegt von {{maker}}', { maker }) : '',
              }))}
        </p>
      </div>
      {waiting && todo.canEdit && (
        <div className={cn('flex items-center gap-2', rowHeightClass, PAGE_ROW_INSET)}>
          <Button onPress={() => triage.accept([todo])}>
            <CheckIcon data-icon="inline-start" />
            {t('Annehmen')}
          </Button>
          <Button variant="secondary" onPress={() => triage.decline([todo])}>
            <XCircleIcon data-icon="inline-start" />
            {t('Ablehnen')}
          </Button>
        </div>
      )}
      {triage.dialog}
    </section>
  );
}

/** Given back to one: by whom and why, from its thread. */
function useReturned(todo: Todo) {
  const ui = useCloud();
  const thread = useTodoActivity(ui.workspace.id, todo.number > 0 ? todo.id : null).data ?? [];
  const at = thread.findLastIndex((each) => each.kind === 'event' && each.field === 'triage');
  const event = thread[at];
  if (event?.kind !== 'event' || event.to !== 'returned' || todo.createdBy?.id !== ui.userId)
    return null;
  const said = thread[at + 1];
  const why = said?.kind === 'comment' && said.author?.id === event.actor?.id ? said.body : null;
  return t('Abgelehnt von {{title}}{{value}}', {
    title: event.agent?.title ?? event.actor?.name ?? t('jemandem'),
    value: why ? `: „${why}“` : '.',
  });
}

/**
 * Its sub-tasks, as Linear's sub-issues: how far they are, each opened by a click, a new one typed in
 * under them. A sub-task has its own in turn, down to the lowest level (`takesSubtasks`); the one it
 * belongs to is among its rows.
 */
function Subtasks({ todo, draft }: { todo: Todo; draft: boolean }) {
  const ui = useCloud();
  const todos = useTodos(ui.workspace.id, null).data ?? [];
  const create = useCreateTodo(ui.workspace.id);
  const shown = useShownTodo();
  const children = subtasksOf(todos, todo.id);
  const canAdd = todo.canEdit && takesSubtasks(todos, todo);
  if (children.length === 0 && !canAdd) return null;
  const done = children.filter((each) => !isOpenTodo(each.status)).length;
  return (
    <PanelSection
      title={t('Unteraufgaben')}
      count={children.length > 0 ? `${done}/${children.length}` : undefined}
    >
      {children.length > 0 && (
        <GridList
          aria-label={t('Unteraufgaben')}
          className={pageRowsClass}
          onAction={(key) => shown.close(String(key), true)}
        >
          {children.map((child) => (
            <SubtaskRow key={child.id} todo={child} />
          ))}
        </GridList>
      )}
      {canAdd && (
        <NewSubtask
          // Of one that is: leaving the title for it makes that one.
          isDisabled={draft && !todo.title.trim()}
          onAdd={(title) =>
            create.mutate(
              {
                title,
                areaId: todo.areaId,
                projectId: todo.project?.id ?? null,
                parentId: todo.id,
              },
              { onError: (error) => ui.notify(error.message, 'danger') },
            )
          }
        />
      )}
    </PanelSection>
  );
}

/**
 * A new one typed where it goes, a row as the description's: Enter puts it in and stays for the
 * next one, leaving it puts it in too.
 */
function NewSubtask({
  isDisabled,
  onAdd,
}: {
  isDisabled: boolean;
  onAdd: (title: string) => void;
}) {
  const [title, setTitle] = useState('');
  const add = () => {
    const text = title.trim();
    setTitle('');
    if (text) onAdd(text);
  };
  // Under the list, not in it: a field among the items would lose its keys to the list.
  return (
    <Input
      value={title}
      maxLength={300}
      disabled={isDisabled}
      placeholder={t('Unteraufgabe hinzufügen …')}
      aria-label={t('Unteraufgabe hinzufügen')}
      onChange={(event) => setTitle(event.target.value)}
      onBlur={add}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) add();
      }}
    />
  );
}

function SubtaskRow({ todo }: { todo: Todo }) {
  const change = useChange(todo);
  return (
    <GridListItem id={todo.id} textValue={todo.title} className={cn(pageRowClass, 'flex gap-3')}>
      <span {...itemControlProps} className={rowMarkClass}>
        <StatusPicker todo={todo} onChange={change} />
      </span>
      <span
        className={cn(
          'min-w-0 flex-1 truncate text-sm',
          isOpenTodo(todo.status)
            ? 'text-foreground'
            : 'text-muted-foreground line-through decoration-muted-foreground',
        )}
      >
        {todo.title}
      </span>
      <SubtaskProgress todo={todo} />
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">#{todo.number}</span>
    </GridListItem>
  );
}

/**
 * On to the to-dos' page and to the chat with whoever works on it – the agent given it, each person
 * (not oneself). The panel stays open where one lands (`?aufgabe=` goes along); a way to where one
 * already is is not offered.
 */
function useTodoJumps(todo: Todo): { label: string; icon: ReactNode; go: () => void }[] {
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
  const people = chatUi ? todo.assignees.filter((each) => each.id !== ui.userId) : [];
  const directPath = (person: Author) => {
    const direct = chatUi?.home?.direct.find((each) => each.person?.id === person.id);
    return direct && chatUi ? chatUi.pathOf(direct) : null;
  };
  const chatWith = (person: Author) => {
    if (!chatUi || openDirect.isPending) return;
    const path = directPath(person);
    if (path) return go(path);
    openDirect.mutate(person.id, {
      onSuccess: (channel) => go(chatUi.pathOf(channel)),
      onError: (error) => ui.notify(error.message, 'danger'),
    });
  };
  return [
    ...(todosPaths.includes(pathname)
      ? []
      : [
          {
            label: t('Zu den Aufgaben'),
            icon: <ListChecksIcon />,
            go: () => go(routes.cloudTodos(ui.workspace.id)),
          },
        ]),
    ...(agent && agentPath && !pathname.startsWith(agentPath)
      ? [
          {
            label: t('Chat mit {{title}}', { title: agent.title }),
            icon: <AgentAvatar id={agent.id} />,
            go: () => go(agentPath),
          },
        ]
      : []),
    ...people
      .filter((person) => pathname !== directPath(person))
      .map((person) => ({
        label: t('Chat mit {{name}}', { name: person.name }),
        icon: <UserAvatar author={person} size="sm" />,
        go: () => chatWith(person),
      })),
  ];
}
