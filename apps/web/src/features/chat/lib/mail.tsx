import {
  BRAND_COLORS,
  emailDomain,
  type MailRuleSender,
  orgDomain,
  type MailRule,
  type MailRuleKind,
  type MailRuleMatch,
  mailGroupName,
  mailName,
  mailThreadKind,
  type AccountAuthor,
  type MailPerson,
  type MailMessage,
  type MailThread,
  type MailThreadSummary,
  type ChatAgent,
  type ChatChannel,
} from '@slider/shared';
import { byLatest } from './direct';
import { pinnedFirst } from './pins';
import { asGroup, type MenuAction } from '@/components/action-menu';
import {
  ArrowUUpLeftIcon,
  EnvelopeSimpleIcon,
  ShieldIcon,
  UserMinusIcon,
  WarningOctagonIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** What a person of a mail is called, a group conversation's name – as the server sorts by. */
export { mailGroupName, mailName } from '@slider/shared';

/**
 * A person of a mail as an author, for their picture and name: a colleague as they are in the
 * workspace, anyone else in a colour of their address.
 */
export function mailAuthor(
  person: Pick<MailPerson, 'name' | 'address'> & { userId?: string | null },
  people: readonly AccountAuthor[],
): AccountAuthor {
  const colleague = person.userId ? people.find((each) => each.id === person.userId) : undefined;
  if (colleague) return colleague;
  let hash = 0;
  for (const char of person.address) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return {
    id: `mail:${person.address}`,
    name: mailName(person),
    type: 'owner',
    color: BRAND_COLORS[hash % BRAND_COLORS.length] ?? 'blue',
  };
}

/** What an opened mail conversation is called: its subject – colleagues only, as a group. */
export const mailThreadTitle = (thread: MailThread) =>
  mailThreadKind(thread.people) === 'group' ? mailGroupName(thread) : thread.subject;

/** Mail conversations with colleagues only on them stand among the chats, as a group would. */
const mailGroupsOf = (threads: readonly MailThreadSummary[] | undefined) =>
  (threads ?? []).filter((each) => !each.spam && mailThreadKind(each.people) === 'group');

export const isMailChat = (
  chat: ChatChannel | ChatAgent | MailThreadSummary,
): chat is MailThreadSummary => 'snippet' in chat;

/**
 * The chats outside the areas with the colleagues-only mail conversations, the latest first –
 * pinned ones above them, the latest pinned first.
 */
export const withMailChats = (
  chats: readonly (ChatChannel | ChatAgent)[],
  threads: readonly MailThreadSummary[] | undefined,
) =>
  pinnedFirst(
    byLatest<ChatChannel | ChatAgent | MailThreadSummary>([...chats, ...mailGroupsOf(threads)]),
  );

/**
 * Which mailbox and which of its folders the mail page shows: `?postfach=<id>&ordner=<key>` – the
 * folder's key (`inbox`, `sent`, `archive`, `spam`, `trash`, else its path on the server). Left
 * out: the first mailbox, its Posteingang – where a mailbox opens.
 */
interface MailView {
  accountId: string | null;
  folder: string;
}

/** The Posteingang's key – every mailbox has it (`mailFolderList`), „Alle“ too. */
export const INBOX = 'inbox';

export const mailViewOf = (params: URLSearchParams): MailView => ({
  accountId: params.get('postfach'),
  folder: params.get('ordner') || INBOX,
});

/** The address's query for a view – what is the default is left out (`isDefault`: its mailbox). */
export function mailViewSearch(view: MailView & { accountId: string }, isDefault: boolean) {
  const params = new URLSearchParams();
  if (!isDefault) params.set('postfach', view.accountId);
  if (view.folder !== INBOX) params.set('ordner', view.folder);
  const query = params.toString();
  return query ? `?${query}` : '';
}

const addresses = (people: readonly { address: string }[]) =>
  people
    .map((one) => one.address.toLowerCase())
    .sort()
    .join(',');

/** Whether a mail went to other people than the one before it (An, Cc or Bcc). */
export const otherRecipients = (message: MailMessage, before: MailMessage) =>
  addresses(message.to) !== addresses(before.to) ||
  addresses(message.cc) !== addresses(before.cc) ||
  addresses(message.bcc ?? []) !== addresses(before.bcc ?? []);

/**
 * Whether a received mail may not be from whom it says: its domain said no, or it carries a
 * colleague's address that no signature vouched for this time.
 */
export const unverifiedMail = (message: MailMessage, thread: Pick<MailThread, 'people'>) =>
  !message.outgoing &&
  (message.auth === 'fail' ||
    (message.auth !== 'pass' &&
      thread.people.some((one) => one.userId && one.address === message.from.address)));

/**
 * Where a new mail is written: in the mail page's pane, where an opened one stands
 * (`…/mail/neu` – a conversation's id is a UUID, never this).
 */
export const NEW_MAIL = 'neu';

type SpamPlaced = Pick<MailThreadSummary, 'spam' | 'spamBy'>;

interface SpamMarkLook {
  label: string;
  title: string;
  /** The badge's look (`components/ui/badge.tsx`). */
  variant: 'destructive' | 'secondary' | 'outline';
  icon: PhosphorIcon;
}

/**
 * What Slider moved against the provider, to be checked: into spam by the AI
 * (it came to the inbox), or out of the provider's spam by the AI. Gone once its person decides
 * („Kein Spam“, „Als Spam markieren“). `null`: it lies where the provider put it.
 */
export function spamMarkOf(thread: SpamPlaced): SpamMarkLook | null {
  if (thread.spam && thread.spamBy === 'ai')
    return {
      label: t('Von KI aussortiert'),
      title: t(
        'Kam im Posteingang an – die KI hält sie für Spam oder Phishing. Stimmt das nicht: „Kein Spam“.',
      ),
      variant: 'destructive',
      icon: WarningOctagonIcon,
    };
  if (thread.spam && thread.spamBy === 'rule')
    return {
      label: t('Blockiert'),
      title: t(
        'Du hast den Absender blockiert – seine Mails landen hier. Aufheben im Menü oder unter Postfächer.',
      ),
      variant: 'secondary',
      icon: UserMinusIcon,
    };
  if (!thread.spam && thread.spamBy === 'ai')
    return {
      label: t('Aus Spam geholt'),
      title: t(
        'Dein Postfach hat sie in Spam gelegt – die KI hält sie für in Ordnung. Ist sie doch Spam: „Als Spam markieren“.',
      ),
      variant: 'outline',
      icon: ArrowUUpLeftIcon,
    };
  return null;
}

/**
 * The menu's word on spam (a row's and the open mail's): „Kein Spam“ or „Als Spam markieren“ –
 * on a mail Slider moved (`spamMarkOf`) the one that keeps it where it lies first: its mark goes,
 * the AI moves it no more. `mark(spam)` says it to the server.
 */
export function spamActions(thread: SpamPlaced, mark: (spam: boolean) => void): MenuAction[] {
  const notSpam: MenuAction = {
    label: t('Kein Spam'),
    icon: <EnvelopeSimpleIcon />,
    onSelect: () => mark(false),
  };
  const isSpam: MenuAction = {
    label: t('Als Spam markieren'),
    icon: <WarningOctagonIcon />,
    onSelect: () => mark(true),
  };
  // A rule's placing is lifted with the rule (`ruleActions`), not kept by hand.
  const moved = spamMarkOf(thread) !== null && thread.spamBy !== 'rule';
  return thread.spam
    ? moved
      ? [isSpam, notSpam]
      : [notSpam]
    : moved
      ? [notSpam, isSpam]
      : [isSpam];
}

/** One's rule that counts for an address: its own before its firm's. */
function ruleFor(address: string, rules: readonly MailRule[]): MailRule | null {
  const own = address.trim().toLowerCase();
  const firm = orgDomain(emailDomain(own));
  return (
    rules.find((one) => one.match === 'address' && one.value === own) ??
    rules.find((one) => one.match === 'domain' && one.value === firm) ??
    null
  );
}

/**
 * The menu's rules for a conversation's sender (a row's and the open mail's): in the Posteingang
 * „Absender blockieren“ (and its firm, never a mail provider's domain), in Spam „Absender
 * vertrauen“ – where a rule counts already, only lifting it. `add` and `remove` say it to the
 * server.
 */
export function ruleActions(
  sender: MailRuleSender | null | undefined,
  spam: boolean,
  rules: readonly MailRule[] | undefined,
  add: (kind: MailRuleKind, match: MailRuleMatch, value: string) => void,
  remove: (rule: MailRule) => void,
): MenuAction[] {
  if (!sender || !rules) return [];
  // The server says who and which domain (`ruleSender`): the menu offers only what it takes.
  const own = sender.address;
  const firm = sender.domain;
  const counts = ruleFor(own, rules);
  const named = (rule: Pick<MailRule, 'match' | 'value'>) =>
    rule.match === 'address' ? t('Absender') : rule.value;
  const kind: MailRuleKind = spam ? 'trust' : 'block';
  const offered: { match: MailRuleMatch; value: string }[] = [
    { match: 'address', value: own },
    ...(firm ? [{ match: 'domain' as const, value: firm }] : []),
  ];
  return asGroup([
    ...(counts
      ? [
          {
            label:
              counts.kind === 'block'
                ? t('{{named}} nicht mehr blockieren', { named: named(counts) })
                : t('{{named}} nicht mehr vertrauen', { named: named(counts) }),
            icon: <ArrowUUpLeftIcon />,
            onSelect: () => remove(counts),
          },
        ]
      : []),
    // A rule that counts is lifted first: then the menu offers anew.
    ...(counts ? [] : offered).map((one): MenuAction => ({
      label:
        kind === 'block'
          ? one.match === 'address'
            ? t('Absender blockieren')
            : t('Alle von {{value}} blockieren', { value: one.value })
          : one.match === 'address'
            ? t('Absender vertrauen')
            : t('Allen von {{value}} vertrauen', { value: one.value }),
      icon: kind === 'block' ? <UserMinusIcon /> : <ShieldIcon />,
      title:
        kind === 'block'
          ? t('Neue Mails landen in Spam – auch die bisherigen')
          : t('Landet nie mehr in Spam, wenn die Absender-Domain bestätigt ist'),
      onSelect: () => add(kind, one.match, one.value),
    })),
  ]);
}
