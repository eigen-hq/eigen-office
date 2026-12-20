import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia } from '@/components/ui/item';
import { MAIL_LABELS } from '../../lib/mail-labels';
import { MailLabel } from './MailLabel';

/**
 * „Labels“ (the head's settings menu, the user, 2026-12-20): every label Post gives a conversation
 * – by its newest received mail, none where not sure – as its row shows it, and what it means.
 */
export function MailLabels() {
  return (
    <ItemGroup>
      {Object.entries(MAIL_LABELS).map(([key, label]) => (
        <Item key={key}>
          <ItemMedia>
            <MailLabel label={key} />
          </ItemMedia>
          <ItemContent>
            <ItemDescription>{label.about}</ItemDescription>
          </ItemContent>
        </Item>
      ))}
    </ItemGroup>
  );
}
