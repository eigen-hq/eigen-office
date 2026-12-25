import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BAR_FOLD_CLASS } from '@/components/motion';
import { expectKeyboard } from '@/hooks/use-screen-keyboard';
import { PHONE_QUERY, useBarActions, useBarField, usePathEnd, useSearchRow } from '@/lib/path-end';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { searchKeyLabel } from '@/lib/platform';
import { useSearchShortcut } from '../hooks/useSearchShortcut';
import { BottomNavAction } from '@/components/ui/bottom-nav';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Spinner } from '@/components/ui/spinner';
import { MagnifyingGlassIcon, TextTIcon, XIcon } from '@phosphor-icons/react';

/** Over a phone's bar it goes over the keyboard by itself: iOS would push the whole page up for it. */
function typeInto(field: HTMLInputElement | null) {
  const overBar = !!field?.closest('[data-slot="bottom-nav-field"]');
  field?.focus({ preventScroll: overBar });
  if (overBar) expectKeyboard();
}

interface ViewSearchProps {
  /** "Dateien durchsuchen" – the field's name, and its placeholder (with "…"). */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /**
   * What the button adds to the names. Without it (and `onContentChange`) no button: `content`
   * says what is always searched.
   */
  contentLabel?: string;
  /** The placeholder while it is on. */
  contentPlaceholder?: string;
  /** The contents are searched too, not only the names (switched on by hand). */
  content?: boolean;
  onContentChange?: (content: boolean) => void;
  /** The contents are being searched (on the server). */
  searching?: boolean;
  /** Where one is among the hits – „3 von 12“, „Keine Treffer“ – in the shortcut's place. */
  count?: string;
  /** ↵ / ⇧↵ go to the next / the previous hit (a page's find, `PageRow`). */
  onStep?: (back: boolean) => void;
  /**
   * Stays in its own row (not in the path's) and, open, takes all the room its place there gives –
   * Post's, between the folders and „Neue Mail“ (the user, 2026-12-19).
   */
  fill?: boolean;
  /** ⌘F is another search's while it shows (an open chat's beside this list). */
  yields?: boolean;
  /** A side panel's (its head's, `MenuPanel`): ⌘F is its alone, not the page's beside it. */
  first?: boolean;
  className?: string;
}

/**
 * A page's own search (Dateien, Agenten, Post, Papierkorb, a chat …), in the toolbar left
 * of the sort select – every page's the same component, so it behaves alike everywhere. Folded
 * to its magnifier until it is wanted: a click, Tab or ⌘F / Strg F opens it to its width (`--view-search-width`, 352px – a toolbar narrows it when room is short), and it
 * stays open while it holds a query or the focus. Escape clears it, then folds it. On a phone, where the page has a
 * place for it over the bar at the lower edge (`useSearchRow`), or no path row, it is always open –
 * elsewhere its magnifier opens it there, and closed it stands beside that bar folded, unseen while
 * that is open. By default it filters the names; the button in the field adds
 * the contents.
 */
