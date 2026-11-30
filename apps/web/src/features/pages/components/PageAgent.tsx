import type { WriterOpened } from '@slider/shared';
import type { Editor } from '@tiptap/core';
import { use, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { VoiceBarView, VoiceContext } from '@/features/viewer';
import { DocumentVoiceProvider, useWriterVoice, type DocumentVoiceLook } from '@/features/writer';
import { ringColor } from '@/lib/accent';
import { useMe } from '@/lib/api';
import { IconButton } from '@/ui';
import { PAGE_AGENT_STATE, type PageAgentArrival } from '../lib/agent';
import type { PageLines } from '../lib/lines';
import { anchorOf, lineAt, linesInView, showLine } from '../lib/look';
import { AgentBar } from './AgentBar';
import { usePageHost } from './PageHost';

/*
 * The agent bar with speaking: the page's document session (`DocumentVoiceProvider`, as Writer's)
 * looks at the page through its lines – the blocks in the window, under the pointer, the caret –,
 * and the microphone in the bar turns it into the voice bar until what was said is sent.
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
  const look = useMemo<DocumentVoiceLook>(
    () => ({
      sample: (pointer) => {
        const page = sync.current;
        if (!page) return { paragraphs: [], pointer: null, selection: null };
        const anchor = anchorOf(editor, page.lines);
        return {
          paragraphs: linesInView(editor, page.lines).slice(0, 120),
          pointer: pointer ? lineAt(editor, page.lines, pointer.x, pointer.y) : null,
          selection: anchor && {
            paragraphId: anchor.paragraphId,
            start: anchor.start,
            end: anchor.end,
            text: anchor.quote,
          },
        };
      },
      show: (lineId) => {
        const page = sync.current;
        if (page) showLine(editor, page.lines, lineId);
      },
    }),
    [editor, sync],
  );
  return (
    <DocumentVoiceProvider
      documentId={file.id}
      mayComment={file.permissions.canComment}
      look={look}
      onOpen={(item) => {
        if (item.paragraphId) look.show(item.paragraphId);
      }}
    >
      <Bar
        editor={editor}
        sync={sync}
        document={file}
        frame={frame}
        arrival={arrival}
        tools={tools}
      />
    </DocumentVoiceProvider>
  );
}

function Bar({
  editor,
  sync,
  document: file,
  frame,
  arrival,
  tools,
}: PageAgentProps & { arrival: (PageAgentArrival & { key: string }) | null }) {
  const host = usePageHost();
  // Inside `DocumentVoiceProvider`, always there.
  const voice = use(VoiceContext)!;
  const speaking = useWriterVoice();
  const me = useMe().data?.viewer.author;
  const open = voice.status !== 'off' || voice.error !== null;
  const ai = speaking?.ai;
  // Made from Notizen by its microphone: listening starts as soon as it can.
  const spoke = useRef(false);
  const canSpeak = !!speaking?.available;
  const { status, toggle } = voice;
  useEffect(() => {
    if (!arrival?.speak || spoke.current || !canSpeak || status !== 'off') return;
    spoke.current = true;
    toggle();
  }, [arrival, canSpeak, status, toggle]);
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
      voice={
        speaking?.available && ai && me
          ? {
              button: (
                <IconButton
                  icon="mic"
                  label={`Mit ${ai.name} sprechen`}
                  title={`Mit ${ai.name} sprechen – zeig dabei mit der Maus oder dem Cursor, was du meinst`}
                  size="compact"
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => {
                    // What was typed is in the file before the first words reach the AI.
                    sync.current?.flush();
                    voice.toggle();
                  }}
                />
              ),
              bar: open ? (
                <VoiceBarView
                  host={{
                    aiAuthor: ai,
                    color: ringColor(me.color),
                    place: (item) => (item.threadId === item.commentId ? 'Kommentar' : 'Ergänzung'),
                    open: (item) => {
                      if ('paragraphId' in item && item.paragraphId) speaking.open(item);
                    },
                    hint: `Geh durch die Seite und zeig mit der Maus oder dem Cursor, was du meinst. Fertige Gedanken gehen sofort an ${ai.name}. Senden beendet das Zuhören, was du gesagt hast, wird noch fertig bearbeitet. Auch: „geh zum Abschnitt …“, „vergiss das“, „mach das rückgängig“, „Stopp“.`,
                    listAbove: true,
                    className: 'pointer-events-auto relative w-full max-w-[720px] @container',
                  }}
                />
              ) : null,
            }
          : undefined
      }
    />
  );
}
