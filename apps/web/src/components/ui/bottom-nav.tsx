import type { ComponentProps, CSSProperties, ReactNode, Ref } from 'react';
import {
  Button as ButtonPrimitive,
  Link as LinkPrimitive,
  SharedElement,
  SharedElementTransition,
  type ButtonProps,
  type LinkProps,
} from 'react-aria-components';
import { Badge } from '@/components/ui/badge';
import { isApplePlatform } from '@/lib/platform';
import { cn } from '@/lib/utils';

/*
 * shadcn has no bar at a phone's lower edge: React Aria's Link (a place) and Button (what opens
 * over the page) side by side, icon over word. It floats over the page, which rolls on under it, and
 * looks as the phone's own (the user, 2026-12-23): on an iPhone Liquid Glass with a lozenge
 * behind the open place that slides to the next, elsewhere Material 3 – a tonal bar, a pill behind
 * the open place's icon. Both after Konsta UI (MIT, `Tabbar`), whose stylesheet would bring a
 * theme of its own. While it is there `--app-foot` is the room it takes (index.css).
 */

type BottomNavProps = ComponentProps<'nav'> & {
  /** Where a field floats over the bar (put there from elsewhere): a box in the bar's look, none while empty. */
  fieldRef?: Ref<HTMLDivElement>;
  /** Beside the folded bar, at the right: the open page's actions (put there from elsewhere), none while empty. */
  actionsRef?: Ref<HTMLDivElement> | undefined;
  /** The keyboard is there: the field alone, over it (`--keyboard`). */
  fieldOnly?: boolean;
  /** Down to a circle with the open place's icon, the field beside it; a press on it opens it again. */
  folded?: boolean;
  onUnfold?: () => void;
  unfoldLabel?: string;
  /** What the circle shows where no place is open. */
  foldedIcon?: ReactNode;
  /** How long folding takes: `--bottom-nav-ms`. */
  moveStyle?: CSSProperties;
};

function BottomNav({
  className,
  children,
  fieldRef,
  actionsRef,
  fieldOnly = false,
  folded = false,
  onUnfold,
  unfoldLabel,
  foldedIcon,
  moveStyle,
  ...props
}: BottomNavProps) {
  return (
    <div
      data-slot="bottom-nav"
      data-look={isApplePlatform() ? 'glass' : 'material'}
      data-folded={folded || undefined}
      style={moveStyle}
      // Under the side panels (`z-40`), which come up over it as sheets. The page fades out behind
      // it into the window's edge.
      // As high with a field as without: the page's change moves it as one picture (index.css).
      className="group/bottom-nav pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[calc(var(--bottom-nav-height)+var(--bottom-nav-gap))] bg-linear-to-t from-background to-transparent in-data-keyboard:bg-none"
    >
      <div className="absolute inset-x-4 bottom-(--bottom-nav-gap) in-data-keyboard:bottom-[calc(var(--keyboard)+0.5rem)]">
        {!fieldOnly && (
          <nav
            className={cn(
              'pointer-events-auto absolute bottom-0 left-0 flex h-(--bottom-nav-height) w-full overflow-clip rounded-full p-1',
              'transition-[width] duration-(--bottom-nav-ms) group-data-folded/bottom-nav:w-(--bottom-nav-height)',
              groundClass,
              className,
            )}
            {...props}
          >
            {/* Folded, no finger and no screen reader finds what is not seen. */}
            <div inert={folded} className="flex min-w-0 flex-1">
              <SharedElementTransition>{children}</SharedElementTransition>
            </div>
            {folded && (
              <ButtonPrimitive
                aria-label={unfoldLabel}
                onPress={onUnfold}
                className="absolute inset-0 flex items-center justify-center rounded-full ring-ring/50 outline-none ring-inset focus-visible:ring-[3px] [&_svg]:size-6"
              >
                {foldedIcon}
              </ButtonPrimitive>
            )}
          </nav>
        )}
        {/* Beside the bar, not in it: held, a field brings its own menu, not the bar's. The same
            element all the time – made anew it lost the focus, and with it the keyboard. */}
        <div
          ref={fieldRef}
          data-slot="bottom-nav-field"
          className={cn(
            'pointer-events-auto absolute right-0 bottom-[calc(var(--bottom-nav-height)+0.5rem)] left-0 h-(--row-height) rounded-full empty:hidden',
            'transition-[left,bottom,height] duration-(--bottom-nav-ms) group-data-folded/bottom-nav:bottom-0 group-data-folded/bottom-nav:left-16 group-data-folded/bottom-nav:h-(--bottom-nav-height)',
            // With the keyboard at once: the page is measured as it comes.
            'in-data-keyboard:bottom-0 in-data-keyboard:left-0 in-data-keyboard:transition-none',
            groundClass,
          )}
        />
        {/* Shown with the bar folded only, not over the keyboard nor beside an open search: as wide
            and as high as what is left of the bar, its `BottomNavAction`s as the places. */}
        <div
          ref={actionsRef}
          role="group"
          aria-label="Aktionen"
          data-slot="bottom-nav-actions"
          className={cn(
            'pointer-events-auto absolute right-0 bottom-0 left-16 flex h-(--bottom-nav-height) rounded-full p-1 empty:hidden in-data-keyboard:hidden',
            'group-has-[[data-slot=bottom-nav-field]:not(:empty)]/bottom-nav:hidden',
            'transition-opacity duration-(--bottom-nav-ms) starting:opacity-0',
            groundClass,
          )}
        />
      </div>
    </div>
  );
}

