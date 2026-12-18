import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useEffectEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { isModEnter } from '@/lib/keyboard';
import { OVERLAY_ATTR, useOpenOverlay } from '@/lib/overlays';
import { useKeyHints } from '@/lib/preferences/key-hints';
import { Icon, type IconName } from '@/components/icon';
import { Kbd, ReturnKey } from './Kbd';
import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { cn } from '@/lib/utils';

/*
 * A palette: a field on top, what it finds and can do below, ↑ ↓ pick, ↵ runs, Esc closes. Cloud's
 * search (⇧⌘F where the side bar has no field) and the command panel (⌘K) alike – shadcn's
 * command dialog (`components/ui/command.tsx`) on React Aria's Modal, Autocomplete and ListBox.
 */

export interface PaletteEntry {
  key: string;
  /** The heading it stands under; entries of one group follow each other. */
  group: string;
  leading: ReactNode;
  title: ReactNode;
  subtitle?: string;
  /** What runs once the palette has closed and the focus is back where it was. */
  run: () => void;
  /** Runs with the palette open, which closes once it is done – the AI, once its agent is there. */
  stays?: boolean;
}

/** The round mark of an entry that is no file or person: a command, a page, a mail. */
export function PaletteMark({ icon }: { icon: IconName }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
      <Icon name={icon} size={18} />
    </span>
  );
}

/** The name with the first word typed set in bold. */
export function PaletteMarked({ text, query }: { text: string; query: string }) {
  const word = query.trim().split(/\s+/)[0] ?? '';
  const at = word ? text.toLocaleLowerCase('de').indexOf(word.toLocaleLowerCase('de')) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <span className="font-semibold text-foreground">{text.slice(at, at + word.length)}</span>
      {text.slice(at + word.length)}
    </>
  );
}

/*
 * The selection the page had as the palette opened – a caret in a text, words picked. Focus goes
 * back as the modal closes, the selection stays behind in it: put back, the page types on where it
 * was, and a command for the words picked finds them.
 */
type Kept = {
  /** Where the focus was: it goes back there, before a command runs. */
  focus: HTMLElement | null;
} & (
  | { ranges: Range[] }
  | {
      field: HTMLInputElement | HTMLTextAreaElement;
      start: number | null;
      end: number | null;
      direction: 'forward' | 'backward' | 'none' | null;
    }
);

const keepSelection = (): Kept => {
  const active = document.activeElement;
  const focus = active instanceof HTMLElement && active !== document.body ? active : null;
  // A field's caret is its own: the document's range lies beside it. Put back with the field's
  // own, so it takes the typing again.
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)
    return {
      focus,
      field: active,
      start: active.selectionStart,
      end: active.selectionEnd,
      direction: active.selectionDirection,
    };
  const selection = document.getSelection();
  return {
    focus,
    ranges: selection
      ? Array.from({ length: selection.rangeCount }, (_, index) =>
          selection.getRangeAt(index).cloneRange(),
        )
      : [],
  };
};

const restoreSelection = (kept: Kept) => {
  if (kept.focus?.isConnected) kept.focus.focus({ preventScroll: true });
  if ('field' in kept) {
    const { field, start, end, direction } = kept;
    if (!field.isConnected || document.activeElement !== field || start === null || end === null)
      return;
    try {
      field.setSelectionRange(start, end, direction ?? undefined);
    } catch {
      // A field without a caret (a number, a date) – nothing to put back.
    }
    return;
  }
  const { ranges } = kept;
  if (!ranges.length || !ranges.every((range) => range.startContainer.isConnected)) return;
  // A caret in an editable text takes the focus with it: put back there only while the focus is
  // in that text – opened over a field beside it (a panel's select), the field keeps it.
  const active = document.activeElement;
  const elsewhere = ranges.some((range) => {
    const node = range.startContainer;
    const element = node instanceof Element ? node : node.parentElement;
    return (
      element instanceof HTMLElement && element.isContentEditable && !active?.contains(element)
    );
  });
  if (elsewhere) return;
  const selection = document.getSelection();
  selection?.removeAllRanges();
  for (const range of ranges) selection?.addRange(range);
};

/** Closes the palette at once – the focus and the selection back where they were. */
const ClosePalette = createContext<() => void>(() => {});

/**
 * The dialog around it: opened and closed by `open`, closed by Esc, ⌘K or a press beside it.
 * Mounted only while open (no closing animation), so it is gone – and the page has its focus and
 * selection back – the moment it closes (`flushSync`), before a picked command runs.
 */
