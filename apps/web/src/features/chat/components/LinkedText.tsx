import { useMemo, type MouseEvent } from 'react';
import { LinkChip, TEXT_LINK_CLASS, withoutPointy, WRITTEN_URL } from '@/lib/links';
import { OwnEmojiText } from '@/components/own-emoji';
import { linkify, shortUrl } from '@/lib/linkify';
import { useWriteMailTo } from '../hooks/useWriteMailTo';

/** A plain click – not one that asks for a new tab or a copy of the link. */
const plain = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * Written text with what can be opened in it as links (`linkify`): web addresses in a new tab
 * (a long one shortened to its host and the start of its path, the whole in its tooltip), phone
 * numbers to call (`tel:`), mail addresses to write to – here, in „Neue Mail“ with the address
 * in „An“, where the workspace has a mailbox (else, and with ⌘ or a middle click, `mailto:`).
 * `chips`: an address written out (`https://…`) is a chip – its site's icon and the page's title
 * (`LinkChip`), as in every text people write here; a received mail's addresses stay as written
 * (its links are never read by the server: one may sign in or unsubscribe). The workspace's own
 * emoji (`:name:`) are their pictures there, too.
 */
export function LinkedText({ text, chips = false }: { text: string; chips?: boolean }) {
  const parts = useMemo(
    () => (chips ? withoutPointy(linkify(text)) : linkify(text)),
    [text, chips],
  );
  const writeMailTo = useWriteMailTo();
  const writeTo = (event: MouseEvent, address: string) => {
    if (plain(event) && writeMailTo(address)) event.preventDefault();
  };

  return (
    <>
      {parts.map((part, index) => {
        if (part.kind === 'text')
          return chips ? <OwnEmojiText key={index} text={part.text} /> : part.text;
        if (chips && part.kind === 'url' && WRITTEN_URL.test(part.text)) {
          return <LinkChip key={index} url={part.href} />;
        }
        const shown = part.kind === 'url' ? shortUrl(part.text) : part.text;
        return (
          <a
            key={index}
            href={part.href}
            title={shown === part.text ? undefined : part.href}
            // A number reads whole: never broken between its groups.
            className={
              part.kind === 'phone' ? `${TEXT_LINK_CLASS} whitespace-nowrap` : TEXT_LINK_CLASS
            }
            {...(part.kind === 'url' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            onClick={
              part.kind === 'email'
                ? (event) => writeTo(event, part.href.replace(/^mailto:/i, ''))
                : undefined
            }
          >
            {shown}
          </a>
        );
      })}
    </>
  );
}
