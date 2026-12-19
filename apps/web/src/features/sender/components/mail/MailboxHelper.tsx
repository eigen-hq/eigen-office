import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { mailKeys, useCloudAgent, useOrderCloudAgent } from '@/lib/api';
import { AgentAvatar, AgentChat, AgentComposer, LoadFailed } from '@/features/cloud';
import { Icon } from '@/components/icon';
import { useSender } from '../../hooks/useSender';
import { Button, LinkButton } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

/** The order the helping agent starts with – the person's words, in the chat as theirs. */
const helpOrder = (said: string) =>
  `Hilf mir, unter „Postfächer“ ein Postfach hinzuzufügen: ${said}`;

/**
 * The agent beside „Neues Postfach“ (as „Verbindungen“' helper under its field): a line to say
 * where the mailbox lies, then its chat right here – it looks up the servers and puts them into
 * the form (`prepare_mailbox`, read back as `useMailPrepared`); the password the person types
 * there (no tool takes one). Stays open on reload and back (`?agent=`).
 */
export function MailboxHelper() {
  const ui = useSender();
  const order = useOrderCloudAgent(ui.workspace.id);
  const [params, setParams] = useSearchParams();
  const agentId = params.get('agent');
  if (!agentId) {
    return (
      // shadcn's card as it ships: its title and description in its head, the field under them.
      <Card role="region" aria-label="Agent hilft beim Einrichten" size="sm">
        <CardHeader>
          <CardTitle role="heading" aria-level={2} className="flex items-center gap-2">
            <Icon name="autoAwesome" size={20} className="text-muted-foreground" />
            Mit einem Agenten einrichten
          </CardTitle>
          <CardDescription>
            Sag, wo dein Postfach liegt – er sucht die Server heraus und trägt sie ins Formular ein.
            Dein Passwort trägst du selbst ins Formular ein.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <AgentComposer
            top
            placeholder="Wo liegt dein Postfach? Etwa: bei Strato, info@firma.de"
            busy={order.isPending}
            workspaceId={ui.workspace.id}
            onSend={(text, attachments) => {
              return order.mutateAsync({ text: helpOrder(text), attachments }).then(
                (agent) => {
                  setParams(
                    (now) => {
                      now.set('agent', agent.id);
                      return now;
                    },
                    { replace: true },
                  );
                  return true;
                },
                (error: Error) => {
                  ui.notify(error.message, 'danger');
                  return false;
                },
              );
            }}
          />
        </CardContent>
      </Card>
    );
  }
  return (
    <Helper
      key={agentId}
      agentId={agentId}
      onClose={() =>
        setParams(
          (now) => {
            now.delete('agent');
            return now;
          },
          { replace: true },
        )
      }
    />
  );
}

function Helper({ agentId, onClose }: { agentId: string; onClose: () => void }) {
  const ui = useSender();
  const queryClient = useQueryClient();
  const found = useCloudAgent(ui.workspace.id, agentId);
  const agent = found.data;
  // What it got ready stands in the form as soon as it has answered.
  const updated = agent?.updatedAt;
  const running = agent?.running;
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: mailKeys.prepared(ui.workspace.id) });
  }, [queryClient, ui.workspace.id, updated, running]);
  return (
    // shadcn's card: the agent in its head (title, description, its buttons as the card's action).
    <Card role="region" aria-label="Agent hilft beim Einrichten" size="sm">
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-2">
          {agent ? (
            <AgentAvatar id={agent.id} size={24} />
          ) : (
            <Icon name="autoAwesome" size={20} className="text-muted-foreground" />
          )}
          <span className="truncate">{agent?.title ?? 'Agent hilft beim Einrichten'}</span>
        </CardTitle>
        <CardDescription>Passwort nur ins Formular</CardDescription>
        <CardAction className="flex items-center gap-2">
          <LinkButton href={ui.agentPath(agentId)} variant="ghost" className="max-sm:hidden">
            Als Agent öffnen
          </LinkButton>
          <Button
            aria-label="Schließen"
            size="icon"
            onPress={onClose}
            variant="ghost"
            title="Schließen"
          >
            <Icon name="close" />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex h-110 min-h-0 flex-col">
          {found.isPending ? (
            <div aria-hidden className="bg-surface-1 min-h-0 flex-1 rounded-xl" />
          ) : !agent ? (
            <LoadFailed
              message={found.error?.message ?? 'Diesen Agenten gibt es nicht.'}
              onRetry={() => void found.refetch()}
            />
          ) : (
            <AgentChat agent={agent} chat={agent.chats[0] ?? null} />
          )}
        </div>
      </CardContent>
    </Card>
  );
}
