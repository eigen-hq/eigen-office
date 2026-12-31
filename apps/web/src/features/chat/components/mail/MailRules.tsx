import type { MailRule } from '@slider/shared';
import { ROW_MENU_CLASS, useRowMenus } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { useDeleteMailRule, useMailRules } from '@/lib/api';
import { formatRelativeTime } from '@/lib/format';
import { useChat } from '../../hooks/useChat';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import {
  ItemGroup,
  Item,
  ItemContent,
  ItemTitle,
  ItemMedia,
  ItemDescription,
  ItemActions,
} from '@/components/ui/item';
import { ArrowUUpLeftIcon, ShieldIcon, UserMinusIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * One's rules for senders under „Postfächer“ – set in a mail's menu („Absender blockieren“,
 * „Absender vertrauen“), lifted here as there, without a question: the sender's mails stay where
 * they lie. Nothing shows while there is none.
 */
export function MailRules() {
  const ui = useChat();
  const rules = useMailRules(ui.workspace.id).data;
  const remove = useDeleteMailRule(ui.workspace.id);
  const menu = useRowMenus<MailRule>();
  if (!rules?.length) return null;
  const actionsFor = (rule: MailRule): MenuAction[] => [
    {
      label: rule.kind === 'block' ? t('Nicht mehr blockieren') : t('Nicht mehr vertrauen'),
      icon: <ArrowUUpLeftIcon />,
      onSelect: () =>
        remove.mutate(
          { id: rule.id },
          {
            onError: (error) => ui.notify(error.message, 'danger'),
          },
        ),
    },
  ];
  return (
    <div className="flex flex-col gap-2">
      <h2 className="px-2 text-base font-semibold text-foreground">{t('Absender')}</h2>
      <ItemGroup aria-label={t('Absender')}>
        {rules.map((rule) => (
          <Item
            key={rule.id}
            role="listitem"
            size="sm"
            {...menu.propsFor(rule).captureProps}
            className={cn(ROW_MENU_CLASS, 'flex-nowrap')}
          >
            <ItemMedia variant="icon">
              {rule.kind === 'block' ? <UserMinusIcon /> : <ShieldIcon />}
            </ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle className="max-w-full min-w-0">
                <span className="truncate">{rule.value}</span>
              </ItemTitle>
              <ItemDescription className="line-clamp-none truncate">
                {[
                  rule.kind === 'block'
                    ? t('Blockiert – landet in Spam')
                    : t('Vertraut – nie in Spam, wenn die Absender-Domain bestätigt ist'),
                  rule.match === 'domain' ? t('Ganze Domain') : null,
                  formatRelativeTime(rule.createdAt),
                ]
                  .filter(Boolean)
                  .join(' | ')}
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <ActionMenu
                label={t('Aktionen für {{value}}', { value: rule.value })}
                actions={actionsFor(rule)}
              />
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
      {menu.of && menu.at && (
        <ActionContextMenu
          label={t('Aktionen für {{value}}', { value: menu.of.value })}
          at={menu.at}
          onClose={menu.close}
          actions={actionsFor(menu.of)}
        />
      )}
    </div>
  );
}
