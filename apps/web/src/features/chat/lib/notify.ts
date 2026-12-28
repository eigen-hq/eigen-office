import {
  AI_NAME,
  mentionsAll,
  mentionsIn,
  messageRings,
  messageLine,
  type AccountAuthor,
  type AgentAvatarStyle,
  type ChatChannel,
  type ChatMessage,
  type NotifyAbout,
} from '@slider/shared';
import { agentIcon, personIcon } from '@/lib/notification-icon';
import { mayNotify } from '@/lib/notify-prefs';
import { t } from '@/lib/i18n';

/** The count on the installed web app's icon; an iPhone shows it only with notifications allowed. */
export function showBadge(count: number): void {
  if (count > 0) void navigator.setAppBadge?.(count).catch(() => {});
  else void navigator.clearAppBadge?.().catch(() => {});
}

/**
 * Whether a message is worth a notification: to oneself, in a group, or naming one – in a muted
 * conversation only what names one –, as far as one wants to be told (`useNotifyAbout`).
 */
export function worthTelling(
  channel: ChatChannel,
  message: ChatMessage,
  me: AccountAuthor,
  about: NotifyAbout,
): boolean {
  if (message.deleted || (!message.agent && message.author?.id === me.id)) return false;
  return messageRings(
    about,
    !channel.muted && (channel.kind === 'direct' || channel.kind === 'group'),
    mentionsIn(message.text, [me]).length > 0 || mentionsAll(message.text),
  );
}

/** The notification's title: who wrote, and where if not to oneself alone. */
function titleOf(channel: ChatChannel, message: ChatMessage): string {
  const who = message.ai ? AI_NAME : (message.agent?.title ?? message.author?.name ?? t('Jemand'));
  if (channel.kind === 'direct') return who;
  const where = channel.kind === 'channel' ? `#${channel.name}` : channel.name;
  return `${who} in ${where}`;
}

/**
 * One notification per conversation, with the avatar of who wrote: a newer one takes the older
 * one's place.
 */
export async function tell(
  channel: ChatChannel,
  message: ChatMessage,
  onOpen: () => void,
  /** How the workspace's agents look. */
  { agentAvatars }: { agentAvatars?: AgentAvatarStyle | undefined } = {},
): Promise<void> {
  if (!mayNotify()) return;
  const text = messageLine({ text: message.text, attachments: message.attachments });
  const icon = message.agent
    ? await agentIcon(message.agent.id, agentAvatars)
    : await personIcon(message.ai ? null : message.author);
  const notification = new Notification(titleOf(channel, message), {
    body: text.length > 180 ? `${text.slice(0, 179)}…` : text,
    icon,
    tag: `chat:${channel.id}`,
  });
  notification.onclick = () => {
    window.focus();
    onOpen();
    notification.close();
  };
}
