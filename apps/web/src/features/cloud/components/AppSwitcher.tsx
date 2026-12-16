import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { HeaderPopover } from '@/features/workspaces';
import { BRAND_NAME } from '@slider/shared';
import { APP_NAMES, desktopApp, windowForApp, useCurrentApp, type AppId } from '@/lib/apps';
import { routes } from '@/lib/routes';
import { Badge, cn, Icon, Logo, LogoMark, MenuHeading, MenuItem } from '@/ui';
import cloudMark from '../assets/cloud-mark.svg';
import senderMark from '../assets/sender-mark.svg';
import readerMark from '../assets/reader-mark.svg';
import writerMark from '../assets/writer-mark.svg';

/**
 * Cloud's mark, `width` px wide – the app's sign beside Slider's. It is the cloud (the brand's
 * „Cloud Mark“); the two boxes are the family's mark and stand on the website only.
 */
export function CloudMark({ width = 24 }: { width?: number }) {
  return (
    <img src={cloudMark} alt="" width={width} height={(width * 188) / 212} draggable={false} />
  );
}

/** Cloud's word mark, built like Slider's: the mark beside the word. */
export function CloudLogo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-fg', className)}>
      <CloudMark />
      <span className="text-lg font-semibold tracking-tight">Cloud</span>
    </span>
  );
}

/** Writer's mark and word mark, built like Cloud's. */
export function WriterMark({ width = 24 }: { width?: number }) {
  return <img src={writerMark} alt="" width={width} height={(width * 20) / 22} draggable={false} />;
}

export function WriterLogo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-fg', className)}>
      <WriterMark />
      <span className="text-lg font-semibold tracking-tight">Writer</span>
    </span>
  );
}

/** Reader's mark (a document – a page folded top left, a picture and lines – under the comment box) and word mark, built like Cloud's. */
export function ReaderMark({ width = 24 }: { width?: number }) {
  return (
    <img src={readerMark} alt="" width={width} height={(width * 191) / 208} draggable={false} />
  );
}

export function ReaderLogo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-fg', className)}>
      <ReaderMark />
      <span className="text-lg font-semibold tracking-tight">Reader</span>
    </span>
  );
}

/**
 * Sender's mark (two speech bubbles: a message, and one with reactions stacked on it) and word
 * mark, built like Cloud's.
 */
export function SenderMark({ width = 24 }: { width?: number }) {
  return (
    <img src={senderMark} alt="" width={width} height={(width * 158) / 173} draggable={false} />
  );
}

export function SenderLogo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-fg', className)}>
      <SenderMark />
      <span className="text-lg font-semibold tracking-tight">Sender</span>
    </span>
  );
}

/** Eigen's mark: three blocks, as on the website and in the platform's console. */
export function EigenMark({ size = 24 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} fill="currentColor" aria-hidden>
      <rect x="0" width="18" height="8" rx="1" />
      <path d="M0 11C0 10.4477 0.447715 10 1 10H17C17.5523 10 18 10.4477 18 11V17C18 17.5523 17.5523 18 17 18H1C0.447715 18 0 17.5523 0 17V11Z" />
      <path d="M32 31C32 31.5523 31.5523 32 31 32H9C8.44772 32 8 31.5523 8 31V25C8 24.4477 8.44772 24 9 24H23C23.5523 24 24 23.5523 24 23V9C24 8.44772 24.4477 8 25 8H31C31.5523 8 32 8.44772 32 9V31Z" />
    </svg>
  );
}

/**
 * A side bar's first row, as the console's (the user, 2026-12-16): Eigen's mark, „Eigen“, a stroke
 * and the app's name, no app mark; folded the mark alone.
 */
export function SuiteLogo({ app, folded = false }: { app: AppId; folded?: boolean }) {
  return (
    <span className="inline-flex items-center gap-3 text-fg">
      <EigenMark size={22} />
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

/** An app's word mark – top left on its pages and on the pages between the apps that lead to it. */
export function AppLogo({ app, className }: { app: AppId; className?: string }) {
  if (app === 'cloud') return <CloudLogo className={className} />;
  if (app === 'reader') return <ReaderLogo className={className} />;
  if (app === 'writer') return <WriterLogo className={className} />;
  if (app === 'sender') return <SenderLogo className={className} />;
  return <Logo tone="brand" className={className} />;
}

export interface AppEntry {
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
      mark: mark(<CloudMark width={22} />),
      to: routes.cloud(workspaceId),
      stage: 'Beta',
    },
    {
      id: 'slider',
      name: 'Slider',
      note: 'Präsentationen',
      mark: mark(<LogoMark width={22} />),
      to: routes.workspace(workspaceId),
      stage: 'Beta',
    },
    {
      id: 'writer',
      name: 'Writer',
      note: 'Dokumente',
      mark: mark(<WriterMark width={22} />),
      to: routes.documents(workspaceId),
      stage: 'Alpha',
    },
    {
      id: 'reader',
      name: 'Reader',
      note: 'PDFs',
      mark: mark(<ReaderMark width={22} />),
      to: routes.pdfs(workspaceId),
      stage: 'Alpha',
    },
    {
      id: 'sender',
      name: 'Sender',
      note: 'Nachrichten',
      mark: mark(<SenderMark width={22} />),
      to: routes.messages(workspaceId),
      stage: 'Beta',
    },
  ];
}

