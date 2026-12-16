import { useLocation, useParams } from 'react-router';
import { isSenderPath } from '@/lib/routes';
import { Conversation, useSenderOrNull } from '@/features/sender';
import { useShownCall } from './components/CallPanel';
import { useCloud } from './hooks/useCloud';
import { tabTitle } from './lib/tab-title';

/**
 * A group or direct conversation, in Cloud – from the side bar's list under the areas. As high
 * as the window leaves under the app's header, its messages scroll inside it. The tab is named
 * like Cloud's other pages: `<conversation> | <workspace> | Cloud` (in Sender `| Sender`).
 */
export function Component() {
  const { channelId = '' } = useParams();
  const ui = useCloud();
  const shownCall = useShownCall();
  const name = useSenderOrNull()?.channel(channelId)?.name || 'Chat';
  const app = isSenderPath(useLocation().pathname) ? 'Sender' : 'Cloud';
  return (
    <div className="flex h-[calc(100dvh-var(--app-header)-12px)] flex-col pb-6">
      <title>{tabTitle(name, ui.workspace.name, app)}</title>
      <Conversation channelId={channelId} callHref={shownCall.href} />
    </div>
  );
}
