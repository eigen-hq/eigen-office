import { searchFold } from '@slider/shared';
import type { Draft } from '@/lib/drafts';
import type { DraftEntry, DraftPlace } from '../hooks/useWorkspaceDrafts';
import { markupPlain } from './markup';
import {
  ChatCircleIcon,
  EnvelopeSimpleIcon,
  PencilSimpleIcon,
  PersonSimpleTaiChiIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** A draft's words in one line – a new mail without any yet: to whom it goes. */
export const summary = (draft: Draft) =>
  // A chat's words without their marks; a mail's as written.
  (draft.target?.kind.startsWith('mail') ? draft.text : markupPlain(draft.text))
    .replace(/\s+/g, ' ')
    .trim() ||
  (draft.target?.kind === 'mail-new' && draft.target.to.trim()
    ? t('An {{to}}', { to: draft.target.to.trim() })
    : '');

/** The kinds a list of drafts is filtered by – as the side bar names them; to-dos have none. */
export const DRAFT_KINDS = [
  { value: 'all', label: t('Alle'), icon: PencilSimpleIcon },
  { value: 'chats', label: t('Chats'), icon: ChatCircleIcon },
  { value: 'agents', label: t('Agenten'), icon: PersonSimpleTaiChiIcon },
  { value: 'mails', label: t('Mails'), icon: EnvelopeSimpleIcon },
] as const satisfies readonly { value: string; label: string; icon: PhosphorIcon }[];
export type DraftKind = (typeof DRAFT_KINDS)[number]['value'];

/** Which of them a draft is – its row's icon, as the tab over the list. */
export const kindOf = (place: DraftPlace): Exclude<DraftKind, 'all'> =>
  place.kind === 'conversation'
    ? 'chats'
    : place.kind === 'mail' || place.kind === 'mail-new'
      ? 'mails'
      : 'agents';

/** The drafts of a kind with every word of the search in their place's name or their text. */
export function draftsOf(entries: readonly DraftEntry[], kind: DraftKind, query: string) {
  const words = searchFold(query.trim()).split(/\s+/).filter(Boolean);
  return entries.filter(
    (entry) =>
      (kind === 'all' || kindOf(entry.place) === kind) &&
      words.every((word) => searchFold(`${entry.name} ${summary(entry.draft)}`).includes(word)),
  );
}