/**
 * Opens a page of an app – its start, a document, a PDF: in a desktop app of one app another one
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
 * The chevron beside the logo: the apps of one account – Cloud, Slider, Writer, Reader and
 * Sender – one click apart, in the same workspace. A menu built like the workspace
 * switcher beside it: one row per app, the open one picked. At the app's start the logo is part
 * of the button (`logo`).
 * In a desktop app of one app (Slider, Writer, Reader, Sender) the logo stands alone, no menu.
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
  /** The mark alone, which opens the menu – a folded side bar's 38px (`SideBarHead`). */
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
      triggerClassName={
        row
          ? 'flex h-9 w-full items-center gap-0.5 rounded-chip px-[7px] text-fg transition-colors hover:bg-hover aria-expanded:bg-hover'
          : compact
            ? 'flex h-9 w-[38px] items-center justify-center rounded-chip transition-colors hover:bg-hover aria-expanded:bg-hover'
            : logo
              ? 'flex h-9 items-center gap-0.5 rounded-control pl-1.5 text-fg transition-colors hover:bg-hover aria-expanded:bg-hover'
              : 'flex h-9 w-6 items-center justify-center rounded-chip text-fg-subtle transition-colors hover:bg-hover hover:text-fg aria-expanded:bg-hover aria-expanded:text-fg'
      }
      // In a side bar's first row rows of the bar under it, as wide as the bar – as its foot's
      // workspace menu (the user, 2026-12-16); elsewhere a panel.
      // Folded the same rows as marks alone: a column under the mark, as narrow as the bar, as
      // the folded foot's workspace menu (the user, 2026-12-16).
      {...(row
        ? { panelTone: 'bare' as const, panelClassName: 'w-full' }
        : compact
          ? { panelTone: 'bare' as const, panelClassName: 'w-[38px] items-center' }
          : { panelClassName: 'w-[min(280px,calc(100vw-32px))]' })}
      trigger={() =>
        row ? (
          <>
            {logo}
            <span className="ml-auto flex w-6 justify-center text-fg-subtle">
              <Icon name="expandMore" size={18} />
            </span>
          </>
        ) : compact ? (
          logo
        ) : logo ? (
          <>
            {logo}
            <span className="flex w-6 justify-center text-fg-subtle">
              <Icon name="expandMore" size={18} />
            </span>
          </>
        ) : (
          <Icon name="expandMore" size={18} />
        )
      }
    >
      {(close) =>
        compact ? (
          apps.map((each) => (
            <button
              key={each.id}
              type="button"
              aria-label={each.name}
              aria-current={each.id === app ? 'page' : undefined}
              title={each.stage ? `${each.name} | ${each.stage}` : each.name}
              className={cn(
                'flex h-9 w-[38px] items-center justify-center rounded-chip transition-colors hover:bg-hover',
                each.id === app && 'bg-hover',
              )}
              onClick={() => {
                close();
                openApp(each);
              }}
            >
              {each.stage === 'Alpha' ? (
                <span className="opacity-60 grayscale">{each.mark}</span>
              ) : (
                each.mark
              )}
            </button>
          ))
        ) : (
          <>
            {/* In a side bar its trigger says what this is: no heading, no note. */}
            {!row && <MenuHeading>Apps</MenuHeading>}
            <div className="flex flex-col gap-0.5">
              {apps.map((each) => (
                <MenuItem
                  key={each.id}
                  size={row ? 'bar' : 'sm'}
                  // Alpha: greyed, still a click away – one sees it is early before going there.
                  icon={
                    each.stage === 'Alpha' ? (
                      <span className="opacity-60 grayscale">{each.mark}</span>
                    ) : (
                      each.mark
                    )
                  }
                  selected={each.id === app}
                  trailing={each.stage && <Badge>{each.stage}</Badge>}
                  onClick={() => {
                    close();
                    openApp(each);
                  }}
                >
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
                </MenuItem>
              ))}
            </div>
          </>
        )
      }
    </HeaderPopover>
  );
}