export function ViewSearch({
  label,
  value,
  onChange,
  contentLabel,
  contentPlaceholder,
  content = false,
  onContentChange,
  searching = false,
  count,
  onStep,
  fill = false,
  yields = false,
  first = false,
  className,
}: ViewSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const phone = useMediaQuery(PHONE_QUERY);
  // In its page's path row, right of the breadcrumbs (`CloudPage`) – on a phone every page's.
  const pathEnd = usePathEnd();
  // Or on a phone over the bar at the lower edge – never a side panel's.
  const pageRow = useSearchRow();
  const barField = useBarField();
  const barActions = useBarActions();
  const wanted = focused || value !== '';
  const row = phone && !first ? (pageRow ?? (wanted ? barField : null)) : null;
  // Its magnifier among the page's actions, beside that bar folded.
  const inBar = !row && !first ? barActions : null;
  const inPath = !row && !!pathEnd && (phone || !fill);
  // A line of its own: always open, written from the left as any field.
  const own = phone && !inPath && !inBar;
  const open = own || wanted;
  // The folded button gave way to the field: the focus follows it there.
  const focusOnOpen = useRef(false);
  const focusField = () => {
    typeInto(inputRef.current);
    inputRef.current?.select();
  };
  useLayoutEffect(() => {
    if (!open || !focusOnOpen.current) return;
    focusOnOpen.current = false;
    focusField();
  }, [open]);
  const unfold = () => {
    if (open) return focusField();
    focusOnOpen.current = true;
    setFocused(true);
  };
  useSearchShortcut(unfold, !yields, first);

  const field = (
    <search
      // The toolbars fit their row to it open or folded (`ListToolbar`).
      data-open={open || undefined}
      // Beside a phone's folded bar it is a circle till then (`BottomNav`).
      data-wanted={wanted || undefined}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        // Within it (the contents button) it stays open.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
      className={cn(
        // In the path row open it takes all the room left of the breadcrumbs (the user); so does
        // one that fills its own place.
        open
          ? inPath || fill
            ? 'block w-full min-w-0'
            : 'block w-full max-w-full sm:w-[var(--view-search-width,22rem)]'
          : // flex: a block's line box set the button on the text's baseline, a little low.
            'flex shrink-0',
        row && 'h-full',
        // At the dock's right end on every page (the user, 2026-12-25).
        inBar && 'order-last min-w-0 flex-1',
        // Its place on the page says nothing there.
        !inBar && className,
      )}
    >
      {!open && inBar ? (
        <BottomNavAction
          icon={<MagnifyingGlassIcon />}
          aria-label={label}
          onFocus={unfold}
          onPress={unfold}
        >
          Suchen
        </BottomNavAction>
      ) : !open ? (
        // Folded: shadcn's ghost icon button, free on the row as the path beside it; a click, Tab or the
        // shortcut opens the field in its place.
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          title={`${label} (${searchKeyLabel()})`}
          onFocus={unfold}
          onPress={unfold}
          // Grey while folded, black when open (the user: the other way round looked wrong).
          className="text-muted-foreground"
        >
          <MagnifyingGlassIcon />
        </Button>
      ) : (
        // Out of its button: right-aligned, its icon at the right end, no frame and no ground – where the
        // button stood (the user, 2026-12-19, 2026-12-25). On a line of its own shadcn's field as it is; over a phone's
        // bar the ground is the bar's (`BottomNav`), round as it (the user, 2026-12-24).
        <InputGroup
          className={cn(
            !own && 'border-0 dark:bg-transparent',
            row && 'h-full rounded-full border-0 text-sm dark:bg-transparent',
          )}
        >
          <InputGroupInput
            // As large as the page's tabs: `text-sm` here and on the group is 16px on touch (index.css),
            // the least iOS does not zoom in on.
            className={cn(
              !own && 'text-right',
              row && 'text-sm placeholder:text-foreground/60',
              // The circle beside the folded bar is the field itself, not seen: a tap goes into it, and
              // iOS brings the keyboard.
              row &&
                !wanted &&
                'group-data-folded/bottom-nav-field:absolute group-data-folded/bottom-nav-field:inset-0 group-data-folded/bottom-nav-field:h-full group-data-folded/bottom-nav-field:opacity-0',
            )}
            ref={inputRef}
            type="search"
            aria-label={label}
            onMouseDown={(event) => {
              if (!row || document.activeElement === event.currentTarget) return;
              event.preventDefault();
              typeInto(event.currentTarget);
              event.currentTarget.setSelectionRange(value.length, value.length);
            }}
            placeholder={content && contentPlaceholder ? contentPlaceholder : `${label}…`}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && value !== '') {
                event.preventDefault();
                onChange('');
              } else if (event.key === 'Escape') {
                event.preventDefault();
                inputRef.current?.blur();
              } else if (event.key === 'Enter' && onStep && !event.nativeEvent.isComposing) {
                event.preventDefault();
                onStep(event.shiftKey);
              }
            }}
          />
          {own && (
            <InputGroupAddon className={cn(row && 'pl-4 text-foreground/60')}>
              {/* The tap goes through to the unseen field. */}
              <span
                className={cn(
                  'pointer-events-none relative',
                  row &&
                    !wanted && [
                      BAR_FOLD_CLASS,
                      'group-has-[[data-slot=bottom-nav-actions]>:nth-child(2)]/bottom-nav:group-data-folded/bottom-nav-field:-translate-2',
                    ],
                )}
              >
                <MagnifyingGlassIcon
                  className={cn(
                    'size-4',
                    row &&
                      !wanted && [
                        BAR_FOLD_CLASS,
                        'group-data-folded/bottom-nav-field:size-6 group-data-folded/bottom-nav-field:text-foreground',
                      ],
                  )}
                />
                {/* In one dock with actions that have their words (two or more), it has its own, as
                    `BottomNavAction` (the user, 2026-12-25). */}
                {row && !wanted && (
                  <span
                    aria-hidden
                    data-bar-word
                    className={cn(
                      BAR_FOLD_CLASS,
                      'absolute top-full left-1/2 -translate-x-1/2 text-[0.625rem]/4 text-foreground opacity-0 group-has-[[data-slot=bottom-nav-actions]>:nth-child(2)]/bottom-nav:group-data-folded/bottom-nav-field:opacity-100',
                    )}
                  >
                    Suchen
                  </span>
                )}
              </span>
            </InputGroupAddon>
          )}
          <InputGroupAddon
            align="inline-end"
            className={cn(
              row && 'pr-4',
              row && !wanted && 'group-data-folded/bottom-nav-field:hidden',
            )}
          >
            <span className="flex items-center gap-1.5">
              {searching ? (
                <Spinner aria-label="Sucht in den Inhalten" />
              ) : count ? (
                <span
                  aria-live="polite"
                  className="text-xs whitespace-nowrap text-muted-foreground"
                >
                  {count}
                </span>
              ) : null}
              {/* No key shown in the field (the user, 2026-12-19): the folded button's name says it. */}
              {contentLabel && onContentChange && (
                <Button
                  aria-label={contentLabel}
                  size="icon-xs"
                  aria-pressed={content}
                  onPress={() => {
                    onContentChange(!content);
                    typeInto(inputRef.current);
                  }}
                  variant={content ? 'secondary' : 'ghost'}
                  title={contentLabel}
                >
                  <TextTIcon />
                </Button>
              )}
            </span>
            {own && (pageRow || !row) ? (
              value !== '' && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Suche leeren"
                  onPress={() => {
                    onChange('');
                    typeInto(inputRef.current);
                  }}
                >
                  <XIcon />
                </Button>
              )
            ) : phone ? (
              // A phone has no Esc, and the row's other tools wait behind the open field.
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Suche schließen"
                onPress={() => {
                  onChange('');
                  inputRef.current?.blur();
                  setFocused(false);
                }}
              >
                <XIcon />
              </Button>
            ) : (
              <MagnifyingGlassIcon className="text-foreground" />
            )}
          </InputGroupAddon>
        </InputGroup>
      )}
    </search>
  );
  const place = row ?? inBar;
  if (place) return createPortal(field, place);
  return inPath ? createPortal(field, pathEnd) : field;
}
