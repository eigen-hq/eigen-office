import { FunnelIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MAIL_LABELS } from '../../lib/mail-labels';
import type { MailViewState } from '../../hooks/useMailView';

/**
 * „Filter“ beside „Neue Mail“ (the user, 2026-12-20): only the mails of the labels picked – several
 * at once, picked again to let go (the user, 2026-12-20). Picked, the icon alone stands on its
 * ground, as the to-dos' (`TodoFilter`; the user, 2026-12-22) – which ones, its tooltip says.
 */
export function MailLabelFilter({ view }: { view: MailViewState }) {
  const picked = view.kinds.map((kind) => MAIL_LABELS[kind]?.name ?? kind);
  const named = picked.length > 0 ? `Filter: ${picked.join(', ')}` : null;
  return (
    <DropdownMenuTrigger>
      <Button
        variant={named ? 'secondary' : 'ghost'}
        size="icon"
        aria-label={named ?? 'Nach Label filtern'}
        title={named ?? 'Nach Label filtern'}
        className="shrink-0"
      >
        <FunnelIcon />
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
          {Object.entries(MAIL_LABELS).map(([key, { name, icon: Icon, ink, about }]) => (
            <DropdownMenuItem key={key} id={key} textValue={name}>
              <Icon className={ink} />
              <span title={about}>{name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
