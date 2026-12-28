import {
  useRef,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
  type Ref,
  type UIEvent,
} from 'react';
import {
  Button as ButtonPrimitive,
  Link as LinkPrimitive,
  SharedElement,
  SharedElementTransition,
  type ButtonProps,
  type LinkProps,
} from 'react-aria-components';
import { BarFoldMove } from '@/components/motion';
import { scrolledByFinger, stepTick } from '@/lib/press';
import { cn } from '@/lib/utils';
import { t } from '@/lib/i18n';

/*
 * shadcn has no bar at a phone's lower edge: React Aria's Link (a place) and Button (what opens
 * over the page) side by side, icon over word. It floats over the page, which rolls on under it, and
 * looks the same on every phone, as the app itself (the user, 2026-12-24): the ground of shadcn's
 * popover on a soft shadow, no line – both together read as a double edge –, the open place black as in the side bar, its mark sliding to the next one.
 * While it is there `--app-foot` is the room it takes (index.css).
 */

type BottomNavProps = ComponentProps<'nav'> & {
  /** Where a field floats over the bar (put there from elsewhere): a box in the bar's look, none while empty. */
  fieldRef?: Ref<HTMLDivElement>;
  /** Where a field floats over the bar that stays there with the bar folded, a row of its own (put there from elsewhere). */
  overRef?: Ref<HTMLDivElement>;
  /** Beside the folded bar, at the right: the open page's actions (put there from elsewhere), not seen while it is open. */
  actionsRef?: Ref<HTMLDivElement>;
  /** The keyboard is there: the field alone, over it (`--keyboard`). */
  fieldOnly?: boolean;
  /** Down to a circle with the open place's icon, the field beside it; a press on it opens it again. */
  folded?: boolean;
  onUnfold?: () => void;
  unfoldLabel?: string;
  /** What the circle shows where no place is open. */
  foldedIcon?: ReactNode;
  /** The circle leads there, with this icon in place of the open place's, and opens nothing. */
  foldedLink?: { href: string; onPress: () => void; label: string; icon: ReactNode } | undefined;
  /** How long what fades and the way to the keyboard take: `--bottom-nav-ms`. */
  moveStyle?: CSSProperties;
};

