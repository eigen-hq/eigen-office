import { useNavigate } from 'react-router';
import { AgentGroups, OrderField, useAgentGroups, useAgentOrdering } from '@/features/cloud';
import { routes } from '@/lib/routes';
import { useChat } from '../hooks/useChat';

/**
 * „Neu“ › Agent: Cloud's „Agenten“ – the order's field on top, whom it goes to in it, one's own
 * agents below. Sent, the order opens as a chat. Inside Cloud's layout (its `CloudProvider` gives
 * the rows' menu and marks) – Cloud's pages.
 */
export function NewAgent() {
  const ui = useChat();
  const navigate = useNavigate();
  const ordering = useAgentOrdering();
  const shown = useAgentGroups();
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {ordering.can && (
        <OrderField
          ordering={ordering}
          // Esc goes back, as from „Neu“'s other forms.
          onEscape={() => void navigate(-1)}
          onOrdered={({ agentId, chatId }) =>
            void navigate(routes.cloudAgent(ui.workspace.id, agentId, chatId), { replace: true })
          }
        />
      )}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <AgentGroups shown={shown} />
      </div>
    </div>
  );
}
