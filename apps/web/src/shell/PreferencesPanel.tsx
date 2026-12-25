import { MenuPanel } from '@/components/menu-panel';
import { awaited, usePanelContent } from '@/hooks/use-panel-content';
import { useMailSync } from '@/lib/api';

const load = () =>
  import('@/features/account/components/PreferenceRows').then((module) => module.PreferenceRows);

/**
 * „Einstellungen“ beside the page one is on – there is no page of them (the user, 2026-12-22). Its
 * code and answers are fetched as the side bar comes (`usePanelContent`).
 */
export function PreferencesPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const sync = useMailSync(open);
  const { Content, panel } = usePanelContent(open, load, !awaited(sync));
  return (
    <MenuPanel {...panel} onClose={onClose} title="Einstellungen">
      {Content && <Content />}
    </MenuPanel>
  );
}
