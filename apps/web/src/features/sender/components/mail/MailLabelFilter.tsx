import { FunnelIcon, PaperPlaneRightIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { INBOX } from '../../lib/mail';
import { MAIL_LABELS } from '../../lib/mail-labels';
import type { MailViewState } from '../../hooks/useMailView';

/** One's own replies in the Posteingang, on or off. */
const OWN = 'eigene';

/**
 * „Filter“ beside „Neue Mail“ (the user, 2026-12-20): only the mails of the labels picked – several
 * at once, picked again to let go (the user, 2026-12-20). Picked, the button stands out.
 */
export function MailLabelFilter({ view }: { view: MailViewState }) {
  const picked = view.kinds.map((kind) => MAIL_LABELS[kind]?.name ?? kind);
  // The first one's name, the rest counted („Persönlich +1“).
  const named =
    picked.length > 0 ? `${picked[0]}${picked.length > 1 ? ` +${picked.length - 1}` : ''}` : null;
  return (
    <DropdownMenuTrigger>
      <Button
        variant={named ? 'secondary' : 'ghost'}
        size={named ? 'default' : 'icon'}
        aria-label={named ? `Filter: ${picked.join(', ')}` : 'Nach Label filtern'}
        className="shrink-0"
      >
        <FunnelIcon data-icon={named ? 'inline-start' : undefined} />
        {named && <span className="max-sm:sr-only">{named}</span>}
      </Button>
      <DropdownMenu placement="bottom end" className="w-auto">
        {/* Each part under its heading (the user, 2026-12-20). */}
        <DropdownMenuGroup
          aria-label="Label"
          selectionMode="multiple"
          selectedKeys={view.kinds}
          onSelectionChange={(keys) =>
            view.setKinds(
              keys === 'all' ? Object.keys(MAIL_LABELS) : [...keys].map((key) => String(key)),
            )
          }
        >
          <DropdownMenuLabel>Label</DropdownMenuLabel>
          {Object.entries(MAIL_LABELS).map(([key, { name, icon: Icon, about }]) => (
            <DropdownMenuItem key={key} id={key} textValue={name}>
              <Icon />
              <span title={about}>{name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {/* In the Posteingang: one's own replies beside what they answer, or not (the user,
        2026-12-20) – kept as the label. */}
        {view.folder === INBOX && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup
              aria-label="Gesendete Antworten"
              selectionMode="multiple"
              selectedKeys={view.own ? [OWN] : []}
              onSelectionChange={(keys) => view.setOwn(keys === 'all' || [...keys].includes(OWN))}
            >
              <DropdownMenuLabel>Posteingang</DropdownMenuLabel>
              <DropdownMenuItem id={OWN} textValue="Gesendete Antworten">
                <PaperPlaneRightIcon />
                Gesendete Antworten
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
