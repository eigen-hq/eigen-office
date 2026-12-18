import { useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { searchKeyLabel } from '@/lib/platform';
import { useSearchShortcut } from '../hooks/useSearchShortcut';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Kbd } from '@/components/ui/kbd';
import { Spinner } from '@/components/ui/spinner';

interface ViewSearchProps {
  /** "Präsentationen durchsuchen" – the field's name, and its placeholder (with "…"). */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /**
   * What the button adds to the names – "Auch Folien und Kommentare durchsuchen". Without it (and
   * `onContentChange`) no button: `content` says what is always searched.
   */
  contentLabel?: string;
  /** The placeholder while it is on – "Namen, Folien, Kommentare…". */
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
  className?: string;
}

/**
 * A page's own search (Präsentationen, Bibliothek, Post, Gelöscht, a chat …), in the toolbar left
 * of the sort select – every page's the same component, so it behaves alike everywhere. Folded
 * to its magnifier until it is wanted: a click, Tab or ⌘F / Strg F (⇧⌘F is the header's) opens it
 * to its width (`--view-search-width`, 352px – a toolbar narrows it when room is short), and it
 * stays open while it holds a query or the focus. Escape clears it, then folds it. Below sm it is
 * always open, on a line of its own. By default it filters the names; the button in the field adds
 * the contents – a deck's slides and comments (BER-175), a template's layouts, a font's stand-ins
 * and origin.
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
  className,
}: ViewSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const open = focused || value !== '';
  useSearchShortcut(
    () => {
      inputRef.current?.focus();
      inputRef.current?.select();
    },
    true,
    'page',
  );

  return (
    <search
      // The toolbars fit their row to it open or folded (`ViewToolbar`, `ListToolbar`).
      data-open={open || undefined}
      title={open ? undefined : `${label} (${searchKeyLabel('page')})`}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        // Within it (the contents button) it stays open.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
      className={cn(
        'block w-full max-w-full motion-morph',
        open ? 'sm:w-[var(--view-search-width,22rem)]' : 'shrink-0 sm:w-9',
        className,
      )}
    >
      <InputGroup
        // Only the magnifier, folded and open: no glass, no ring – the caret and the text say it is
        // on. Folded, the input lies over the whole field: a click anywhere on it opens it.
        className={cn(
          'relative overflow-hidden bg-transparent! shadow-none! [backdrop-filter:none]!',
          !open && 'sm:cursor-pointer sm:px-2',
        )}
      >
        <InputGroupAddon>
          <Icon name="search" size={16} />
        </InputGroupAddon>
        <InputGroupInput
          ref={inputRef}
          type="search"
          aria-label={label}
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
          className={cn(!open && 'sm:absolute sm:inset-0 sm:cursor-pointer sm:opacity-0')}
        />
        <InputGroupAddon align="inline-end">
          <span className={cn('flex items-center gap-1.5', !open && 'sm:hidden')}>
            {searching ? (
              <Spinner aria-label="Sucht in den Inhalten" className="size-4 text-fg-subtle" />
            ) : count ? (
              <span aria-live="polite" className="text-xs whitespace-nowrap text-fg-subtle">
                {count}
              </span>
            ) : (
              <Kbd className="max-sm:hidden">{searchKeyLabel('page')}</Kbd>
            )}
            {contentLabel && onContentChange && (
              <Button
                aria-label={contentLabel}
                size="icon-xs"
                aria-pressed={content}
                onPress={() => {
                  onContentChange(!content);
                  inputRef.current?.focus();
                }}
                variant="ghost"
                title={contentLabel}
                className="aria-pressed:bg-muted aria-pressed:text-foreground"
              >
                <Icon name="textFields" />
              </Button>
            )}
          </span>
        </InputGroupAddon>
      </InputGroup>
    </search>
  );
}
