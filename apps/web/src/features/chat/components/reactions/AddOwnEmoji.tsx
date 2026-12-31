import { useNavigate } from 'react-router';
import { PlusIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { useOwnEmoji } from '@/lib/workspace-emoji';
import { CLOUD_LIST_PARAM, routes } from '@/lib/routes';
import { t } from '@/lib/i18n';
import { useChat } from '../../hooks/useChat';

/** At the picker's end: to where the workspace's own emoji are added – for who may. */
export function AddOwnEmoji({ onLeave }: { onLeave: () => void }) {
  const { workspace } = useChat();
  const { canAdd } = useOwnEmoji();
  const navigate = useNavigate();
  if (!canAdd) return null;
  return (
    <Button
      onPress={() => {
        onLeave();
        void navigate(`${routes.cloudLibrary(workspace.id)}?${CLOUD_LIST_PARAM}=emojis`);
      }}
      variant="ghost"
      size="icon-sm"
      className="ml-auto"
      aria-label={t('Eigenes Emoji hinzufügen')}
      title={t('Eigenes Emoji hinzufügen')}
    >
      <PlusIcon />
    </Button>
  );
}
