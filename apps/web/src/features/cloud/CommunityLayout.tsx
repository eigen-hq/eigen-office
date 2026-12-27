import { useEffect, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router';
import { CallPagePlace, useCallsOrNull } from '@/features/calls';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { AreaContextMenu } from './components/AreaSettings';
import { AreasColumn, useAreaMenu } from './components/AreasColumn';
import { COLUMN_WIDTH } from './components/ColumnFrame';
import { useCommunityFloat } from './components/CommunityFloat';
import { GroupDraftPage, GroupDraftProvider, useGroupDraft } from './components/GroupDraft';
import { TeamColumn } from './components/TeamColumn';
import { useGlideOpen } from '@/components/motion';
import { useCloud } from './hooks/useCloud';
import { useAreaWide, useCommunityOpen } from './hooks/useCommunity';
import { COMMUNITY_QUERY } from './lib/areas';

/**
 * Around „Bereiche“ and „Team“ (the user, 2026-12-21; two pages since 2026-12-22): a column at the
 * page's left with the areas or the chats, and the one open beside it, each its own page with its
 * head. Every other page as it is.
 */
export function Component() {
  return (
    <GroupDraftProvider>
      <Community />
    </GroupDraftProvider>
  );
}

function Community() {
  const ui = useCloud();
  const open = useCommunityOpen();
  const wide = useMediaQuery(COMMUNITY_QUERY);
  const { draft } = useGroupDraft();
  const areaWide = useAreaWide();
  // An area over the whole page (`AreaWideButton`): the column comes floating from the side bar
  // (`CommunityFloat`). What is typed or picked in it – an area's name, a new group's people –
  // brings it back beside the page meanwhile.
  const floats = !!areaWide?.wide && !ui.areaDraft && !ui.areaNaming && !draft;
  const list = wide ? open.list : null;
  const shown = !!list;
  const beside = shown && !floats;
  const menu = useAreaMenu();
  const callLarge = useLargeCall();
  const { setOn, setBeside } = useCommunityFloat();
  useEffect(() => {
    setOn(floats);
    setBeside(beside);
    return () => {
      setOn(false);
      setBeside(false);
    };
  }, [setOn, setBeside, floats, beside]);
  return (
    <>
      <div className={cn(shown && 'flex')}>
        {shown && (
          <ColumnBeside open={beside}>
            {list === 'team' ? (
              <TeamColumn chatId={open.chatId} />
            ) : (
              <AreasColumn areaId={open.areaId} menuProps={menu.propsFor} />
            )}
          </ColumnBeside>
        )}
        <div className={cn('relative', shown && 'min-w-0 flex-1')}>
          <CallPagePlace />
          {/* Under a large call nothing of the page takes a key or a click. */}
          <div inert={callLarge}>
            <CommunityPage beside={beside} />
          </div>
        </div>
      </div>
      <AreaContextMenu area={menu.area} at={menu.at} onClose={menu.close} />
    </>
  );
}

/** Whether a call lies over the page. Going to another page makes it small: one wants to see that. */
function useLargeCall(): boolean {
  const calls = useCallsOrNull();
  const { pathname } = useLocation();
  const setExpanded = calls?.setExpanded;
  useEffect(() => setExpanded?.(false), [setExpanded, pathname]);
  return !!calls?.expanded;
}

/** Between the column and the page, as between the side bar and the page, in px. */
const COLUMN_GAP = 16;

/** The column beside the page, gliding away as an area takes the whole page. */
function ColumnBeside({
  open,
  children,
}: {
  open: boolean;
  /** The column: „Bereiche“'s or „Team“'s. */
  children: ReactNode;
}) {
  const glide = useGlideOpen(open, COLUMN_WIDTH + COLUMN_GAP);
  if (!glide.there) return null;
  return (
    <div inert={!open} className={cn('flex', glide.className)} style={glide.style}>
      {children}
    </div>
  );
}

/** The page beside the column – a new group's while one is drafted there (`GroupDraft`). */
function CommunityPage({ beside }: { beside: boolean }) {
  const { draft } = useGroupDraft();
  return draft && beside ? <GroupDraftPage draft={draft} /> : <Outlet />;
}
