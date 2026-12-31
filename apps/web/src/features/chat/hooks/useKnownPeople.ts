import { useMemo } from 'react';
import type { MailPerson } from '@slider/shared';
import { useMailContacts, useWorkspacePeople } from '@/lib/api';
import { useChat } from './useChat';

/** Someone in „Kontakte“ by their address: a colleague (`userId`) or one's own contact. */
interface KnownPerson extends Pick<MailPerson, 'name' | 'address'> {
  userId?: string;
  contactId?: string;
}

const sameAddress = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * „Kontakte“ by address – colleagues first, then one's own contacts. A mail names a colleague only
 * where their domain signed it, and a typed address names no one: this tells whose address it is.
 * It says so of the address alone, never who really wrote a mail (`MailAuth`) – so their picture
 * and name do not go on an unsigned mail by it.
 */
export function useKnownPeople(): KnownPerson[] {
  const { workspace } = useChat();
  const people = useWorkspacePeople(workspace.id).data;
  const contacts = useMailContacts(workspace.id).data;
  return useMemo(
    () => [
      ...(people ?? [])
        // Guests see addresses masked („m…l@firma.de“): no address to know someone by.
        .filter((one) => one.email && !one.email.includes('…'))
        .map((one) => ({ name: one.name, address: one.email, userId: one.userId })),
      ...(contacts ?? []).map((one) => ({
        name: one.name,
        address: one.address,
        contactId: one.id,
      })),
    ],
    [people, contacts],
  );
}

/** Who of them an address is. */
export const knownAs = (known: readonly KnownPerson[], address: string) =>
  known.find((one) => sameAddress(one.address, address));

/**
 * Whom an address field offers: those one wrote with (`book`), called as „Kontakte“ calls them,
 * then everyone else there – oneself not.
 */
export function useAddressBook(book: readonly MailPerson[] | undefined): MailPerson[] {
  const { me } = useChat();
  const known = useKnownPeople();
  return useMemo(() => {
    const written = (book ?? []).map((one) => {
      const person = knownAs(known, one.address);
      return person ? { ...one, name: person.name || one.name, userId: person.userId } : one;
    });
    // Each address once: a colleague may be one of one's contacts as well, and so may oneself.
    const rest = known.filter(
      (one, at) =>
        knownAs(known, one.address)?.userId !== me.id &&
        known.findIndex((each) => sameAddress(each.address, one.address)) === at &&
        !written.some((each) => sameAddress(each.address, one.address)),
    );
    return [...written, ...rest.map(({ name, address, userId }) => ({ name, address, userId }))];
  }, [book, known, me.id]);
}