const groundClass = cn(
  'group-data-[look=glass]/bottom-nav:nav-glass',
  'group-data-[look=material]/bottom-nav:bg-secondary group-data-[look=material]/bottom-nav:shadow-lg',
);

// In glass the word is small as in an iPhone's own bar: the lozenge narrows towards its foot, and
// „Bereiche“ or „Agenten“ larger stood out of it (the user, 2026-12-23).
const itemClass =
  'relative isolate flex min-w-0 flex-1 flex-col items-center justify-center rounded-full text-xs font-medium text-foreground/70 ring-ring/50 outline-none transition-colors ring-inset focus-visible:ring-[3px] group-data-[look=glass]/bottom-nav:text-[0.625rem]/4 group-data-[look=material]/bottom-nav:gap-0.5 [&_svg]:pointer-events-none [&_svg]:size-6 [&_svg]:shrink-0';

type BottomNavItemProps = {
  icon: ReactNode;
  children: string;
  /** What is new there: on the icon's corner. */
  count?: number | undefined;
  /** Where one is. */
  isCurrent: boolean;
  className?: string;
} & (
  | (Omit<LinkProps, 'children' | 'className'> & { href: string })
  | (Omit<ButtonProps, 'children' | 'className'> & { href?: never })
);

function BottomNavItem({
  icon,
  children,
  count = 0,
  isCurrent,
  className,
  ...props
}: BottomNavItemProps) {
  const look = cn(itemClass, isCurrent && 'text-foreground', className);
  const content = (
    <>
      <span className="relative flex h-7 w-14 items-center justify-center group-data-[look=glass]/bottom-nav:h-6">
        <span
          aria-hidden
          data-here={isCurrent || undefined}
          className="absolute inset-0 -z-10 scale-x-50 rounded-full bg-foreground/15 opacity-0 transition-[scale,opacity] duration-200 ease-out group-data-[look=glass]/bottom-nav:hidden data-here:scale-x-100 not-in-data-folded:data-here:opacity-100"
        />
        {icon}
        {count > 0 && (
          <Badge className="absolute -top-1.5 left-8">{count > 99 ? '99+' : count}</Badge>
        )}
      </span>
      <span className="h-4 max-w-full truncate transition-[height,opacity] duration-(--bottom-nav-ms) group-data-folded/bottom-nav:h-0 group-data-folded/bottom-nav:opacity-0">
        {children}
      </span>
    </>
  );
  return (
    // The mark stands beside the link, not in it: made anew with it, it stayed where it slid from.
    <div
      data-here={isCurrent || undefined}
      // Folded, the others give their room to the open one, gone before they lie on each other.
      className="relative isolate flex min-w-0 flex-1 transition-[flex-grow,opacity] duration-(--bottom-nav-ms) not-data-here:group-data-folded/bottom-nav:grow-0 not-data-here:group-data-folded/bottom-nav:opacity-0"
    >
      <SharedElement
        name="here"
        isVisible={isCurrent}
        className="pointer-events-none absolute inset-0 -z-10 rounded-full bg-foreground/10 transition-[translate,width,height,opacity] duration-200 ease-out group-data-folded/bottom-nav:opacity-0 group-data-[look=material]/bottom-nav:hidden"
      />
      {props.href !== undefined ? (
        <LinkPrimitive
          data-slot="bottom-nav-item"
          aria-current={isCurrent ? 'page' : undefined}
          className={look}
          {...props}
        >
          {content}
        </LinkPrimitive>
      ) : (
        <ButtonPrimitive data-slot="bottom-nav-item" className={look} {...props}>
          {content}
        </ButtonPrimitive>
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
    'aria-expanded:bg-foreground/10 disabled:opacity-50 data-pressed:bg-foreground/10',
    isOn && 'bg-foreground/10 text-foreground',
    className,
  );
  const content = (
    <>
      <span className="flex h-7 items-center justify-center group-data-[look=glass]/bottom-nav:h-6">
        {icon}
      </span>
      <span className="h-4 max-w-full truncate">{children}</span>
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
