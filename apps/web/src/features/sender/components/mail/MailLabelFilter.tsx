import { ArrowsInLineVerticalIcon, CaretUpDownIcon, FunnelIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MAIL_LABELS } from '../../lib/mail-labels';
import type { MailViewState } from '../../hooks/useMailView';
import { useMailListLook, type MailThreads } from '../../hooks/useMailListLook';

/**
 * „Filter“ beside „Neue Mail“ (the user, 2026-12-20): only the mails of the labels picked – several
 * at once, picked again to let go (the user, 2026-12-20). Picked, the button stands out.
 */
export function MailLabelFilter({ view }: { view: MailViewState }) {
  const [look, setLook] = useMailListLook();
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
        <DropdownMenuSeparator />
        {/* How a conversation opens: all its mails open (as it starts) or the one opened alone –
            kept in this browser (the user, 2026-12-20). */}
        <DropdownMenuGroup
          aria-label="Verlauf"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[look.threads]}
          onSelectionChange={(keys) => {
            const [key] = keys === 'all' ? [] : [...keys];
            if (key) setLook({ threads: key as MailThreads });
          }}
        >
          <DropdownMenuLabel>Verlauf</DropdownMenuLabel>
          <DropdownMenuItem id="open" textValue="Alle aufgeklappt">
            <CaretUpDownIcon />
            <span>Alle aufgeklappt</span>
          </DropdownMenuItem>
          <DropdownMenuItem id="latest" textValue="Nur die geöffnete">
            <ArrowsInLineVerticalIcon />
            <span>Nur die geöffnete</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
