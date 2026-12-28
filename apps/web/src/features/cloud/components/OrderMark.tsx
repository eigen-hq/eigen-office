import type { CloudAgentOrder, CloudAgentOrderFrom } from '@slider/shared';
import {
  ArrowSquareOutIcon,
  ChatCircleIcon,
  CheckCircleIcon,
  CircleDashedIcon,
  ListChecksIcon,
  PhoneIcon,
  WarningCircleIcon,
  XCircleIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** How an order stands: its sign, and in words where it says nothing itself. */
export const ORDER_STATES: Record<CloudAgentOrder['state'], { icon: PhosphorIcon; label: string }> =
  {
    open: { icon: CircleDashedIcon, label: t('Offen') },
    failed: { icon: WarningCircleIcon, label: t('Nicht geschafft') },
    stopped: { icon: XCircleIcon, label: t('Gestoppt') },
    done: { icon: CheckCircleIcon, label: t('Fertig') },
  };

/** Where an order came from. */
export function orderFrom(from: CloudAgentOrderFrom | null): { icon: PhosphorIcon; label: string } {
  switch (from?.kind) {
    case 'todo':
      return { icon: ListChecksIcon, label: t('Aufgabe #{{number}}', { number: from.number }) };
    case 'call':
      return { icon: PhoneIcon, label: t('Anruf') };
    case 'app':
      return { icon: ArrowSquareOutIcon, label: t('Andere App') };
    default:
      return { icon: ChatCircleIcon, label: t('Chat') };
  }
}

/** The state's sign, named for screen readers. */
export function OrderMark({ state }: { state: CloudAgentOrder['state'] }) {
  const { icon: Glyph, label } = ORDER_STATES[state];
  return <Glyph role="img" aria-label={label} className="size-4 shrink-0" />;
}
