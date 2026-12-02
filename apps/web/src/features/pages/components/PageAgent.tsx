import type { WriterOpened } from '@slider/shared';
import type { Editor } from '@tiptap/core';
import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { PAGE_AGENT_STATE, type PageAgentArrival } from '../lib/agent';
import type { PageLines } from '../lib/lines';
import { anchorOf } from '../lib/look';
import { AgentBar } from './AgentBar';
import { usePageHost } from './PageHost';

/*
 * The agent bar on a page in Bearbeiten: what is typed, spoken (a voice memo) or filmed there goes
 * to the page's AI at the caret.
 */

/** The page as the agent sees it: its file's lines, and what is typed sent at once. */
export interface PageLook {
  lines: PageLines;
  flush(): void;
}

export interface PageAgentProps {
  editor: Editor;
  sync: RefObject<PageLook | null>;
  document: WriterOpened['document'];
  frame: RefObject<HTMLElement | null>;
  /** Over the bar: the page's drawing tools. */
  tools?: ReactNode;
}

export function PageAgent({ editor, sync, document: file, frame, tools }: PageAgentProps) {
  const host = usePageHost();
  // Arrived with an ask to show (the side bar's „Agenten“) – again on the page already open: kept
  // with the arrival's key, then taken out of the history (a reload asks nothing again).
  const location = useLocation();
  const navigate = useNavigate();
  const fresh = (location.state as Record<string, unknown> | null)?.[PAGE_AGENT_STATE] as
    PageAgentArrival | undefined;
  const [arrival, setArrival] = useState<(PageAgentArrival & { key: string }) | null>(() =>
    fresh ? { ...fresh, key: location.key } : null,
  );
  if (fresh && arrival?.key !== location.key) setArrival({ ...fresh, key: location.key });
  useEffect(() => {
    if (!fresh) return;
    void navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [fresh, location.pathname, location.search, navigate]);
  return (
    <AgentBar
      workspaceId={file.workspaceId}
      documentId={file.id}
      keep={`page-agent:${file.id}`}
      placeholder="Sag der KI, was sich an der Seite ändern soll"
      notify={host.notify}
      asked={arrival?.asked ?? null}
      askedAt={arrival?.key ?? null}
      frame={frame}
      above={tools}
      flush={() => sync.current?.flush()}
      anchor={() => {
        const page = sync.current;
        return page ? anchorOf(editor, page.lines) : null;
      }}
      onLeave={() => editor.commands.focus()}
    />
  );
}
