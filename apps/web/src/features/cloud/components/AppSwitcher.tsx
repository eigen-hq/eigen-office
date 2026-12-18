import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { HeaderPopover } from '@/features/workspaces';
import { BRAND_NAME } from '@slider/shared';
import { APP_NAMES, desktopApp, windowForApp, useCurrentApp, type AppId } from '@/lib/apps';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { Icon } from '@/components/icon';
import { Logo, LogoMark } from '@/components/logo';
import { AppMark } from './AppMark';
import { Badge } from '@/components/ui/badge';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import type { Key } from 'react-aria-components';

/**
 * A side bar's first row, as the console's (the user, 2026-12-16): Eigen's mark, „Eigen“, a stroke
 * and the app's name, no app mark; folded the mark alone.
 */
export function SuiteLogo({ app, folded = false }: { app: AppId; folded?: boolean }) {
  return (
    <span className="inline-flex items-center gap-3 text-fg">
      <LogoMark width={16} />
      {!folded && (
        <>
          <span className="text-lg font-semibold tracking-tight">{BRAND_NAME}</span>
          <span className="border-l border-hairline-strong pl-3 text-lg leading-none text-fg-muted">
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

/** The family's apps in a workspace, as the switcher lists them (the command panel too). */
export function suiteApps(workspaceId: string): AppEntry[] {
  return [
    {
      id: 'cloud',
      name: 'Cloud',
      note: 'Dateien',
      mark: mark(<AppMark app="cloud" width={20} />),
      to: routes.cloudApp(workspaceId),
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
      // The padding hangs out to the left, so the logo stands where the link's does – on the
      // wrapper, so the panel opens flush with the button's hover, not 6px inside it.
      className={
        row
          ? 'w-full'
          : compact
            ? undefined
            : logo
              ? '-ml-1.5'
              : 'flex shrink-0 items-center gap-0.5'
      }
      // In the side bar shadcn's ghost button, as every row of it (`sideBarRow`).
      triggerSize={row ? 'default' : compact ? 'icon' : undefined}
      triggerClassName={
        row
          ? 'w-full justify-start gap-0.5 pr-[5px] pl-[7px] text-fg'
          : compact
            ? 'justify-start pl-[7px]'
            : logo
              ? 'flex h-9 items-center gap-0.5 rounded-control pl-1.5 text-fg aria-expanded:bg-hover'
              : 'flex h-9 w-6 items-center justify-center rounded-chip text-fg-subtle aria-expanded:bg-hover aria-expanded:text-fg'
      }
      // In a side bar's first row rows of the bar under it, as wide as the bar – as its foot's
      // workspace menu (the user, 2026-12-16); elsewhere a panel.
      // Folded the same rows as marks alone: a column under the mark, as narrow as the bar, as
      // the folded foot's workspace menu (the user, 2026-12-16).
      {...(row
        ? { panelTone: 'bare' as const, panelClassName: 'w-(--trigger-width)' }
        : compact
          ? { panelTone: 'bare' as const, panelClassName: 'w-8 items-center' }
          : { panelClassName: 'w-[min(280px,calc(100vw-32px))]' })}
      trigger={() =>
        row ? (
          <>
            {logo}
            <span className="ml-auto flex w-6 justify-center text-fg-subtle">
              <Icon name="expandMore" size={16} />
            </span>
          </>
        ) : compact ? (
          logo
        ) : logo ? (
          <>
            {logo}
            <span className="flex w-6 justify-center text-fg-subtle">
              <Icon name="expandMore" size={16} />
            </span>
          </>
        ) : (
          <Icon name="expandMore" size={16} />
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
            className={cn('flex flex-col gap-0.5 p-0', compact && 'items-center')}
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
        if (compact)
          return list((each) => (
            <ListBoxItem
              key={each.id}
              id={each.id}
              textValue={each.name}
              variant="icon"
              aria-label={each.name}
            >
              <span title={each.stage ? `${each.name} | ${each.stage}` : each.name}>
                {markOf(each)}
              </span>
            </ListBoxItem>
          ));
        return (
          <>
            {/* In a side bar its trigger says what this is: no heading, no note. */}
            {!row && <p className="px-1.5 py-1 text-xs font-medium text-muted-foreground">Apps</p>}
            {list((each) => (
              <ListBoxItem
                key={each.id}
                id={each.id}
                textValue={each.name}
                className={cn(row && 'h-9 gap-2.5')}
              >
                <span
                  className={cn(
                    'flex shrink-0 items-center justify-center',
                    // The mark at its own 20px: the item shrinks an svg without a size to 16.
                    row && '-mx-[4px] size-6 [&_svg]:size-5!',
                  )}
                >
                  {markOf(each)}
                </span>
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className={cn('truncate', each.stage === 'Alpha' && 'text-fg-subtle')}>
                    {each.name}
                  </span>
                  {!row && (
                    <span
                      className={cn(
                        'shrink-0 text-xs',
                        each.stage === 'Alpha' ? 'text-fg-faint' : 'text-fg-subtle',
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
