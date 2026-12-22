import type { CloudAgentOrder, CloudAgentOrderFrom } from '@slider/shared';
import {
  ArrowSquareOutIcon,
  ChatCircleIcon,
  CheckCircleIcon,
  CircleHalfIcon,
  HandPalmIcon,
  ListChecksIcon,
  PhoneIcon,
  WarningCircleIcon,
  XCircleIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

/** How an order stands: its sign, and in words where it says nothing itself. */
export const ORDER_STATES: Record<CloudAgentOrder['state'], { icon: PhosphorIcon; label: string }> =
  {
    waiting: { icon: HandPalmIcon, label: 'Wartet auf dich' },
    working: { icon: CircleHalfIcon, label: 'Arbeitet' },
    interrupted: { icon: WarningCircleIcon, label: 'Unterbrochen' },
    failed: { icon: WarningCircleIcon, label: 'Nicht geschafft' },
    stopped: { icon: XCircleIcon, label: 'Gestoppt' },
    done: { icon: CheckCircleIcon, label: 'Fertig' },
  };

/** Where an order came from. */
export function orderFrom(from: CloudAgentOrderFrom | null): { icon: PhosphorIcon; label: string } {
  switch (from?.kind) {
    case 'todo':
      return { icon: ListChecksIcon, label: `Aufgabe #${from.number}` };
    case 'call':
      return { icon: PhoneIcon, label: 'Anruf' };
    case 'app':
      return { icon: ArrowSquareOutIcon, label: 'Andere App' };
    default:
      return { icon: ChatCircleIcon, label: 'Chat' };
  }
}

/** The state's sign, named for screen readers. */
export function OrderMark({ state }: { state: CloudAgentOrder['state'] }) {
  const { icon: Glyph, label } = ORDER_STATES[state];
  return <Glyph role="img" aria-label={label} className="size-4 shrink-0" />;
}
