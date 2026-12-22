import { PopoverHeader, PopoverTitle } from '@/components/ui/popover';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { HeaderPopover } from '@/features/workspaces';
import { BRAND_NAME } from '@slider/shared';
import { APP_NAMES, desktopApp, windowForApp, useCurrentApp, type AppId } from '@/lib/apps';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { Logo, LogoMark } from '@/components/logo';
import { AppMark } from './AppMark';
import { Badge } from '@/components/ui/badge';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import type { Key } from 'react-aria-components';
import { CaretDownIcon } from '@phosphor-icons/react';
import { SidebarMenuButton } from '@/components/ui/sidebar';
import { useFrameWipe } from '@/components/motion';
import {
  sideBarFoldedRow,
  sideBarHide,
  sideBarInked,
  sideBarRow,
  sideBarTurningRow,
  useSideBarFolded,
} from '@/shell/SideBar';

/**
 * A side bar's first row, as the console's (the user, 2026-12-16): Eigen's mark, „Eigen“, a stroke
 * and the app's name, no app mark; folded the mark alone.
 */
export function SuiteLogo({ app, folded = false }: { app: AppId; folded?: boolean }) {
  return (
    <span className="inline-flex items-center gap-3 text-foreground">
      <LogoMark width={16} />
      {!folded && (
        <>
          <span className="text-lg font-semibold tracking-tight">{BRAND_NAME}</span>
          <span className="border-l border-border pl-3 text-lg text-muted-foreground">
            {APP_NAMES[app]}
          </span>
        </>
      )}
    </span>
  );
}

/**
 * An app's word mark – top left on its pages and on the pages between the apps that lead to it:
 * Eigen's mark beside the app's name (Cloud and Sender have no marks of their own).
 */
export function AppLogo({ app, className }: { app: AppId; className?: string }) {
  return <Logo word={APP_NAMES[app]} className={className} />;
}

interface AppEntry {
  id: AppId;
  name: string;
  note: string;
  mark: ReactNode;
  to: string;
  /** Still being built: „Alpha“ (early) or „Beta“ (nearly there) at the row's end. */
  stage?: 'Alpha' | 'Beta';
}

/** A mark in the row's icon place, as wide as a workspace's picture. */
const mark = (child: ReactNode) => (
  <span className="flex size-6 shrink-0 items-center justify-center">{child}</span>
);

/** The family's apps in a workspace, as the switcher lists them. */
export function suiteApps(workspaceId: string): AppEntry[] {
  return [
    {
      id: 'cloud',
      name: APP_NAMES.cloud,
      note: 'Dateien',
      mark: mark(<AppMark app="cloud" width={20} />),
      // „Gemeinschaft“ first (the user, 2026-12-22).
      to: routes.cloudAppAreas(workspaceId),
      stage: 'Beta',
    },
    {
      id: 'sender',
      name: 'Sender',
      note: 'Nachrichten',
      mark: mark(<AppMark app="sender" width={20} />),
      to: routes.messages(workspaceId),
      stage: 'Beta',
    },
  ];
}

/**
 * Opens a page of an app – its start: in a desktop app of one app another one
 * opens beside it, as itself; everywhere else in the same window.
 */
export function useOpenApp() {
  const app = useCurrentApp();
  const navigate = useNavigate();
  return (entry: Pick<AppEntry, 'id' | 'to'>) => {
    const other = entry.id === app ? null : windowForApp(entry.id);
    if (other) other.go(entry.to);
    else void navigate(entry.to);
  };
}

/**
 * The chevron beside the logo: the apps of one account – Cloud and Sender – one click apart, in
 * the same workspace. A menu built like the workspace
 * switcher beside it: one row per app, the open one picked. At the app's start the logo is part
 * of the button (`logo`).
 * In a desktop app of one app (Sender) the logo stands alone, no menu.
 * Everywhere else – the browser, the web app installed (Cloud, the one there is), Cloud's desktop
 * app – the menu switches between the apps in the same window.
 */