function BottomNav({
  className,
  children,
  fieldRef,
  overRef,
  actionsRef,
  fieldOnly = false,
  folded = false,
  onUnfold,
  unfoldLabel,
  foldedIcon,
  foldedLink,
  moveStyle,
  ...props
}: BottomNavProps) {
  // The first place seen: each one a finger brings there is felt (Android).
  const first = useRef<number | null>(null);
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const row = event.currentTarget;
    const width = row.firstElementChild?.getBoundingClientRect().width;
    if (!width) return;
    const now = Math.round(row.scrollLeft / width);
    if (first.current !== null && first.current !== now && scrolledByFinger(event.nativeEvent))
      stepTick();
    first.current = now;
  };
  return (
    <div
      data-slot="bottom-nav"
      data-folded={folded || undefined}
      data-leads={(folded && foldedLink !== undefined) || undefined}
      style={moveStyle}
      // Under the side panels (`z-40`), which come up over it as sheets. The page fades out behind
      // it into the window's edge.
      // As high with a field as without: the page's change moves it as one picture (index.css).
      className="group/bottom-nav pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[calc(var(--bottom-nav-height)+var(--bottom-nav-gap))] bg-linear-to-t from-background to-transparent in-data-keyboard:bg-none"
    >
      <div className="absolute inset-x-4 bottom-(--bottom-nav-gap)">
        <BarFoldMove folded={folded} seen={!fieldOnly} />
        <Ground of="dock" />
        <Ground of="bar" />
        {/* Under the keyboard it stays, not seen, and comes back as that goes (the user, 2026-12-24). */}
        <nav
          data-slot="bottom-nav-bar"
          inert={fieldOnly}
          className={cn(
            'pointer-events-auto absolute bottom-0 left-0 flex h-(--bottom-nav-height) w-full overflow-clip rounded-full p-1',
            // Held, no word is picked and no iPhone shows where it leads.
            'select-none [-webkit-touch-callout:none]',
            'transition-opacity duration-(--bottom-nav-ms)',
            // Not by `inert:`: an open menu makes all the page around it inert, and the bar went with it.
            fieldOnly && 'opacity-0',
            'group-[[data-folded]:not([data-moving=open])]/bottom-nav:w-(--bottom-nav-height)',
            groundClass,
            groundAwayClass,
            className,
          )}
          {...props}
        >
          {/* All places in one row, more than it is wide: swiped sideways (the user, 2026-12-26; before:
              a sheet with the others, the bar held). It stops with whole places only, five of them, so at
              its start it looks as if there were no more. Folded, no finger and no screen reader finds what
              is not seen. The open place is brought into sight by `BarFoldMove`. Not round itself, the bar
              cuts it: round, it cut along the open place's own edge and left that paler. */}
          <div
            data-slot="bottom-nav-places"
            inert={folded}
            onScroll={onScroll}
            className="no-scrollbar flex min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain group-[[data-folded]:not([data-moving=open])]/bottom-nav:overflow-visible"
          >
            <SharedElementTransition>{children}</SharedElementTransition>
          </div>
          {folded &&
            (foldedLink ? (
              <LinkPrimitive
                data-slot="bottom-nav-unfold"
                href={foldedLink.href}
                aria-label={foldedLink.label}
                onPress={foldedLink.onPress}
                className={circleClass}
              >
                {foldedLink.icon}
              </LinkPrimitive>
            ) : (
              <ButtonPrimitive
                data-slot="bottom-nav-unfold"
                aria-label={unfoldLabel}
                onPress={onUnfold}
                className={circleClass}
              >
                {foldedIcon}
              </ButtonPrimitive>
            ))}
        </nav>
        {/* Shown with the bar folded only, not over the keyboard nor beside an open search: at the right,
            as high as the bar and as wide as its `BottomNavAction`s, all alike, from four on all that
            the bar leaves (the user, 2026-12-25) – a single one a circle, its icon alone, as the folded
            bar. With a field's circle there both are one dock (the user, 2026-12-25): it reaches under
            that circle, which lies on its right end – so it stands before the field here. */}
        <div
          ref={actionsRef}
          role="group"
          aria-label={t('Aktionen')}
          data-slot="bottom-nav-actions"
          className={cn(
            // By its slot: on the way up a picture of it is still seen (`BarFoldMove`).
            'group-[:not([data-folded])]/bottom-nav:data-[slot=bottom-nav-actions]:hidden',
            'group/bottom-nav-actions pointer-events-auto absolute right-0 bottom-0 grid h-(--bottom-nav-height) w-max max-w-[calc(100%-4rem)] auto-cols-[minmax(0,1fr)] grid-flow-col rounded-full p-1 empty:hidden in-data-keyboard:hidden has-[>:nth-child(2)]:px-2',
            'has-[>:only-child]:w-(--bottom-nav-height) has-[>:nth-child(4)]:w-full',
            'group-has-[[data-slot=bottom-nav-field]:not(:empty)]/bottom-nav:pr-[calc(var(--bottom-nav-height)+0.25rem)]',
            'group-has-[[data-slot=bottom-nav-field]:not(:empty)]/bottom-nav:has-[>:only-child]:w-[calc(var(--bottom-nav-height)*2)]',
            // Two or more have their words, and so does the search then (`ViewSearch`), a little off the
            // dock's round end: as far from the last as they are from each other.
            'group-has-[[data-slot=bottom-nav-field]:not(:empty)]/bottom-nav:has-[>:nth-child(2)]:pr-[calc(var(--bottom-nav-height)+0.5rem)]',
            'group-has-[[data-slot=bottom-nav-field]_[data-wanted]]/bottom-nav:hidden',
            // Come without the bar folding it fades in; folding, its buttons move (`BarFoldMove`), over
            // the field's ground.
            'transition-opacity duration-(--bottom-nav-ms) group-data-moving/bottom-nav:z-1 group-data-moving/bottom-nav:transition-none starting:opacity-0',
            groundClass,
            groundAwayClass,
          )}
        />
        <Ground of="field" />
        {/* Beside the bar, not in it: held, a field brings its own menu, not the bar's. The same
            element all the time – made anew it lost the focus, and with it the keyboard. Beside the
            folded bar a circle at the right till one searches (`data-wanted`; the user, 2026-12-24).
            Over the keyboard it goes there and back as one movement (the user, 2026-12-24): the page
            is measured by the keyboard, not by it. */}
        <div
          ref={fieldRef}
          data-slot="bottom-nav-field"
          data-folded={(folded && !fieldOnly) || undefined}
          className={cn(
            'group/bottom-nav-field pointer-events-auto absolute right-0 left-0 h-(--row-height) rounded-full empty:hidden',
            // To the keyboard and to a search opened; folding is `BarFoldMove`'s, which moves what is in
            // it with its left end: cut off at the right alone.
            'transition-[left,bottom,height] duration-(--bottom-nav-ms) group-data-moving/bottom-nav:transition-none',
            'group-data-moving/bottom-nav:[clip-path:inset(0_0.75rem_0_-100vw)]',
            // On the way open it lies over the bar at first: the taps are for the places.
            'group-[[data-moving]:not([data-folded])]/bottom-nav:pointer-events-none',
            fieldOnly ? overKeyboardClass : overBarClass,
            !fieldOnly &&
              'data-folded:bottom-0 data-folded:left-16 data-folded:h-(--bottom-nav-height)',
            'data-folded:not-has-data-wanted:left-[calc(100%-var(--bottom-nav-height))]',
            groundClass,
            groundAwayClass,
            // On the dock its shadow is the dock's, going as that one comes.
            'group-[:not([data-moving]):has([data-slot=bottom-nav-actions]:not(:empty))]/bottom-nav:data-folded:not-has-data-wanted:animate-[bottom-nav-dock_var(--bottom-nav-ms)] group-[:has([data-slot=bottom-nav-actions]:not(:empty))]/bottom-nav:data-folded:not-has-data-wanted:shadow-none',
          )}
        />
        {/* The bar folding under it, this one stays (a new group's people, the user, 2026-12-26): the
            page's action has the bar's right end to itself. */}
        <div
          ref={overRef}
          data-slot="bottom-nav-over"
          className={cn(
            'pointer-events-auto absolute right-0 left-0 h-(--row-height) rounded-full transition-[bottom] duration-(--bottom-nav-ms) empty:hidden',
            fieldOnly ? overKeyboardClass : overBarClass,
            groundClass,
          )}
        />
      </div>
    </div>
  );
}

