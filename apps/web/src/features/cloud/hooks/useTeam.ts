import { searchFold } from '@slider/shared';
import { chatsOf, peopleWithoutChat, useSenderOrNull, withMailChats } from '@/features/sender';
import { chatName, conversationOf, withoutAgents } from '../components/ChatActions';
import { unwritten } from '../components/PeopleWithoutChat';

/**
 * „Team“ (the user, 2026-12-21): the chats with the workspace's people and groups, the latest
 * first, and under them everyone one has not written with yet. Not „Kontakte“, which are mail
 * addresses too; agents and mails have pages of their own. `fold`: only those named so.
 */
export function useTeam(fold = '') {
  const home = useSenderOrNull()?.home;
  const chats = withoutAgents(withMailChats(chatsOf(home), undefined))
    .flatMap((chat) => conversationOf(chat) ?? [])
    .filter((chat) => !unwritten(chat));
  const people = peopleWithoutChat(home, { written: true });
  return {
    chats: fold ? chats.filter((chat) => searchFold(chatName(chat)).includes(fold)) : chats,
    people: fold ? people.filter((person) => searchFold(person.name).includes(fold)) : people,
    /** Unread messages in all of them – muted ones aside, as in their rows. */
    unread: chats.reduce((sum, chat) => sum + (chat.muted ? 0 : chat.unread), 0),
  };
}
