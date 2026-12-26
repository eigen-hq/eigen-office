import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { rowHeightClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { GLIDE_CLASS, groundColorClass } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { sidebarMenuButtonVariants } from '@/components/ui/sidebar';
import { SidebarSimpleIcon } from '@phosphor-icons/react';

/*
 * What Cloud's side bar is made of, so it looks and folds alike everywhere: the rows and the
 * button that folds the bar to its icons.
 */

/**
 * Folded in: the rows are their icons (the names their tooltips). Only where the bar stands
 * beside the page (`lg`) – as the panel that slides over it on narrow screens it keeps its names.
 */
export const SideBarFolded = createContext(false);
export const useSideBarFolded = () => use(SideBarFolded);

/** What a folded bar leaves out: names, counts, headings. */
export const sideBarHide = 'bar-beside:hidden';
/**
 * The bar itself: its width, open and folded – gliding between them as shadcn's sidebar does
 * (its `transition-[width] ease-linear`), as long as the app's movements take (`useMotionMs`,
 * the user, 2026-12-21). What the open bar shows stays laid out at the open width (`*:min-w-64`)
 * all the way and is cut at its edge (`overflow-x-clip`, shadcn's container cuts so too): opening,
 * it is uncovered as the bar widens; folding, covered as it narrows, and only then the icons
 * alone (`useFoldLook`) – nothing jumps on the way (the user, 2026-12-21: the bar „springt“,
 * the page glides). Clip, not hidden: up and down nothing is cut.
 */
export const sideBarNav = (folded: boolean, look: boolean = folded) =>
  cn(
    // A container (`@container`): its rows are cut at its width as it glides (`sideBarEdge`).
    'relative @container flex w-64 shrink-0 flex-col gap-1 overflow-x-clip',
    // Seitenleiste: its width glides (`GLIDE_CLASS`, timed by `useGlide`).
    GLIDE_CLASS,
    folded && 'bar-beside:w-8',
    // Open, or still folding: its parts at the open width, a row's count or chevron at its end
    // from the start, not a moment over its icon (the user, 2026-12-19).
    !look && '*:min-w-64',
    // Folded at rest nothing is cut: the number on an icon's corner reaches out of the bar (`IconDot`).
    look && 'bar-beside:overflow-x-visible',
  );

/** A folded row at rest: its icon's square, uncut – a number on its corner reaches out of it. */
export const sideBarFoldedRow =
  'bar-beside:w-8 bar-beside:overflow-visible bar-beside:[clip-path:none]';

/**
 * The bar's scrolling list, folded at rest: it cuts at its own edge, so that lies further out, over
 * the free strip to the page – which takes no press (its rows do).
 */
export const sideBarFoldedList =
  'bar-beside:pointer-events-none bar-beside:-mt-1 bar-beside:-mr-8 bar-beside:pt-1 bar-beside:pr-8 bar-beside:*:pointer-events-auto';

/**
 * A row's edge while the bar glides (the user, 2026-12-21: no hard edge): laid out at the open width,
 * it is cut where the bar ends now (`100cqw`, the bar is the container) with its own radius
 * (shadcn's `rounded-md`) – not straight by the bar's clip. At rest it is as wide as the bar: no cut.
 */
export const sideBarEdge =
  '[clip-path:inset(0_max(0px,calc(100%_-_100cqw))_0_0_round_var(--radius-md))]';

/**
 * How the bar looks while it glides (`sideBarNav`): opening, open at once – folding, open till its
 * width has arrived, then its icons alone.
 */
export function useFoldLook(folded: boolean, ms: number): boolean {
  const [look, setLook] = useState(folded);
  // Opening: open this very render, not one later.
  if (!folded && look) setLook(false);
  useEffect(() => {
    if (!folded) return;
    const done = window.setTimeout(() => setLook(true), ms);
    return () => window.clearTimeout(done);
  }, [folded, ms]);
  return folded && look;
}

/**
 * The bar is rows of shadcn's sidebar (`components/ui/sidebar`): each row its menu button as it
 * ships – 32px (`h-8`), `p-2`, its icon 16px, a mark (a person, an area, an agent, the
 * workspace) shadcn's avatar at `sm` (24px, inside the row's padding box), 4px between rows –
 * the app, each place, area and chat, the foot. Picked: primary; unread, bold. No numbers
 * of our own over it (the user, 2026-12-18: „keine eigenen Zahlen drüber“).
 */
export const sideBarRow = ({ isActive }: { isActive: boolean }, unread = false) =>
  cn(
    sidebarMenuButtonVariants(),
    // On a touch screen as high as a page's rows beside it.
    rowHeightClass,
    // The focus ring inside: the bar's list scrolls and would cut one drawn around it.
    'ring-inset',
    // Its width jumps with the bar's (`sideBarNav`): eased, the row was still 32px wide a moment
    // after unfolding and its count, chevron or plus (at its end) stood over its icon. Only its
    // colour goes with the ground.
    groundColorClass(isActive),
    // Cut round where the gliding bar ends (`sideBarEdge`).
    sideBarEdge,
    // Picked: primary – black ground, white icon and name in the light theme (the user,
    // 2026-12-19), under the pointer too. The ground is a part in the row (`GroundSlide`), coming
    // from the last one's: this row cuts nothing, the ground ends with the bar itself.
    isActive
      ? 'overflow-visible [clip-path:none] font-medium text-primary-foreground hover:bg-transparent hover:text-primary-foreground [&_[data-slot=sidebar-menu-badge]]:text-primary-foreground [&_svg]:text-primary-foreground'
      : unread
        ? 'font-semibold text-foreground'
        : 'text-muted-foreground',
  );

/**
 * A row's icon: filled (`weight="fill"`, the user, 2026-12-26), dark, picked or not, its name grey at
 * rest (the user, 2026-12-19) – the fold button
 * the only grey icon of the bar.
 */
export const sideBarIcon = 'size-4 shrink-0 text-foreground';

/**
 * Folds the bar to its icons and back – at its foot (`SideBarFoot`), on the rows' icons' axis open or folded (32px square, as a folded row).
 * Its icon filled as the rows'; no background.
 */
export function SideBarFoldButton({
  folded,
  onFold,
}: {
  folded: boolean;
  onFold: (folded: boolean) => void;
}) {
  return (
    <Button
      aria-label={folded ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
      size="icon"
      variant="ghost"
      aria-expanded={!folded}
      onPress={() => onFold(!folded)}
      title={folded ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
      // `aria-expanded` is the bar's, open as it rests – not a menu shown: no open look (ghost's
      // `aria-expanded:bg-muted` would back it always); ghost's hover stays. Grey as the rows'
      // icons at rest (`sideBarRow`), dark under the pointer.
      className="shrink-0 text-muted-foreground bar-over:hidden aria-expanded:not-hover:bg-transparent aria-expanded:not-hover:text-muted-foreground"
    >
      <SidebarSimpleIcon weight="fill" />
    </Button>
  );
}

/**
 * A row's mark (an avatar) in the icons' place and at their size (`size-4`, below shadcn's
 * smallest avatar – the user, 2026-12-19): its initials and its badge shrunk with it.
 */
export function SideBarMark({ children }: { children: ReactNode }) {
  return (
    <span className="flex size-4 shrink-0 items-center justify-center [&_[data-slot=avatar]]:size-4! [&_[data-slot=avatar-badge]]:size-1.5! [&_[data-slot=avatar-badge]]:ring-1! [&_[data-slot=avatar-fallback]]:text-[8px]!">
      {children}
    </span>
  );
}