/**
 * A soft shadow alone holds it off the page (the user, 2026-12-24) – all round: Tailwind's own fall
 * downwards only, and on a white page the upper edge was gone.
 */
export const groundClass = 'bg-popover text-popover-foreground shadow-[0_4px_24px_rgb(0_0_0/0.14)]';

/** Where a field floats: over the bar, or right over the keyboard. */
const overBarClass = 'bottom-[calc(var(--bottom-nav-height)+0.5rem)]';
const overKeyboardClass = 'bottom-[calc(var(--keyboard)+0.5rem-var(--bottom-nav-gap))]';

/** What the folded bar is pressed by: all of its circle. */
const circleClass =
  'absolute inset-y-0 left-0 flex w-(--bottom-nav-height) items-center justify-center rounded-full ring-ring/50 outline-none ring-inset focus-visible:ring-[3px] [&_svg]:size-6';

/** While the bar folds or opens its ground and the field's are drawn by `Ground`. */
const groundAwayClass =
  'group-data-moving/bottom-nav:bg-transparent group-data-moving/bottom-nav:shadow-none';

/**
 * A box's ground on the way (`BarFoldMove`): two pills longer than it, each cut where the other takes
 * over (`--cut`) – at the round part of the end that stands still, on a whole pixel of the screen
 * (every eighth of the page's), else a line shows there. `12` is the shadow's room.
 */
function Ground({ of }: { of: 'bar' | 'field' | 'dock' }) {
  const pill = cn('absolute bottom-12 h-(--bottom-nav-height) w-[200%] rounded-full', groundClass);
  const cut = cn(
    'absolute -top-32 -bottom-12 hidden overflow-clip',
    of === 'bar'
      ? '[--cut:calc(round(1rem+var(--bottom-nav-height)/2,8px)-1rem)]'
      : '[--cut:calc(round(100vw-1rem-var(--bottom-nav-height)/2,8px)-1rem)]',
    // The dock's, under the bar's, where no field is that gets as narrow as it.
    of === 'dock' ? 'group-data-parting/bottom-nav:block' : 'group-data-moving/bottom-nav:block',
    of === 'field' && 'group-has-[[data-slot=bottom-nav-field]:empty]/bottom-nav:hidden',
  );
  return (
    <>
      <div aria-hidden className={cn(cut, '-left-12 w-[calc(var(--cut)+3rem)]')}>
        <div data-ground={`${of}-start`} className={cn(pill, 'left-12 origin-bottom-left')} />
      </div>
      <div aria-hidden className={cn(cut, '-right-12 left-(--cut)')}>
        <div data-ground={`${of}-end`} className={cn(pill, 'right-12 origin-bottom-right')} />
      </div>
    </>
  );
}

