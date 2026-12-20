import { useNavigate } from 'react-router';
import { useOpenSenderDirect } from '@/lib/api';
import { CLOUD_PROFILE_PARAM } from '@/lib/routes';
import { useSender } from './useSender';

/**
 * A colleague: their chat – with their profile beside it (`ProfilePanel`) where `profile` – as the
 * people's page opens them (`PeopleDirectory`). Made at first use where there is none yet.
 */
export function useOpenPerson() {
  const ui = useSender();
  const navigate = useNavigate();
  const openDirect = useOpenSenderDirect(ui.workspace.id);
  return (userId: string, profile: boolean) => {
    const go = (path: string) =>
      void navigate(profile ? `${path}?${CLOUD_PROFILE_PARAM}=person:${userId}` : path);
    const known = ui.home?.direct.find((each) => each.person?.id === userId);
    if (known) return go(ui.pathOf(known));
    if (openDirect.isPending) return;
    openDirect.mutate(userId, {
      onSuccess: (channel) => go(ui.pathOf(channel)),
      onError: (error) => ui.notify(error.message, 'danger'),
    });
  };
}
