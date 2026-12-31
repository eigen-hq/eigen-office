import * as React from 'react';
import {
  EmojiPicker as EmojiPickerPrimitive,
  type EmojiPickerListCategoryHeaderProps,
  type EmojiPickerListEmojiProps,
  type EmojiPickerListRowProps,
} from 'frimousse';
import { EmojiMark } from '@/components/own-emoji';
import { EMOJI_SOURCE } from '@/lib/emoji-source';
import { language, t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { MagnifyingGlassIcon } from '@phosphor-icons/react';

/*
 * shadcn's emoji picker (registry: frimousse.liveblocks.io/r/emoji-picker) – in the language chosen, its data
 * from here (`public/emoji`, emojibase-data 18 cut to the fields it reads) instead of a CDN. The
 * workspace's own (`:name:`) are drawn as their picture.
 */

function EmojiPicker({
  className,
  ...props
}: React.ComponentProps<typeof EmojiPickerPrimitive.Root>) {
  return (
    <EmojiPickerPrimitive.Root
      className={cn(
        'isolate flex h-full w-fit flex-col overflow-hidden rounded-md bg-popover text-popover-foreground',
        className,
      )}
      data-slot="emoji-picker"
      locale={language}
      emojibaseUrl={EMOJI_SOURCE}
      {...props}
    />
  );
}

function EmojiPickerSearch({
  className,
  ...props
}: React.ComponentProps<typeof EmojiPickerPrimitive.Search>) {
  return (
    <div
      className={cn('flex h-9 items-center gap-2 border-b px-3', className)}
      data-slot="emoji-picker-search-wrapper"
    >
      <MagnifyingGlassIcon className="size-4 shrink-0 opacity-50" />
      <EmojiPickerPrimitive.Search
        className="flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-hidden placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
        data-slot="emoji-picker-search"
        {...props}
      />
    </div>
  );
}

function EmojiPickerRow({ children, ...props }: EmojiPickerListRowProps) {
  return (
    <div {...props} className="scroll-my-1 px-1" data-slot="emoji-picker-row">
      {children}
    </div>
  );
}

function EmojiPickerEmoji({ emoji, className, ...props }: EmojiPickerListEmojiProps) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'flex size-7 items-center justify-center rounded-sm text-base data-[active]:bg-accent',
        className,
      )}
      data-slot="emoji-picker-emoji"
    >
      <EmojiMark emoji={emoji.emoji} />
    </button>
  );
}

function EmojiPickerCategoryHeader({ category, ...props }: EmojiPickerListCategoryHeaderProps) {
  return (
    <div
      {...props}
      className="bg-popover px-3 pt-3.5 pb-2 text-xs leading-none text-muted-foreground"
      data-slot="emoji-picker-category-header"
    >
      {category.label}
    </div>
  );
}

function EmojiPickerContent({
  className,
  ...props
}: React.ComponentProps<typeof EmojiPickerPrimitive.Viewport>) {
  return (
    <EmojiPickerPrimitive.Viewport
      className={cn('relative flex-1 outline-hidden', className)}
      data-slot="emoji-picker-viewport"
      {...props}
    >
      <EmojiPickerPrimitive.Empty
        className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground"
        data-slot="emoji-picker-empty"
      >
        {t('Nichts gefunden.')}
      </EmojiPickerPrimitive.Empty>
      <EmojiPickerPrimitive.List
        className="pb-1 select-none"
        components={{
          Row: EmojiPickerRow,
          Emoji: EmojiPickerEmoji,
          CategoryHeader: EmojiPickerCategoryHeader,
        }}
        data-slot="emoji-picker-list"
      />
    </EmojiPickerPrimitive.Viewport>
  );
}

/** Told once there is something to see: frimousse works its rows out only when the browser is idle. */
const RowsShown = React.createContext<(() => void) | undefined>(undefined);
function Shown() {
  const onShown = React.use(RowsShown);
  React.useLayoutEffect(() => onShown?.(), [onShown]);
  return null;
}

/** A row as a tool bar's: small icon buttons 4px apart, 36px from one row to the next. */
function EmojiPickerWideRow({ children, ...props }: EmojiPickerListRowProps) {
  return (
    <div {...props} className="gap-1 pt-0.5 pb-1.5" data-slot="emoji-picker-row">
      {children}
      {/* Not frimousse's hidden row to measure by, which has no role. */}
      {props.role === 'row' && <Shown />}
    </div>
  );
}

/** No name over them – never without any height, frimousse would show no rows then. */
function EmojiPickerNoHeader({ category: _, ...props }: EmojiPickerListCategoryHeaderProps) {
  return <div {...props} className="h-px" data-slot="emoji-picker-category-header" />;
}

/** The emoji alone, in rows as wide as what they stand in (`columns` on the picker), without their categories' names. */
function EmojiPickerRows({
  className,
  onShown,
  ...props
}: React.ComponentProps<typeof EmojiPickerPrimitive.Viewport> & {
  /** The rows – or that there are none – are drawn. */
  onShown?: () => void;
}) {
  return (
    <RowsShown value={onShown}>
      <EmojiPickerPrimitive.Viewport
        className={cn('relative flex-1 outline-hidden', className)}
        data-slot="emoji-picker-viewport"
        {...props}
      >
        <EmojiPickerPrimitive.Empty
          className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground"
          data-slot="emoji-picker-empty"
        >
          {t('Nichts gefunden.')}
          <Shown />
        </EmojiPickerPrimitive.Empty>
        <EmojiPickerPrimitive.List
          className="select-none"
          components={{
            Row: EmojiPickerWideRow,
            Emoji: EmojiPickerEmoji,
            CategoryHeader: EmojiPickerNoHeader,
          }}
          data-slot="emoji-picker-list"
        />
      </EmojiPickerPrimitive.Viewport>
    </RowsShown>
  );
}

/** The name of the emoji pointed or stepped to. */
function EmojiPickerActiveName() {
  return (
    <EmojiPickerPrimitive.ActiveEmoji>
      {({ emoji }) =>
        emoji && (
          <span className="self-center truncate text-xs text-muted-foreground">{emoji.label}</span>
        )
      }
    </EmojiPickerPrimitive.ActiveEmoji>
  );
}

function EmojiPickerFooter({
  className,
  children,
  note = t('Emoji wählen …'),
  ...props
}: React.ComponentProps<'div'> & {
  /** What it says while no emoji is pointed or stepped to. */
  note?: string;
}) {
  return (
    <div
      className={cn(
        'flex w-full max-w-(--frimousse-viewport-width) min-w-0 items-center gap-1 border-t p-2',
        className,
      )}
      data-slot="emoji-picker-footer"
      {...props}
    >
      <EmojiPickerPrimitive.ActiveEmoji>
        {({ emoji }) =>
          emoji ? (
            <>
              <div className="flex size-7 flex-none items-center justify-center text-lg">
                <EmojiMark emoji={emoji.emoji} />
              </div>
              <span className="truncate text-xs text-secondary-foreground">{emoji.label}</span>
            </>
          ) : (
            <span className="ml-1.5 flex h-7 items-center truncate text-xs text-muted-foreground">
              {note}
            </span>
          )
        }
      </EmojiPickerPrimitive.ActiveEmoji>
      {children}
    </div>
  );
}

export {
  EmojiPicker,
  EmojiPickerSearch,
  EmojiPickerContent,
  EmojiPickerRows,
  EmojiPickerActiveName,
  EmojiPickerFooter,
};