// The word is small: the mark narrows towards its foot, and „Bereiche“ or „Agenten“ larger stood out
// of it (the user, 2026-12-23).
const itemClass =
  'relative isolate flex min-w-0 flex-1 flex-col items-center justify-center rounded-full text-[0.625rem]/4 font-medium text-muted-foreground ring-ring/50 outline-none transition-colors ring-inset focus-visible:ring-[3px] [&_svg]:pointer-events-none [&_svg]:size-6 [&_svg]:shrink-0';

type BottomNavItemProps = Pick<LinkProps, 'routerOptions' | 'onPress' | 'aria-label'> & {
  /** None: it opens something over the page (a button). */
  href?: string;
  icon: ReactNode;
  children: string;
  /** What is new there: on the icon's corner (`IconDot`). */
  mark?: React.ReactNode;
  /** Where one is. */
  isCurrent?: boolean;
};

function BottomNavItem({
  icon,
  children,
  mark,
  isCurrent = false,
  href,
  routerOptions,
  ...props
}: BottomNavItemProps) {
  const look = cn(
    itemClass,
    // Black as the side bar's open place; folded, its icon stands on the bar's own ground.
    isCurrent && 'text-primary-foreground group-data-folded/bottom-nav:text-foreground',
  );
  const content = (
    <>
      {/* No taps on what is drawn: on the bar's way open it is not where its place is (`BarFoldMove`). */}
      <span className="pointer-events-none relative flex h-6 w-14 items-center justify-center">
        {icon}
        {mark}
      </span>
      <span className="pointer-events-none h-4 whitespace-nowrap group-data-folded/bottom-nav:opacity-0 group-[[data-folded]:not([data-moving=open])]/bottom-nav:h-0">
        {children}
      </span>
    </>
  );
  return (
    // The mark stands beside the link, not in it: made anew with it, it stayed where it slid from.
    <div
      data-slot="bottom-nav-place"
      data-here={isCurrent || undefined}
      // Folded, the others give their room to the open one, gone before they lie on each other – and
      // that one too where the circle leads elsewhere (`foldedLink`).
      className="group-data-leads/bottom-nav:opacity-0 relative isolate flex min-w-0 shrink-0 grow basis-1/5 snap-start not-data-here:group-data-folded/bottom-nav:opacity-0 group-[[data-folded]:not([data-moving=open])]/bottom-nav:basis-0 not-data-here:group-[[data-folded]:not([data-moving=open])]/bottom-nav:grow-0"
    >
      <SharedElement
        name="here"
        isVisible={isCurrent}
        className="pointer-events-none absolute inset-0 -z-10 rounded-full bg-primary transition-[translate,width,height,opacity] duration-200 ease-out group-data-folded/bottom-nav:opacity-0"
      />
      {href === undefined ? (
        <ButtonPrimitive data-slot="bottom-nav-item" className={look} {...props}>
          {content}
        </ButtonPrimitive>
      ) : (
        <LinkPrimitive
          data-slot="bottom-nav-item"
          href={href}
          routerOptions={routerOptions}
          aria-current={isCurrent ? 'page' : undefined}
          className={look}
          {...props}
        >
          {content}
        </LinkPrimitive>
      )}
    </div>
  );
}

/** What one does on the page, in the bar beside the folded one: as a place, icon over word. */
function BottomNavAction({
  icon,
  children,
  isOn = false,
  className,
  href,
  ...props
}: Omit<ButtonProps, 'children' | 'className'> & {
  /** It leads somewhere: a link. */
  href?: string;
  icon: ReactNode;
  children: string;
  /** Something is picked there: the lozenge of an open place. */
  isOn?: boolean;
  className?: string | undefined;
  ref?: Ref<HTMLButtonElement> | undefined;
}) {
  const look = cn(
    itemClass,
    'text-foreground aria-expanded:bg-accent disabled:opacity-50 data-pressed:bg-accent',
    isOn && 'bg-primary text-primary-foreground',
    className,
  );
  const content = (
    <>
      {/* As wide as a place's: what a dock's buttons are wide where there is room. */}
      <span className="flex h-6 w-14 max-w-full items-center justify-center">{icon}</span>
      <span className="h-4 max-w-full truncate px-1 group-has-[>:only-child]/bottom-nav-actions:sr-only">
        {children}
      </span>
    </>
  );
  return href === undefined ? (
    <ButtonPrimitive data-slot="bottom-nav-item" className={look} {...props}>
      {content}
    </ButtonPrimitive>
  ) : (
    <LinkPrimitive
      data-slot="bottom-nav-item"
      href={href}
      aria-label={props['aria-label']}
      className={look}
    >
      {content}
    </LinkPrimitive>
  );
}

export { BottomNav, BottomNavAction, BottomNavItem };
