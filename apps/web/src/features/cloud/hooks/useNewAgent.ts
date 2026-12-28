import { useNavigate } from 'react-router';
import { useNamedCloudAgent } from '@/lib/api';
import { useCloud } from './useCloud';
import { t } from '@/lib/i18n';

/** In the history's entry: the agent was just made, its name is typed where it stands. */
const NAMING = { naming: true };
export const isNaming = (state: unknown) =>
  Boolean(state && typeof state === 'object' && 'naming' in state && state.naming);

/** „Neuer Agent“: made at the press, open at once with its name to type – as a new folder. */
export function useNewAgent(hrefOf: (id: string) => string) {
  const ui = useCloud();
  const navigate = useNavigate();
  const make = useNamedCloudAgent(ui.workspace.id);
  return {
    busy: make.isPending,
    make: () =>
      make.mutate(t('Neuer Agent'), {
        onSuccess: (agent) => void navigate(hrefOf(agent.id), { state: NAMING }),
        onError: (error) => ui.notify(error.message, 'danger'),
      }),
  };
}
