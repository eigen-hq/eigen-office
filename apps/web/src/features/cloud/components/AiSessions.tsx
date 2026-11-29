import type { WriterAiAsk } from '@slider/shared';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { PAGE_AGENT_STATE, type PageAgentArrival } from '@/features/pages';
import { useSenderOrNull } from '@/features/sender';
import { routes } from '@/lib/routes';
import { cn, Icon } from '@/ui';
import { useAiSessions } from '../hooks/ai-sessions';
import { appFor } from '../lib/kinds';
import { AgentAvatar } from './AgentAvatar';

/*
 * What of one's own the AI does – one's agents and one's asks of a page's or a document's AI –
 * at ✨ in the header (user 2026-11-28: „auf der Seite sehen, wo ich bin, dass da gearbeitet
 * wird … und gucken, was er jetzt von mir will“). The stars show that something works or waits
 * (`AiButton` `working`/`waiting`); their panel lists it on top (`AiSessions`), each row opening
 * where it lives. No list in the side bar: that was a second listing beside the chats.
 */

/** What an ask of a page's AI says of itself. */
const ASK_STATES: Record<WriterAiAsk['status'], string> = {
  running: 'Arbeitet',
  applied: 'Erledigt',
  answered: 'Hat geantwortet',
  failed: 'Hat nicht geklappt',
  stopped: 'Abgebrochen',
  reverted: 'Zurückgenommen',
};

/**
 * The top of ✨'s panel while anything of one's own works, waits or just came back: a row each,
 * its state and what it asks or said; a pick opens where it lives and closes the panel.
 */
export function AiSessions({
  workspaceId,
  onPicked,
}: {
  workspaceId: string;
  onPicked: () => void;
}) {
  const { agents, asks } = useAiSessions(workspaceId);
  const headingId = useId();
  // In Sender an agent opens as its conversation there, elsewhere on its page in Cloud.
  const sender = useSenderOrNull();
  if (agents.length === 0 && asks.length === 0) return null;
  return (
    <section
      aria-labelledby={headingId}
      className="flex max-h-[40%] shrink-0 flex-col overflow-y-auto border-b border-hairline px-3 py-2"
    >
      <h3 id={headingId} className="px-2 py-1 text-xs font-medium text-fg-subtle">
        Agenten
      </h3>
      <ul className="flex flex-col">
        {agents.map((agent) => (
          <li key={agent.id}>
            <SessionRow
              to={sender?.agentPath(agent.id) ?? routes.cloudAgent(workspaceId, agent.id)}
              leading={
                <AgentAvatar id={agent.id} size={24} working={agent.running} className="mt-px" />
              }
              title={agent.title}
              state={
                agent.asking
                  ? 'Wartet auf dich'
                  : agent.running
                    ? 'Arbeitet'
                    : agent.interrupted
                      ? 'Unterbrochen'
                      : agent.ended === 'failed'
                        ? 'Hat nicht geklappt'
                        : agent.ended === 'stopped'
                          ? 'Abgebrochen'
                          : 'Erledigt'
              }
              said={agent.asking ?? (agent.running ? null : agent.summary)}
              tone={agent.asking ? 'waiting' : agent.ended === 'failed' ? 'danger' : undefined}
              onPicked={onPicked}
            />
          </li>
        ))}
        {asks.map((ask) => {
          const page = appFor({ name: ask.fileName, fileType: null }, false) === 'page';
          return (
            <li key={ask.id}>
              <SessionRow
                to={
                  page
                    ? routes.cloudPage(workspaceId, ask.documentId)
                    : routes.document(ask.documentId, ask.commentId)
                }
                // A page opens in Bearbeiten with the ask's state in its bar.
                state={ASK_STATES[ask.status]}
                linkState={
                  page
                    ? { [PAGE_AGENT_STATE]: { asked: ask.id } satisfies PageAgentArrival }
                    : undefined
                }
                leading={
                  <span className="relative mt-px flex size-6 shrink-0 items-center justify-center rounded-control bg-surface-2 text-fg-muted">
                    <Icon name={page ? 'description' : 'article'} size={16} />
                    {ask.status === 'running' && (
                      <span
                        aria-hidden
                        className="ai-rim pointer-events-none absolute -inset-[1.5px] rounded-[inherit]"
                      />
                    )}
                  </span>
                }
                title={ask.title}
                said={ask.status === 'failed' ? ask.error : ask.summary || null}
                tone={ask.status === 'failed' ? 'danger' : undefined}
                onPicked={onPicked}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SessionRow({
  to,
  linkState,
  leading,
  title,
  state,
  said,
  tone,
  onPicked,
}: {
  to: string;
  linkState?: unknown;
  leading: ReactNode;
  title: string;
  state: string;
  said: string | null;
  tone?: 'waiting' | 'danger' | undefined;
  onPicked: () => void;
}) {
  return (
    <Link
      to={to}
      state={linkState}
      onClick={onPicked}
      className="flex items-start gap-2.5 rounded-control px-2 py-1.5 transition-colors hover:bg-hover focus-visible:-outline-offset-2"
    >
      {leading}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body leading-4.5 text-fg">{title}</span>
        <span className="line-clamp-2 text-xs text-fg-muted">
          <span
            className={cn(
              tone === 'waiting' && 'font-medium text-fg',
              tone === 'danger' && 'text-danger',
            )}
          >
            {state}
          </span>
          {said && ` | ${said}`}
        </span>
      </span>
    </Link>
  );
}
