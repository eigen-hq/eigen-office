import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  aiInSentence,
  aiNameOf,
  markdownToRich,
  type SurfaceBlock,
  type SurfaceLinkKind,
} from '@slider/shared';
import { RichText } from '@/features/viewer';
import { WorkspaceViews } from '@/features/workspaces';
import { askSurface } from '@/lib/api/surface';
import { isTextTarget } from '@/lib/dom';
import { routes } from '@/lib/routes';
import { cn, Icon, IconButton, SegmentedControl, Spinner, type IconName } from '@/ui';
import { AgentComposer } from './components/AgentComposer';
import { CloudPage } from './components/CloudPage';
import { MyTodos } from './components/todos/TodoList';
import { FrameContext, HomePageContext, Nothing } from './home/frame';
import { WIDGET_INFO, WIDGET_VIEWS } from './home/widgets';
import { useCloud } from './hooks/useCloud';
import { useAiSurfaces } from './lib/ai-surface';

/**
 * The AI's surface (prototype) – Cloud's tab under the AI's name. No chat: one surface the AI
 * arranges for what one does now. What is typed in the field on top changes the surface where it
 * stands (`lib/ai-surface.ts` keeps it, with a step back for each change); what is to be read
 * stands on it as a text block. A click picks a block whole (as on a page): what is typed next is
 * about it; Esc lets it go, ⌫ takes it off. ⌘Z takes the last change back.
 */
export function Component() {
  const ui = useCloud();
  const { workspace } = ui;
  const surfaces = useAiSurfaces(workspace.id, ui.userId);
  const { open } = surfaces;
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What the AI does now – or, once done, the line it ended with. */
  const [status, setStatus] = useState<{ doing: string | null; said: string }>({
    doing: null,
    said: '',
  });
  const running = useRef<AbortController | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => () => running.current?.abort(), []);
  const name = aiNameOf(workspace.aiName);
  const pickedBlock = open.surface.blocks.find((block) => block.id === picked) ?? null;

  const remove = (id: string) => {
    surfaces.put(open.id, {
      ...open.surface,
      blocks: open.surface.blocks.filter((block) => block.id !== id),
    });
    setPicked(null);
  };

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || isTextTarget(event.target)) return;
    if (document.querySelector('dialog[open], [role="menu"]')) return;
    if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
      if (surfaces.undo(open.id)) event.preventDefault();
      return;
    }
    // The pick's keys only on the surface: not in a panel beside it (its own ⌫ and Esc).
    const on = event.target === document.body || grid.current?.contains(event.target as Node);
    if (!picked || !on) return;
    // Not taken: a panel beside the page closes with the same Esc (docs/do-not-break.md).
    if (event.key === 'Escape') setPicked(null);
    else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      remove(picked);
    }
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const send = async (text: string): Promise<boolean> => {
    const id = open.id;
    const controller = new AbortController();
    running.current?.abort();
    running.current = controller;
    setBusy(true);
    setStatus({ doing: 'Denkt nach', said: '' });
    let said = '';
    // Failed with nothing set: the request stays in the field, to send again.
    let set = false;
    let failed = false;
    try {
      await askSurface(
        workspace.id,
        { text, surface: open.surface, focus: picked },
        (event) => {
          if (event.type === 'surface') {
            set = true;
            surfaces.put(id, event.surface);
            setPicked((now) =>
              now && event.surface.blocks.some((block) => block.id === now) ? now : null,
            );
          } else if (event.type === 'reading') setStatus({ doing: event.label, said });
          else if (event.type === 'text') {
            said += event.text;
            setStatus((now) => ({ ...now, said }));
          } else if (event.type === 'error') {
            failed = true;
            ui.notify(event.message, 'danger');
          }
        },
        controller.signal,
      );
      return set || !failed;
    } catch (error) {
      ui.notify((error as Error).message, 'danger');
      return false;
    } finally {
      if (running.current === controller) {
        running.current = null;
        setBusy(false);
        setStatus({ doing: null, said: said.trim() });
      }
    }
  };

  return (
    <CloudPage
      docTitle={name}
      title={<WorkspaceViews workspaceId={workspace.id} current="ai" app="cloud" />}
      crumbs={[{ label: name }]}
      nodes={[]}
      target={{ name: 'Meine Dateien' }}
    >
      {() => (
        <div className="flex min-w-0 flex-col gap-4 pb-16">
          <div className="flex flex-col gap-2">
            <AgentComposer
              top
              placeholder={
                pickedBlock
                  ? `Zu „${blockLabel(pickedBlock)}“ fragen …`
                  : `Woran willst du arbeiten? ${aiInSentence(workspace.aiName, true)} stellt es hier zusammen.`
              }
              busy={busy}
              onSend={(text) => send(text)}
              {...(busy ? { working: true, onStop: () => running.current?.abort() } : {})}
            />
            <StatusLine busy={busy} doing={status.doing} said={status.said} />
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <SegmentedControl
              label="Flächen"
              size="sm"
              value={open.id}
              onChange={(id) => {
                surfaces.pick(id);
                setPicked(null);
              }}
              segments={surfaces.kept.surfaces.slice(0, 6).map((each) => ({
                value: each.id,
                label: each.surface.title || 'Fläche',
              }))}
            />
            <IconButton icon="add" label="Neue Fläche" onClick={() => surfaces.create()} />
            <span className="flex-1" />
            {open.past.length > 0 && (
              <IconButton
                icon="undo"
                label="Rückgängig"
                title="Rückgängig (⌘Z)"
                onClick={() => surfaces.undo(open.id)}
              />
            )}
          </div>
          <div
            ref={grid}
            className="grid grid-cols-12 items-start gap-4"
            onClick={(event) => {
              // A click beside the blocks lets the picked one go.
              if (event.target === event.currentTarget) setPicked(null);
            }}
          >
            {open.surface.blocks.map((block) => (
              <BlockFrame
                key={block.id}
                block={block}
                picked={picked === block.id}
                onPick={() => setPicked(block.id)}
                onRemove={() => remove(block.id)}
              />
            ))}
          </div>
        </div>
      )}
    </CloudPage>
  );
}

