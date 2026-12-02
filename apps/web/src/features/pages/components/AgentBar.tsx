import type { Attachment, WriterAiProposal, WriterAnchor } from '@slider/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { useAttachments } from '@/features/attachments';
import { Composer } from '@/features/sender';
import {
  fetchDocumentAiProposals,
  moveDocumentAiProposal,
  stopDocumentAiProposal,
  writerKeys,
} from '@/lib/api';
import { Button, IconButton } from '@/ui';
import { askPageAi } from '../lib/agent';

/*
 * The page's agent: a bar floating at the bottom while the page is written in. What is put there
 * – typed, spoken (a voice memo), filmed, files – goes to the document's AI as a comment at the
 * caret, as Writer's ✨ does; its change comes in as a step like anyone's typing and is one step to
 * take back („Rückgängig“). The field is the one every AI is written to (Sender's `Composer`).
 */

const BUSY = new Set<WriterAiProposal['status']>(['running']);

/**
 * As wide as the page column allows, centred over it – not over the window with the side bar.
 * Measured after the commit (not in a layout effect): the column's ref is set after its children's.
 */
function useColumn(frame: RefObject<HTMLElement | null>) {
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      setBox({ left: rect.left + rect.width / 2, width: rect.width });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [frame]);
  return box;
}

export interface AgentBarProps {
  workspaceId: string;
  /** The page's document. */
  documentId: string;
  /** Where what is typed and put on is kept until sent. */
  keep: string;
  placeholder: string;
  notify: (message: string, tone: 'danger') => void;
  /** The page's column: the bar stands centred under it. */
  frame: RefObject<HTMLElement | null>;
  /** What is typed in the page, sent now: the AI reads the file. */
  flush?: () => void;
  /** The caret or the words picked in the page, in the file's lines. */
  anchor?: () => WriterAnchor | null;
  /** Back into the page (Esc). */
  onLeave?: () => void;
  /** Asked before the page opened (a note made from Notizen): how it goes is shown. */
  asked?: string | null;
  /** When it was asked to be shown: shown again each time this changes (the same page opened anew). */
  askedAt?: string | null;
  /** What stands over the bar, centred with it (the page's drawing tools). */
  above?: ReactNode;
}

export function AgentBar({
  workspaceId,
  documentId,
  keep: draft,
  placeholder,
  notify,
  frame,
  flush,
  anchor,
  onLeave,
  asked: askedBefore = null,
  askedAt = null,
  above,
}: AgentBarProps) {
  const queryClient = useQueryClient();
  const column = useColumn(frame);
  const attach = useAttachments({
    workspaceId,
    keep: draft,
    onError: (message) => notify(message, 'danger'),
  });
  const [asking, setAsking] = useState(false);
  const [askedId, setAskedId] = useState<string | null>(askedBefore);
  const [shownAt, setShownAt] = useState(askedAt);
  if (askedAt !== shownAt) {
    setShownAt(askedAt);
    if (askedBefore) setAskedId(askedBefore);
  }

  const aiKey = writerKeys.aiProposals(documentId);
  const proposals = useQuery({
    queryKey: aiKey,
    queryFn: () => fetchDocumentAiProposals(documentId),
    enabled: askedId !== null,
    // The page's live stream tells when it is done; asked again now and then in case it did not.
    refetchInterval: (query) =>
      query.state.data?.some((each) => each.id === askedId && BUSY.has(each.status))
        ? 2_000
        : false,
  });
  const asked = proposals.data?.find((each) => each.id === askedId) ?? null;
  const keep = (saved: WriterAiProposal) =>
    queryClient.setQueryData<WriterAiProposal[]>(aiKey, (list) => [
      ...(list ?? []).filter((each) => each.id !== saved.id),
      saved,
    ]);

  /** The field's words and files – refused, they go back into it. */
  const send = async (body: string, files: Attachment[]) => {
    setAsking(true);
    try {
      // The AI reads the file: what was typed a moment ago goes first.
      flush?.();
      const proposal = await askPageAi(documentId, {
        body,
        attachments: files.map((one) => one.id),
        anchor: anchor?.() ?? null,
      });
      keep(proposal);
      setAskedId(proposal.id);
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Die KI ist nicht erreichbar.', 'danger');
      return false;
    } finally {
      setAsking(false);
    }
  };
  const act = (request: Promise<WriterAiProposal>, failed: string) =>
    request.then(keep, (error: unknown) =>
      notify(`${failed}: ${error instanceof Error ? error.message : 'nicht erreichbar'}`, 'danger'),
    );

  const name = asked?.author.name ?? 'Die KI';
  const status: ReactNode =
    asking && !asked ? null : asked?.status === 'running' ? (
      <>
        <span className="min-w-0 flex-1 truncate">{name} ändert die Seite …</span>
        <Button
          variant="ghost"
          size="sm"
          icon="stop"
          onClick={() => void act(stopDocumentAiProposal(asked.id), 'Nicht abgebrochen')}
        >
          Stopp
        </Button>
      </>
    ) : asked?.status === 'applied' || asked?.status === 'answered' ? (
      <>
        <span className="min-w-0 flex-1 line-clamp-2">{asked.summary || 'Erledigt.'}</span>
        {asked.status === 'applied' && (
          <Button
            variant="ghost"
            size="sm"
            icon="undo"
            onClick={() =>
              void act(moveDocumentAiProposal(asked.id, 'revert'), 'Nicht zurückgenommen')
            }
          >
            Rückgängig
          </Button>
        )}
      </>
    ) : asked?.status === 'reverted' ? (
      <>
        <span className="min-w-0 flex-1 truncate">Zurückgenommen.</span>
        <Button
          variant="ghost"
          size="sm"
          icon="redo"
          onClick={() => void act(moveDocumentAiProposal(asked.id, 'reapply'), 'Nicht angewendet')}
        >
          Wieder anwenden
        </Button>
      </>
    ) : asked?.status === 'failed' ? (
      <span className="min-w-0 flex-1 text-danger">{asked.error ?? 'Das hat nicht geklappt.'}</span>
    ) : asked?.status === 'stopped' ? (
      <span className="min-w-0 flex-1">Abgebrochen.</span>
    ) : null;

  if (!column) return null;
  return (
    <div
      className="pointer-events-none fixed bottom-4 z-(--z-chrome) flex -translate-x-1/2 flex-col items-center gap-2"
      style={{ left: column.left, width: Math.max(0, column.width - 32) }}
    >
      {above}
      {status && (
        <div
          role="status"
          className="glass-elevated pointer-events-auto flex min-h-11 w-full max-w-[720px] items-center gap-2 rounded-control py-1 pr-1 pl-3 text-body text-fg-muted"
        >
          {status}
          <IconButton
            icon="close"
            label="Ausblenden"
            size="compact"
            onClick={() => setAskedId(null)}
          />
        </div>
      )}
      <div className="pointer-events-auto w-full max-w-[720px]">
        <Composer
          conversationId={draft}
          keepDraft={false}
          label="Nachricht an die KI"
          placeholder={placeholder}
          people={[]}
          attach={attach}
          maxHeight={160}
          focusOnOpen={false}
          typeInto={false}
          busy={asking}
          onEscape={onLeave}
          onSend={send}
        />
      </div>
    </div>
  );
}
