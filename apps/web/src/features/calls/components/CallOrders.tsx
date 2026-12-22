import type { CallOrder } from '@slider/shared';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import {
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react';

/**
 * What the agent in the call noted for agents of their own and what was sent: a noted one waits,
 * quietly – its ✓ („Losschicken“) or „Schick … los“ sends it, ✕ or „Verwirf …“ drops it; what
 * someone told it to do now was sent at once. A sent one shows what its agent does and opens it. In the dock: a well under the tiles.
 */
export function CallOrders({
  orders,
  onAnswer,
  onOpen,
}: {
  orders: CallOrder[];
  onAnswer: (orderId: string, send: boolean) => void;
  onOpen: (agentId: string, orderId?: string | null) => void;
}) {
  if (orders.length === 0) return null;
  return (
    <section aria-label="Aufträge aus dem Anruf" className="flex flex-col gap-0.5">
      <p className="px-1.5 pt-0.5 text-xs text-muted-foreground">Aufträge</p>
      <ul className="flex max-h-44 flex-col overflow-y-auto">
        {orders.map((order) => (
          <li key={order.id} className="flex items-center gap-2 px-1.5 py-1">
            <Mark state={order.state} />
            <div className="min-w-0 flex-1" title={order.text}>
              {order.agentId ? (
                <InlineButton
                  onPress={() => onOpen(order.agentId!, order.chatId)}
                  className="block max-w-full truncate text-left"
                >
                  {order.title}
                </InlineButton>
              ) : (
                <p className="truncate text-sm font-medium text-foreground">{order.title}</p>
              )}
              <p
                className={cn(
                  'truncate text-xs',
                  order.state === 'failed' ? 'text-destructive' : 'text-muted-foreground',
                )}
              >
                {order.state === 'proposed'
                  ? 'Vorgemerkt | ✓ schickt es los'
                  : order.state === 'running'
                    ? (order.doing ??
                      `Läuft${order.sentBy ? ` | von ${firstName(order.sentBy.name)}` : ''}`)
                    : order.state === 'done'
                      ? (order.doing ?? 'Fertig')
                      : (order.error ?? 'Ließ sich nicht losschicken')}
              </p>
            </div>
            {order.state === 'proposed' && (
              <>
                <Button
                  size="icon-xs"
                  aria-label="Losschicken"
                  onPress={() => onAnswer(order.id, true)}
                  title="Losschicken"
                >
                  <CheckIcon />
                </Button>
                <Button
                  size="icon-xs"
                  aria-label="Verwerfen"
                  onPress={() => onAnswer(order.id, false)}
                  variant="ghost"
                  title="Verwerfen"
                >
                  <XIcon />
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const firstName = (name: string) => name.split(' ')[0] ?? name;

function Mark({ state }: { state: CallOrder['state'] }) {
  if (state === 'running')
    return (
      <span className="flex size-4 shrink-0 items-center justify-center" aria-label="Läuft">
        <span className="size-2 rounded-full bg-foreground" />
      </span>
    );
  const Glyph =
    state === 'proposed' ? ClockIcon : state === 'done' ? CheckCircleIcon : WarningCircleIcon;
  return (
    <Glyph
      role="img"
      aria-label={
        state === 'proposed' ? 'Vorgemerkt' : state === 'done' ? 'Fertig' : 'Fehlgeschlagen'
      }
      className={cn(
        'size-4 shrink-0',
        state === 'proposed' && 'text-muted-foreground',
        state === 'done' && 'text-green-600',
        state === 'failed' && 'text-destructive',
      )}
    />
  );
}
