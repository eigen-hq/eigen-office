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

/** „Alle“ in the menu: no label picked. */
const ALL = 'alle';
/** One's own replies in the Posteingang, on or off. */
const OWN = 'eigene';

/**
 * „Filter“ beside „Neue Mail“ (the user, 2026-12-20): only the mails of one label – which labels
 * there are shows here too. Picked, the button stands out; „Alle“ ends it.
 */
export function MailLabelFilter({ view }: { view: MailViewState }) {
  const picked = view.kind ? MAIL_LABELS[view.kind] : undefined;
  return (
    <DropdownMenuTrigger>
      <Button
        variant={picked ? 'secondary' : 'ghost'}
        size={picked ? 'default' : 'icon'}
        aria-label={picked ? `Filter: ${picked.name}` : 'Nach Label filtern'}
        className="shrink-0"
      >
        <FunnelIcon data-icon={picked ? 'inline-start' : undefined} />
        {picked && <span className="max-sm:sr-only">{picked.name}</span>}
      </Button>
      <DropdownMenu
        placement="bottom end"
        selectionMode="single"
        selectedKeys={[view.kind ?? ALL]}
        disallowEmptySelection
        onSelectionChange={(keys) => {
          const [key] = keys === 'all' ? [] : [...keys];
          view.setKind(!key || key === ALL ? null : String(key));
        }}
        className="w-auto"
      >
        {/* Each part under its heading (the user, 2026-12-20). */}
        <DropdownMenuGroup>
          <DropdownMenuLabel>Label</DropdownMenuLabel>
          <DropdownMenuItem id={ALL}>Alle</DropdownMenuItem>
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
