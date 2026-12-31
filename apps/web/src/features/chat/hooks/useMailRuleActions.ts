import type { MailRuleSender } from '@slider/shared';
import { useAddMailRule, useDeleteMailRule, useMailRules } from '@/lib/api';
import { ruleActions } from '../lib/mail';
import { type MenuAction } from '@/components/action-menu';
import type { ShowToast } from '@/lib/toast';

/**
 * The menu's rules for a mail's sender (`ruleActions`), in a row's menu and the open mail's: a
 * new rule places that sender's conversations at once; a lifted one leaves them where they
 * lie. A refusal toasts.
 */
export function useMailRuleActions(workspaceId: string, notify: ShowToast) {
  const rules = useMailRules(workspaceId).data;
  const add = useAddMailRule(workspaceId);
  const remove = useDeleteMailRule(workspaceId);
  const fail = (error: Error) => notify(error.message, 'danger');
  return (
    threadId: string,
    sender: MailRuleSender | null | undefined,
    spam: boolean,
  ): MenuAction[] =>
    ruleActions(
      sender,
      spam,
      rules,
      (kind, match, value) => add.mutate({ threadId, kind, match, value }, { onError: fail }),
      (rule) => remove.mutate({ id: rule.id }, { onError: fail }),
    );
}