/** What the AI does now (with its spinner), or the line it ended with – quiet, not a chat. */
function StatusLine({ busy, doing, said }: { busy: boolean; doing: string | null; said: string }) {
  const line = busy ? (said.trim() ? lastLine(said) : doing) : said;
  if (!line) return null;
  return (
    <p
      className="flex min-w-0 items-center gap-2 px-1 text-caption text-fg-subtle"
      aria-live="polite"
    >
      {busy && <Spinner size="sm" />}
      <span className="min-w-0 truncate">{line}</span>
    </p>
  );
}

const lastLine = (text: string) => text.trim().split('\n').pop() ?? '';

const WIDTH: Record<SurfaceBlock['w'], string> = {
  4: 'col-span-12 md:col-span-4',
  6: 'col-span-12 md:col-span-6',
  8: 'col-span-12 md:col-span-8',
  12: 'col-span-12',
};

/** A block's name – its heading, else its kind's. */
function blockLabel(block: SurfaceBlock): string {
  if (block.title) return block.title;
  switch (block.kind) {
    case 'text':
      return (
        block.markdown
          .replace(/[#*_`>]/g, '')
          .trim()
          .split('\n')[0]
          ?.slice(0, 40) || 'Text'
      );
    case 'todos':
      return 'Aufgaben';
    case 'links':
      return 'Links';
    case 'widget':
      return WIDGET_INFO[block.widget].label;
  }
}

/**
 * A block on the surface: a box picked whole by a click on it (not on what is in it – a link, a
 * to-do), with its ✕ at its corner while pointed at or picked: „Löschen“ for the AI's text,
 * „Entfernen“ for what lives elsewhere (it stays there).
 */
function BlockFrame({
  block,
  picked,
  onPick,
  onRemove,
}: {
  block: SurfaceBlock;
  picked: boolean;
  onPick: () => void;
  onRemove: () => void;
}) {
  return (
    <section
      aria-label={blockLabel(block)}
      onClick={(event) => {
        // What is in the block acts for itself; a click on the box itself picks it.
        if ((event.target as Element).closest('a, button, input, textarea, [role="checkbox"]'))
          return;
        onPick();
      }}
      className={cn(
        WIDTH[block.w],
        'group/block glass relative flex min-w-0 flex-col rounded-panel p-4 transition-shadow',
        picked ? 'ring-2 ring-focus' : 'cursor-pointer',
      )}
    >
      <BlockBody block={block} />
      <div
        className={cn(
          'absolute top-2 right-2',
          picked
            ? 'opacity-100'
            : 'opacity-0 group-hover/block:opacity-100 focus-within:opacity-100',
        )}
      >
        <IconButton
          icon="close"
          label={block.kind === 'text' ? 'Löschen' : 'Entfernen'}
          onClick={onRemove}
        />
      </div>
    </section>
  );
}

function Heading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex shrink-0 items-baseline justify-between gap-3 pr-8 pb-2">
      <h2 className="min-w-0 truncate text-base font-semibold text-fg">{children}</h2>
      {action}
    </div>
  );
}

