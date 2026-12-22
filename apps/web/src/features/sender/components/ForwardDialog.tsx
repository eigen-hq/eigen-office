import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  searchFold,
  type AccountAuthor,
  type SenderChannel,
  type SenderMessage,
} from '@slider/shared';
import { Autocomplete } from 'react-aria-components';
import { useForwardSenderMessage, useOpenSenderDirect } from '@/lib/api';
import { UserAvatar } from '@/components/user-avatar';
import { Dialog, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import { TextField } from '@/components/ui/text-field';
import { MagnifyingGlassIcon } from '@phosphor-icons/react';
import { allChannels, useSender } from '../hooks/useSender';
import { ConversationMark } from './ConversationSearch';

type Target = { id: string; name: string; mark: ReactNode } & (
  { channel: SenderChannel } | { person: AccountAuthor }
);

/**
 * „Weiterleiten …“: which conversation a message goes to – those one writes in, the latest first,
 * then everyone one has not written with yet. A pick sends it; it is said, for it went elsewhere.
 */
export function ForwardDialog({
  message,
  text,
  onClose,
}: {
  message: SenderMessage;
  /** Its words as they read. */
  text: string;
  onClose: () => void;
}) {
  const ui = useSender();
  const navigate = useNavigate();
  const forward = useForwardSenderMessage();
  const open = useOpenSenderDirect(ui.workspace.id);
  const [query, setQuery] = useState('');
  const channels = allChannels(ui.home)
    .filter((channel) => channel.canWrite)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const known = new Set(channels.map((channel) => channel.person?.id));
  const all: Target[] = [
    ...channels.map((channel) => ({
      id: channel.id,
      name: channel.kind === 'channel' ? `#${channel.name}` : channel.name,
      mark: <ConversationMark conversation={channel} />,
      channel,
    })),
    ...(ui.home?.people ?? [])
      .filter((person) => !known.has(person.id))
      .map((person) => ({
        id: person.id,
        name: person.name,
        mark: <UserAvatar author={person} size="sm" nativeTitle={false} />,
        person,
      })),
  ];
  const needle = searchFold(query.trim());
  const shown = all.filter((target) => searchFold(target.name).includes(needle));

  const send = async (target: Target) => {
    onClose();
    try {
      const channel =
        'channel' in target ? target.channel : await open.mutateAsync(target.person.id);
      await forward.mutateAsync({ id: message.id, channelId: channel.id, text });
      ui.notify(`An ${target.name} weitergeleitet`, 'neutral', {
        label: 'Öffnen',
        run: () => void navigate(ui.pathOf(channel)),
      });
    } catch (error) {
      ui.notify((error as Error).message, 'danger');
    }
  };

  return (
    <Dialog
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogHeader>
        <DialogTitle>Nachricht weiterleiten</DialogTitle>
      </DialogHeader>
      <Autocomplete inputValue={query} onInputChange={setQuery}>
        <TextField aria-label="Personen und Chats suchen">
          <InputGroup>
            <InputGroupAddon>
              <MagnifyingGlassIcon />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="An wen?"
              autoFocus
              onKeyDown={(event) => {
                // Moved to one (↑ ↓, or typed): the Autocomplete took it already.
                if (event.key !== 'Enter' || event.defaultPrevented) return;
                event.preventDefault();
                const first = shown[0];
                if (first) void send(first);
              }}
            />
          </InputGroup>
        </TextField>
        <ListBox
          aria-label="Personen und Chats"
          items={shown}
          onAction={(key) => {
            const target = shown.find((each) => each.id === key);
            if (target) void send(target);
          }}
          renderEmptyState={() => (
            <p className="px-2.5 py-2 text-xs text-muted-foreground">Nichts mit diesem Namen.</p>
          )}
          className="max-h-80 min-h-0 overflow-y-auto"
        >
          {(target) => (
            <ListBoxItem id={target.id} textValue={target.name}>
              {target.mark}
              <span className="min-w-0 flex-1 truncate">{target.name}</span>
            </ListBoxItem>
          )}
        </ListBox>
      </Autocomplete>
    </Dialog>
  );
}
