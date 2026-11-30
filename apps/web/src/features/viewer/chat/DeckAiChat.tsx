import { useId, useRef } from 'react';
import { CurrentCallBoxes, OwnAgentCallButton, usePanelForCalls } from '@/features/calls';
import { AI_ICON, Icon, IconButton, useFocusLoop } from '@/ui';
import { SidePanel, SidePanelHeader } from '../components/SidePanel';
import { useAiPresence } from '../controls/ParticipantAvatars';
import { useRestoreFocus } from '../hooks/useRestoreFocus';
import { useViewerData } from '../state/viewer-data';
import { useViewerDispatch, useViewerState } from '../state/viewer-state';
import { DeckAiWork } from './DeckAiWork';

/*
 * The AI's panel beside the slides, opened by a click on its avatar: what it does in the deck
 * right now and for whom (`DeckAiWork`), and a call with it. Its chat over the deck's material
 * went with the material (2026-11-30); a request to it is given on a slide.
 */
export function DeckAiChat() {
  const { aiChatOpen } = useViewerState();
  const { canComment } = useViewerData();
  // The call stays in this panel, open or closed – where its button (the AI's avatar) is; also
  // while the comments are closed (working on the slides alone): nothing floats over them.
  const { aiPresent } = useAiPresence();
  usePanelForCalls(canComment && aiPresent);
  // The AI works on the workspace's account: not for Betrachter.
  if (!aiChatOpen || !canComment) return null;
  return <OpenAiPanel />;
}

function OpenAiPanel() {
  const { deck, aiAuthor } = useViewerData();
  const dispatch = useViewerDispatch();
  const panelRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const title = aiAuthor.name;
  const close = () => dispatch({ type: 'aiChatSet', open: false });
  useRestoreFocus();
  useFocusLoop(panelRef);
  return (
    <SidePanel
      ref={panelRef}
      // The call's corner dock steps aside for it (`CallProvider`).
      data-ai-panel
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing)
          return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <SidePanelHeader>
        <div className="flex items-center gap-2">
          <Icon name={AI_ICON} size={18} className="shrink-0 text-fg-muted" />
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-base font-semibold text-fg">
            {title}
          </h2>
          <OwnAgentCallButton workspaceId={deck.workspaceId} />
          <IconButton icon="close" label={`${title} schließen (Esc)`} size="sm" onClick={close} />
        </div>
      </SidePanelHeader>
      <CurrentCallBoxes className="flex shrink-0 flex-col gap-2 px-3 pt-3" />
      <DeckAiWork />
      <p className="px-5 py-4 text-body text-fg-muted">
        Hier steht, was {title} in der Präsentation gerade tut. Einen Auftrag gibst du auf einer
        Folie.
      </p>
    </SidePanel>
  );
}