function BlockBody({ block }: { block: SurfaceBlock }) {
  switch (block.kind) {
    case 'text':
      return <TextBlock title={block.title} markdown={block.markdown} />;
    case 'todos':
      return <TodosBlock block={block} />;
    case 'links':
      return <LinksBlock block={block} />;
    case 'widget':
      return <WidgetBlock block={block} />;
  }
}

function TextBlock({ title, markdown }: { title?: string | undefined; markdown: string }) {
  const rich = useMemo(() => (markdown.trim() ? markdownToRich(markdown) : null), [markdown]);
  return (
    <>
      {title && <Heading>{title}</Heading>}
      {rich && (
        <RichText
          rich={rich}
          className="flex flex-col gap-2 pr-6 text-body leading-[1.5] break-words text-fg [&_li+li]:mt-1"
        />
      )}
    </>
  );
}

function TodosBlock({ block }: { block: Extract<SurfaceBlock, { kind: 'todos' }> }) {
  const { areaId, projectId } = block;
  return (
    <MyTodos
      shown={8}
      head={(link) => <Heading action={link}>{block.title || 'Aufgaben'}</Heading>}
      empty={<Nothing>Keine offenen Aufgaben.</Nothing>}
      {...(areaId
        ? {
            where: (todo) =>
              todo.areaId === areaId &&
              (projectId === undefined || (todo.project?.id ?? null) === projectId),
          }
        : {})}
    />
  );
}

const LINK_ICON: Record<SurfaceLinkKind, IconName> = {
  file: 'insertDriveFile',
  folder: 'folder',
  presentation: 'slideshow',
  area: 'workspaces',
};

function LinksBlock({ block }: { block: Extract<SurfaceBlock, { kind: 'links' }> }) {
  const ui = useCloud();
  const to = (kind: SurfaceLinkKind, id: string) => {
    switch (kind) {
      case 'file':
        return routes.cloudFile(ui.workspace.id, id);
      case 'folder':
        return routes.cloudFolder(ui.workspace.id, id);
      case 'presentation':
        return routes.deck(id);
      case 'area':
        return routes.cloudArea(ui.workspace.id, id);
    }
  };
  return (
    <>
      <Heading>{block.title || 'Links'}</Heading>
      {block.items.length === 0 ? (
        <Nothing>Nichts zu öffnen.</Nothing>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {block.items.map((item) => (
            <li key={`${item.kind}:${item.id}`}>
              <Link
                to={to(item.kind, item.id)}
                className="flex min-w-0 items-start gap-2.5 rounded-control px-2 py-1.5 outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-focus"
              >
                <Icon
                  name={LINK_ICON[item.kind]}
                  size={18}
                  className="mt-px shrink-0 text-fg-muted"
                />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-body text-fg">{item.label}</span>
                  {item.note && (
                    <span className="truncate text-caption text-fg-subtle">{item.note}</span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** A widget of „Zuletzt“, framed as on its board. */
function WidgetBlock({ block }: { block: Extract<SurfaceBlock, { kind: 'widget' }> }) {
  const headingId = useId();
  const View = WIDGET_VIEWS[block.widget];
  return (
    <HomePageContext.Provider value={{ editing: false, onText: () => {} }}>
      <FrameContext.Provider
        value={{
          widget: {
            id: block.id,
            type: block.widget,
            w: block.w,
            h: 'auto',
            look: 'none',
            title: true,
          },
          label: block.title || WIDGET_INFO[block.widget].label,
          headingId,
          widen: 0,
        }}
      >
        <div className="flex min-h-0 min-w-0 flex-col pr-6">
          <View />
        </div>
      </FrameContext.Provider>
    </HomePageContext.Provider>
  );
}
