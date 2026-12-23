import type { AccountAuthor, SenderHome } from '@slider/shared';

/**
 * The workspace's people one has no direct chat with yet, by name – a click starts it (the
 * chats' list under its line). Oneself too: a conversation with oneself notes things down.
 * `written`: a chat nobody wrote in yet counts as none (the chats' list, the user 2026-12-21).
 */
export function peopleWithoutChat(
  home: SenderHome | undefined,
  { written = false }: { written?: boolean } = {},
): AccountAuthor[] {
  if (!home) return [];
  const talkedTo = new Set(
    home.direct.flatMap((channel) =>
      channel.person && !(written && channel.written === false) ? [channel.person.id] : [],
    ),
  );
  return home.people
    .filter((person) => !talkedTo.has(person.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}
