import { useState } from 'react';
import type { CloudAgentAsk } from '@slider/shared';
import { useDecideCloudAgentAsk } from '@/lib/api/cloud-agents';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Item, ItemActions, ItemContent } from '@/components/ui/item';
import {
  CheckIcon,
  CopyIcon,
  EnvelopeSimpleOpenIcon,
  LinkSimpleIcon,
  PaperPlaneRightIcon,
  SignOutIcon,
  TrashIcon,
  UserPlusIcon,
  WarningCircleIcon,
  XIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

/** The button's icon for what it does. */
const VERB_ICONS: Record<string, PhosphorIcon> = {
  Löschen: TrashIcon,
  Senden: PaperPlaneRightIcon,
  Entfernen: XIcon,
  Verlassen: SignOutIcon,
  Abbestellen: EnvelopeSimpleOpenIcon,
  Freigeben: LinkSimpleIcon,
  Hinzufügen: UserPlusIcon,
  Kopieren: CopyIcon,
};

function VerbIcon({ verb }: { verb: string }) {
  const Glyph = VERB_ICONS[verb] ?? CheckIcon;
  return <Glyph data-icon="inline-start" />;
}

/**
 * What an agent wants done that cannot be undone or reaches out, under its answer: a question
 * with „Abbrechen“ and the button that does it – only for the person whose rights it runs with;
 * the others see it waiting for them. Decided, one line says what came of it. A refusal goes to
 * `onError` (a toast where the page has one), else it stands under the card (in a call's dock).
 */
export function AgentAsks({
  workspaceId,
  agentId,
  asks,
  onError,
  className,
}: {
  workspaceId: string;
  agentId: string;
  asks: CloudAgentAsk[];
  onError?: (message: string) => void;
  className?: string;
}) {
  const decide = useDecideCloudAgentAsk(workspaceId, agentId);
  const [refused, setRefused] = useState<{ id: string; message: string } | null>(null);
  const choose = (ask: CloudAgentAsk, confirm: boolean) => {
    setRefused(null);
    decide.mutate(
      { ask, confirm },
      {
        onError: (error) =>
          onError ? onError(error.message) : setRefused({ id: ask.id, message: error.message }),
      },
    );
  };
  return (
    <ul className={cn('mt-2 flex flex-col gap-2', className)}>
      {asks.map((ask) => (
        <li key={ask.id} role="group" aria-label={ask.text}>
          <Item variant="muted" size="sm">
            <ItemContent className="min-w-0">
              <span
                className={cn(
                  'text-sm',
                  ask.state === 'open' ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                {ask.text}
              </span>
              {ask.state === 'failed' && ask.result && (
                <p className="text-xs text-destructive">{ask.result}</p>
              )}
              {refused?.id === ask.id && (
                <p className="text-xs text-destructive">{refused.message}</p>
              )}
            </ItemContent>
            <ItemActions>
              {ask.state !== 'open' ? (
                <span
                  className={cn(
                    'flex items-center gap-1 text-xs',
                    ask.state === 'failed' ? 'text-destructive' : 'text-muted-foreground',
                  )}
                >
                  {ask.state === 'done' ? (
                    <CheckIcon className="size-4 shrink-0" />
                  ) : ask.state === 'failed' ? (
                    <WarningCircleIcon className="size-4 shrink-0" />
                  ) : (
                    <XIcon className="size-4 shrink-0" />
                  )}
                  {ask.state === 'done'
                    ? ask.doneWord
                    : ask.state === 'failed'
                      ? 'Ging nicht'
                      : 'Abgebrochen'}
                </span>
              ) : ask.mine ? (
                <span className="flex gap-2">
                  <Button variant="ghost" onPress={() => choose(ask, false)}>
                    Abbrechen
                  </Button>
                  <Button
                    variant={ask.verb === 'Löschen' ? 'destructive' : 'default'}
                    onPress={() => choose(ask, true)}
                  >
                    <VerbIcon verb={ask.verb} />
                    {ask.verb}
                  </Button>
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">Wartet auf {ask.by.name}</span>
              )}
            </ItemActions>
          </Item>
        </li>
      ))}
    </ul>
  );
}