export function PaletteDialog({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  // Named: ⌘K over itself is no dialog in the way (`CommandKey`).
  useOpenOverlay(open, 'dialog', label);
  const kept = useRef<Kept | null>(null);
  // Whether it is open as the effects run: a cleanup while it still is is React trying the effects
  // twice (StrictMode, in development) – no close, the selection kept stays.
  const shown = useRef(open);
  useLayoutEffect(() => {
    shown.current = open;
  });
  // Closed: the page gets its focus and selection back. Not before React Aria's modal is gone
  // entirely – while open it makes everything beside it `inert` and takes that back only in an
  // effect's cleanup; a focus into the page before then was lost, and the letters typed right after
  // Esc went nowhere until React Aria put the focus back a frame later. This effect's cleanup runs
  // after those of what was in it, still within the closing render (`flushSync`, ⌘K's key).
  useEffect(() => {
    if (!open) return;
    return () => {
      if (shown.current) return;
      const selection = kept.current;
      kept.current = null;
      if (selection) restoreSelection(selection);
    };
  }, [open]);
  const close = () => flushSync(onClose);
  if (!open) return null;
  return (
    <>
      <KeepSelection
        onKeep={(selection) => {
          // Once per opening: tried again (StrictMode), the focus is in the palette's field by then.
          kept.current ??= selection;
        }}
      />
      <CommandDialog
        open
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={label}
        description="Tippen, mit ↑ ↓ wählen, mit ↵ ausführen"
        modalProps={{ [OVERLAY_ATTR]: '' }}
      >
        <ClosePalette value={close}>{children}</ClosePalette>
      </CommandDialog>
    </>
  );
}

/** Before the modal: what the page had, kept before the modal's field takes the focus. */
function KeepSelection({ onKeep }: { onKeep: (kept: Kept) => void }) {
  const keep = useEffectEvent(onKeep);
  useLayoutEffect(() => keep(keepSelection()), []);
  return null;
}

/**
 * The field, the entries in their groups and the keys' line. A pick closes the dialog first – the
 * focus goes back where it was, a caret and a selection with it – and runs then. Until ↑ ↓ pick
 * one, ↵ runs the first entry (marked with ↵), whatever arrived last.
 */
export function PaletteBody({
  label,
  query,
  onQuery,
  entries,
  icon = 'search',
  pick = 'öffnen',
  onModEnter,
  hints,
  children,
}: {
  /** The field's name and its placeholder. */
  label: string;
  query: string;
  onQuery: (query: string) => void;
  entries: readonly PaletteEntry[];
  icon?: IconName;
  /** What ↵ does, in the keys' line. */
  pick?: string;
  /**
   * ⌘↵ / Strg ↵: what runs whatever is picked (the command panel: the words to the AI) – with the
   * palette open, as an entry that `stays`.
   */
  onModEnter?: () => void;
  /** More keys for the line at the bottom. */
  hints?: ReactNode;
  /** Under the entries: nothing found, more to find, … */
  children?: ReactNode;
}) {
  const close = useContext(ClosePalette);
  const keyHints = useKeyHints();
  // Each row its own id – React Aria's collection takes no two alike (a hit found twice).
  const ids = new Map<PaletteEntry, string>();
  const taken = new Set<string>();
  for (const entry of entries) {
    const base = `${entry.group}:${entry.key}`;
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}#${n}`;
    taken.add(id);
    ids.set(entry, id);
  }
  const idOf = (entry: PaletteEntry) => ids.get(entry) ?? `${entry.group}:${entry.key}`;
  const run = (entry: PaletteEntry) => {
    if (!entry.stays) close();
    entry.run();
  };
  // Grouped as they come: one heading for each run of entries of one group.
  const groups: { name: string; entries: PaletteEntry[] }[] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (last?.name === entry.group) last.entries.push(entry);
    else groups.push({ name: entry.group, entries: [entry] });
  }

  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    if (onModEnter && isModEnter(event)) {
      event.preventDefault();
      event.stopPropagation();
      onModEnter();
      return;
    }
    // A row picked with ↑ ↓: React Aria runs it. None: the first.
    const command = (event.currentTarget as Element).closest('[data-slot="command"]');
    if (command?.querySelector('[role="option"][data-focused]')) return;
    event.preventDefault();
    event.stopPropagation();
    const first = entries[0];
    if (first) run(first);
  };

  return (
    <Command
      inputValue={query}
      onInputChange={onQuery}
      // ↵ runs the first entry until ↑ ↓ pick one – the first of what is there then, also hits
      // that came after the last letter.
      disableAutoFocusFirst
      className="max-h-[min(560px,70vh)] rounded-none! p-0"
    >
      <div onKeyDownCapture={onKeyDownCapture}>
        <CommandInput
          aria-label={label}
          placeholder={label}
          icon={<Icon name={icon} className="size-4 shrink-0 opacity-50" />}
        />
      </div>
      <CommandList
        aria-label="Treffer"
        onAction={(key) => {
          const entry = entries.find((each) => idOf(each) === key);
          if (entry) run(entry);
        }}
        className="max-h-none min-h-0 flex-1 p-1"
      >
        {groups.map((group, at) => (
          <CommandGroup key={`${group.name}:${at}`} heading={group.name}>
            {group.entries.map((entry) => {
              const first = entry === entries[0];
              return (
                <CommandItem
                  key={idOf(entry)}
                  id={idOf(entry)}
                  textValue={
                    typeof entry.title === 'string' ? entry.title : (entry.subtitle ?? entry.key)
                  }
                >
                  {entry.leading}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{entry.title}</span>
                    {entry.subtitle && (
                      <span className="truncate text-xs text-muted-foreground">
                        {entry.subtitle}
                      </span>
                    )}
                  </span>
                  {/* ↵ on the row it runs: the one picked, else the first. */}
                  <Kbd
                    className={cn(
                      'hidden group-data-focused/command-item:inline-flex',
                      first && '[[role=listbox]:not(:has([data-focused]))_&]:inline-flex',
                    )}
                  >
                    <ReturnKey />
                  </Kbd>
                </CommandItem>
              );
            })}
          </CommandGroup>
        ))}
      </CommandList>
      {children}
      {/* Without the keys' hints only what `hints` says stands here (the AI at work), if anything. */}
      {(keyHints || hints) && (
        <footer className="flex shrink-0 items-center gap-4 border-t px-3 py-2 text-xs text-muted-foreground">
          {keyHints && (
            <>
              <span className="flex items-center gap-1.5">
                <Kbd>↑↓</Kbd> wählen
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd>
                  <ReturnKey />
                </Kbd>{' '}
                {pick}
              </span>
            </>
          )}
          {hints}
        </footer>
      )}
    </Command>
  );
}
