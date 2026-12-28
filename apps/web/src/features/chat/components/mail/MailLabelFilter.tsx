import { FunnelIcon } from '@phosphor-icons/react';
import { FilterReset } from '@/components/filter-reset';
import { PageAction } from '@/components/page-action';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useBarMenu } from '@/lib/path-end';
import { MAIL_LABELS } from '../../lib/mail-labels';
import type { MailViewState } from '../../hooks/useMailView';
import { t } from '@/lib/i18n';

/**
 * „Filter“ beside „Neue Mail“ (the user, 2026-12-20): only the mails of the labels picked – several
 * at once, picked again to let go (the user, 2026-12-20). Picked, the icon is filled, no
 * ground, as the to-dos' (`TodoFilter`; the user, 2026-12-28) – which ones, its tooltip says.
 */
export function MailLabelFilter({ view }: { view: MailViewState }) {
  const barMenu = useBarMenu();
  const picked = view.kinds.map((kind) => MAIL_LABELS[kind]?.name ?? kind);
  const named = picked.length > 0 ? t('Filter: {{picked}}', { picked: picked.join(', ') }) : null;
  return (
    <DropdownMenuTrigger>
      <PageAction
        icon={<FunnelIcon weight={named ? 'fill' : 'regular'} />}
        label={named ?? t('Nach Label filtern')}
        word={t('Filter')}
        className="shrink-0"
      />
      <DropdownMenu placement="bottom end" className="w-auto" {...barMenu}>
        <DropdownMenuGroup
          aria-label={t('Label')}
          selectionMode="multiple"
          selectedKeys={view.kinds}
          onSelectionChange={(keys) =>
            view.setKinds(
              keys === 'all' ? Object.keys(MAIL_LABELS) : [...keys].map((key) => String(key)),
            )
          }
        >
          {Object.entries(MAIL_LABELS).map(([key, { name, icon: Icon, ink, about }]) => (
            <DropdownMenuItem key={key} id={key} textValue={name}>
              <Icon className={ink} />
              <span title={about}>{name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {named && <FilterReset onReset={() => view.setKinds([])} />}
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
