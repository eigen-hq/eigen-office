import { useId, type ReactNode } from 'react';
import type { Attachment } from '@slider/shared';
import type { Attachments } from '@/features/attachments';
import { Composer } from '@/features/chat';
import type { DraftTarget } from '@/lib/drafts';
import { useAgentAttachments } from '../hooks/useAgentAttachments';
import { t } from '@/lib/i18n';

/**
 * The field an agent is written to: the chats' (`Composer`) – a chat with an agent is written as one
 * with people (files, a recorded video, Enter sends) – handed the agent's files and draft.
 */
export function AgentComposer({
  workspaceId,
  keep,
  autoFocus = false,
  top = false,
  attach: given,
  ...props
}: {
  /** Where files put on the message go up – with it, the clip, pasting and recording are there. */
  workspaceId?: string;
  /** What is written and not sent is kept under this key (`Entwürfe`) and comes back here. */
  keep?: { key: string; target: DraftTarget };
  placeholder: string;
  /** Nothing is sent right now: an order is being placed. */
  busy?: boolean;
  autoFocus?: boolean;
  /**
   * At a page's top, beside its buttons (`Agenten`): a field as high as they are and
   * dressed as every other field there (`TextField`). Otherwise the slim one under a conversation.
   */
  top?: boolean;
  /** `false`: refused – the text and the files go back into the field. */
  onSend: (text: string, attachments: Attachment[]) => Promise<boolean>;
  /** Something is being written – as often as a key is pressed. */
  onTyping?: () => void;
  /** Esc in the field – where the page has one (back, on „Neu“); else the field keeps it. */
  onEscape?: () => void;
  /** ↑ in an empty field: one's last message changed, as in every conversation. */
  onEditLast?: () => void;
  /** In the row under the words: whom it goes to (`AgentOrder`). */
  leading?: ReactNode;
  /**
   * The files on the message, where the page holds them (`useAgentAttachments`) – files dropped on the
   * whole chat go there. Otherwise its own.
   */
  attach?: Attachments;
  /** The clip stands in the phone's bar (`BarFiles`), as in every conversation. */
  filesInBar?: boolean;
}) {
  const own = useAgentAttachments(given ? undefined : workspaceId, keep?.key);
  const attach = given ?? own;
  // Nothing kept: a key of its own, so the field never shows another one's draft.
  const unkept = useId();
  return (
    <Composer
      {...props}
      conversationId={keep?.key ?? unkept}
      target={keep?.target}
      keepDraft={!!keep}
      label={t('Nachricht an den Agenten')}
      ownEmoji
      people={[]}
      attach={attach}
      variant={top ? 'top' : 'float'}
      focusOnOpen={autoFocus}
    />
  );
}