export function AppSwitcher({
  workspaceId,
  logo,
  link,
  compact = false,
  row = false,
}: {
  workspaceId: string | null;
  /** The mark alone, which opens the menu – a folded side bar's 32px (`SideBarHead`). */
  compact?: boolean;
  /** A side bar's first row, its whole width: the logo, the chevron at its end (`SideBarHead`). */
  row?: boolean;
  /** Elsewhere: the logo as a link, before the chevron – the menu opens flush with its left. */
  link?: ReactNode;
  /**
   * At the app's start, where the logo has nowhere to lead: the logo itself, which then opens
   * the menu together with the chevron – one button, like the workspace switcher's.
   */
  logo?: ReactNode;
}) {
  const app = useCurrentApp();
  const openApp = useOpenApp();
  if (!workspaceId) return link ?? null;
  // A desktop app's window is one app: another opens in a window of its own (`windowForApp`).
  if (desktopApp) return link ?? logo ?? null;

  const apps = suiteApps(workspaceId);

  return (
    <HeaderPopover
      label="App wechseln"
      before={link}
      className={row ? 'w-full' : undefined}
      // In the side bar shadcn's sidebar menu button, as every row of it (`sideBarRow`); folded
      // its icon mode (`w-8`, as a folded row).
      sideBarRow={row || compact}
      triggerClassName={row ? 'text-foreground' : compact ? 'w-8' : undefined}
      trigger={() =>
        row ? (
          <>
            {logo}
            <CaretDownIcon className="ml-auto" />
          </>
        ) : compact ? (
          logo
        ) : logo ? (
          <>
            {logo}
            <CaretDownIcon />
          </>
        ) : (
          <CaretDownIcon />
        )
      }
    >
      {(close) => {
        // One of the apps picked, the open one ticked (as `PickList`): a press opens one and
        // closes the menu – on the open one too (its tick goes off for a moment: the press).
        const pick = (key: Key) => {
          const each = apps.find((one) => one.id === key);
          if (!each) return;
          close();
          openApp(each);
        };
        const list = (children: (each: AppEntry) => ReactNode) => (
          <ListBox
            aria-label="Apps"
            selectionMode="single"
            selectedKeys={[app]}
            escapeKeyBehavior="none"
            autoFocus
            onSelectionChange={(keys) => {
              if (keys === 'all') return;
              pick([...keys][0] ?? app);
            }}
          >
            {apps.map(children)}
          </ListBox>
        );
        // Alpha: greyed, still a click away – one sees it is early before going there.
        const markOf = (each: AppEntry) =>
          each.stage === 'Alpha' ? (
            <span className="opacity-60 grayscale">{each.mark}</span>
          ) : (
            each.mark
          );
        return (
          <>
            {/* In a side bar its trigger says what this is: no heading, no note. */}
            {!row && (
              <PopoverHeader>
                <PopoverTitle>Apps</PopoverTitle>
              </PopoverHeader>
            )}
            {list((each) => (
              <ListBoxItem key={each.id} id={each.id} textValue={each.name}>
                <span className="flex shrink-0 items-center justify-center">{markOf(each)}</span>
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span
                    className={cn('truncate', each.stage === 'Alpha' && 'text-muted-foreground')}
                  >
                    {each.name}
                  </span>
                  {!row && (
                    <span
                      className={cn(
                        'shrink-0 text-xs',
                        each.stage === 'Alpha' ? 'text-muted-foreground' : 'text-muted-foreground',
                      )}
                    >
                      {each.note}
                    </span>
                  )}
                </span>
                {each.stage && <Badge variant="secondary">{each.stage}</Badge>}
              </ListBoxItem>
            ))}
          </>
        );
      }}
    </HeaderPopover>
  );
}

/**
 * The apps as the side bar's rows (the user, 2026-12-21): the logo turns the bar to them – no
 * menu over it –, a press on one (or on the logo again) turns it on to that app's bar. The open
 * one picked, as a place; folded their marks alone. Turning, each wipes inside its row, as
 * the bar's rows do (`useFrameWipe`).
 */
export function SideBarApps({
  workspaceId,
  leaving,
  onPick,
}: {
  workspaceId: string;
  /** The app just left for another: still the picked one as these turn away. */
  leaving?: AppId | null;
  /** Picked: whether it opens another app here (its bar comes in anew). */
  onPick: (other: boolean) => void;
}) {
  const app = useCurrentApp();
  const openApp = useOpenApp();
  const folded = useSideBarFolded();
  return (
    <div role="list" aria-label="Apps" className="flex flex-col gap-1">
      {suiteApps(workspaceId).map((each) => (
        <div key={each.id} role="listitem" className="flex">
          <AppRow
            isActive={each.id === (leaving ?? app)}
            title={folded ? each.name : undefined}
            onPress={() => {
              onPick(each.id !== app && !desktopApp);
              openApp(each);
            }}
          >
            <AppMark app={each.id} width={16} />
            <span className={cn('truncate', folded && sideBarHide)}>{each.name}</span>
            {each.stage && (
              <Badge variant="secondary" className={cn('ml-auto', folded && sideBarHide)}>
                {each.stage}
              </Badge>
            )}
          </AppRow>
        </div>
      ))}
    </div>
  );
}

/** An app's row: what is in it wipes inside it while the bar turns. */
function AppRow({
  isActive,
  title,
  onPress,
  children,
}: {
  isActive: boolean;
  /** Folded: the name under the pointer. */
  title: string | undefined;
  onPress: () => void;
  children: ReactNode;
}) {
  const folded = useSideBarFolded();
  const { wiping, content } = useFrameWipe(isActive);
  return (
    <SidebarMenuButton
      aria-current={isActive ? 'page' : undefined}
      title={title}
      className={cn(
        (wiping ? sideBarTurningRow : sideBarRow)({ isActive }),
        'p-0',
        folded && sideBarFoldedRow,
      )}
      onPress={onPress}
    >
      <span
        {...content}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-2 self-stretch p-2',
          content.className,
          wiping && sideBarInked,
        )}
      >
        {children}
      </span>
    </SidebarMenuButton>
  );
}
