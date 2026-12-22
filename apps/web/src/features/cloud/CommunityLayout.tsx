import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Outlet, useLocation } from 'react-router';
import { CallPagePlace, useCallsOrNull } from '@/features/calls';
import { PageAlignHere } from '@/features/pages';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useDotsStart } from '@/components/page-dots';
import { BarHandle } from '@/shell/BarHandle';
import { cn } from '@/lib/utils';
import { AreaContextMenu } from './components/AreaSettings';
import { AreasColumn, useAreaMenu } from './components/AreasColumn';
import { useColumnWidth } from './components/ColumnFrame';
import { useCommunityFloat } from './components/CommunityFloat';
import { GroupDraftProvider, NewGroupPage, useGroupDraft } from './components/GroupDraft';
import { TeamColumn } from './components/TeamColumn';
import { useGlideOpen } from '@/components/motion';
import { useCloud } from './hooks/useCloud';
import { useAreaWide, useCommunityOpen } from './hooks/useCommunity';
import { COMMUNITY_QUERY } from './lib/areas';

export { COMMUNITY_QUERY };

/** How far the column can be pulled, in px. */
const COLUMN_MIN = 192;
const COLUMN_MAX = 480;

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
  const [width, setWidth] = useColumnWidth();
  const menu = useAreaMenu();
  const callLarge = useLargeCall();
  const { setOn, setBeside } = useCommunityFloat() ?? {};
  useEffect(() => {
    setOn?.(floats);
    setBeside?.(beside);
    return () => {
      setOn?.(false);
      setBeside?.(false);
    };
  }, [setOn, setBeside, floats, beside]);
  return (
    <>
      <div className={cn(shown && 'flex')}>
        {shown && (
          <ColumnBeside open={beside} width={width} onWidth={setWidth}>
            {(column) =>
              list === 'team' ? (
                <TeamColumn {...column} width={width} chatId={open.chatId} />
              ) : (
                <AreasColumn
                  {...column}
                  width={width}
                  areaId={open.areaId}
                  menuProps={menu.propsFor}
                />
              )
            }
          </ColumnBeside>
        )}
        <div className={cn('relative', shown && 'min-w-0 flex-1')}>
          <CallPagePlace />
          {/* Beside the column a page's sheet stands on the title's edge, not in the window's middle. */}
          <PageAlignHere.Provider value={beside ? 'left' : null}>
            {/* Under a large call nothing of the page takes a key or a click. */}
            <div inert={callLarge}>
              <CommunityPage beside={beside} />
            </div>
          </PageAlignHere.Provider>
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

/** The room `BarHandle` takes after the column (`even`), in px. */
const HANDLE_ROOM = 16;

/** The column beside the page with its handle, gliding away as an area takes the whole page. */
function ColumnBeside({
  open,
  width,
  onWidth,
  children,
}: {
  open: boolean;
  width: number;
  onWidth: (width: number | null) => void;
  /** The column: „Bereiche“'s or „Team“'s. */
  children: (column: { ref: Ref<HTMLElement>; appear: boolean }) => ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLElement>(null);
  const glide = useGlideOpen(open, width + HANDLE_ROOM);
  // Its list unfolds as the page opens; gliding back it is uncovered as it stands.
  const [was, setWas] = useState({ open, turned: false });
  if (was.open !== open) setWas({ open, turned: true });
  // No dots behind the names: they start after the column (the user, 2026-12-21).
  useDotsStart(boxRef, glide.there);
  if (!glide.there) return null;
  return (
    <div ref={boxRef} inert={!open} className={cn('flex', glide.className)} style={glide.style}>
      {children({ ref: columnRef, appear: !was.turned })}
      {/* Between the names and the page, as between Post's list and a mail. */}
      <BarHandle
        axis="x"
        before
        even
        label="Breite der Liste"
        target={columnRef}
        min={COLUMN_MIN}
        max={() => COLUMN_MAX}
        onSize={onWidth}
        onReset={() => onWidth(null)}
      />
    </div>
  );
}

/** The page beside the column – a new group's while one is drafted there (`GroupDraft`). */
function CommunityPage({ beside }: { beside: boolean }) {
  const { draft } = useGroupDraft();
  return draft && beside ? <NewGroupPage draft={draft} /> : <Outlet />;
}
