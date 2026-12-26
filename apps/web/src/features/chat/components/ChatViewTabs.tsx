import { useNavigate } from 'react-router';
import { ChatCircleIcon, FoldersIcon } from '@phosphor-icons/react';
import { SegmentedControl } from '@/components/segmented-control';
import { useChatView } from '../hooks/useChatView';

/** A chat's two views as tabs – a person's, a group's, an agent's (`name`). */
export function ChatViewTabs({ name }: { name: string }) {
  const navigate = useNavigate();
  const { view, href } = useChatView();
  return (
    <SegmentedControl
      label={`Ansichten von ${name}`}
      value={view}
      onChange={(to) => {
        if (to !== view) void navigate(href(to));
      }}
      segments={[
        { value: 'chat', label: 'Chat', icon: ChatCircleIcon },
        { value: 'files', label: 'Dateien', icon: FoldersIcon },
      ]}
    />
  );
}
