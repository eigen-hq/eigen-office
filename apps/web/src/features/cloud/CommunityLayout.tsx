import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Outlet } from 'react-router';
import { PageAlignHere } from '@/features/pages';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useDotsStart } from '@/components/page-dots';
import { BarHandle } from '@/shell/BarHandle';
import { cn } from '@/lib/utils';
import { AreaContextMenu } from './components/AreaSettings';
import { CommunityColumn, useAreaMenu, useColumnWidth } from './components/CommunityColumn';
import { useCommunityFloat } from './components/CommunityFloat';
import { GroupDraftProvider, NewGroupPage, useGroupDraft } from './components/GroupDraft';
import { useGlideOpen } from '@/components/motion';
import { useCloud } from './hooks/useCloud';
import { useAreaWide, useCommunityOpen } from './hooks/useCommunity';
import { COMMUNITY_QUERY } from './lib/areas';

export { COMMUNITY_QUERY };

/** How far the column can be pulled, in px. */
const COLUMN_MIN = 192;
const COLUMN_MAX = 480;

/**
 * „Gemeinschaft“ (the user, 2026-12-21): a column at the page's left – its tabs „Bereiche“ and
 * „Chats“ in the first row, the names under them – and the area or chat open beside it, each its
 * own page with its head. Every other page as it is.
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
  const shown = open.shown && wide;
  const beside = shown && !floats;
  const [width, setWidth] = useColumnWidth();
  const menu = useAreaMenu();
  const { setOn, setBeside } = useCommunityFloat() ?? {};
  useEffect(() => {
    setOn?.(floats);
    setBeside?.(beside);
    return () => {
      setOn?.(false);
      setBeside?.(false);
    };
  }, [setOn, setBeside, floats, beside]);
  const column = {
    width,
    areaId: open.areaId,
    chatId: open.chatId,
    menuProps: menu.propsFor,
  };
  return (
    <>
      <div className={cn(shown && 'flex')}>
        {shown && <ColumnBeside open={beside} column={column} onWidth={setWidth} />}
        <div className={cn(shown && 'min-w-0 flex-1')}>
          {/* Beside the column a page's sheet stands on the title's edge, not in the window's middle. */}
          <PageAlignHere.Provider value={beside ? 'left' : null}>
            <CommunityPage beside={beside} />
          </PageAlignHere.Provider>
        </div>
      </div>
      <AreaContextMenu area={menu.area} at={menu.at} onClose={menu.close} />
    </>
  );
}

/** The room `BarHandle` takes after the column (`even`), in px. */
const HANDLE_ROOM = 16;

/** The column beside the page with its handle, gliding away as an area takes the whole page. */
function ColumnBeside({
  open,
  column,
  onWidth,
}: {
  open: boolean;
  column: Omit<ComponentProps<typeof CommunityColumn>, 'ref' | 'floating' | 'appear'>;
  onWidth: (width: number | null) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLElement>(null);
  const glide = useGlideOpen(open, column.width + HANDLE_ROOM);
  // Its list unfolds as the page opens; gliding back it is uncovered as it stands.
  const [was, setWas] = useState({ open, turned: false });
  if (was.open !== open) setWas({ open, turned: true });
  // No dots behind the names: they start after the column (the user, 2026-12-21).
  useDotsStart(boxRef, glide.there);
  if (!glide.there) return null;
  return (
    <div ref={boxRef} inert={!open} className={cn('flex', glide.className)} style={glide.style}>
      <CommunityColumn ref={columnRef} appear={!was.turned} {...column} />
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
