import { useInsertionEffect, useRef, useState, type ReactNode } from 'react';
import { ViewSearch } from '@/features/workspaces';
import { TabSlide } from '@/components/motion';
import { PanelBody, PanelNote, PanelTabs } from '@/components/panel';
import { SETTING_GROUPS, SettingScope } from '@/components/settings';
import { cn } from '@/lib/utils';
import type { Icon } from '@phosphor-icons/react';

/**
 * What stands in each panel of settings – one's own, the workspace's: tabs by what is in them, each
 * a view of its own (`SettingView`; one alone needs no tab), in it its groups (`SettingGroup`) under
 * each other; searched in the panel's head, all of them at once.
 */
export function SettingPanel<View extends string>({
  label,
  views = [],
  picked,
  onPick,
  children,
}: {
  /** The search's name: „Einstellungen durchsuchen“. */
  label: string;
  views?: readonly { id: View; title: string; icon: Icon }[];
  /** The view shown, where another place opens one of them (`openSettings`) – else its own to keep. */
  picked?: View;
  onPick?: (view: View) => void;
  children: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [own, setOwn] = useState<View | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const view = views.find((each) => each.id === (picked ?? own)) ?? views[0];
  const tabs = views.length > 1;
  const searched = query.trim() !== '';

  // Another one starts at its top – before `TabSlide` hangs the last one's picture where it stood
  // (its layout effect comes before one of ours): that jumped to its own top first.
  const shown = view?.id;
  useInsertionEffect(() => {
    if (box.current) box.current.scrollTop = 0;
  }, [shown]);

  return (
    <SettingScope query={query} view={shown ?? null}>
      <ViewSearch
        label={label}
        value={query}
        onChange={setQuery}
        first
        className="max-sm:mt-1 max-sm:px-3"
      />
      {/* Searched, all views show at once: no tab is the picked one. */}
      {view && tabs && !searched && (
        <PanelTabs
          label="Abschnitte"
          segments={views.map(({ id, title, icon }) => ({ value: id, label: title, icon }))}
          value={view.id}
          onChange={onPick ?? setOwn}
        />
      )}
      <PanelBody
        ref={box}
        // A phone's sheet is as high as what is in it: with tabs always its whole height, or they
        // would jump away under the finger from one to the next.
        className={cn('group/settings', tabs && 'max-md:h-dvh max-md:flex-initial')}
      >
        {searched && (
          <div className="group-has-[[data-setting-row]]/settings:hidden">
            <PanelNote>Keine Treffer</PanelNote>
          </div>
        )}
        <TabSlide
          // Searched, all of them stand there: no tab's page.
          tab={{ of: searched ? `${label}?` : label, at: [view ? views.indexOf(view) : 0] }}
          className={SETTING_GROUPS}
        >
          {children}
        </TabSlide>
      </PanelBody>
    </SettingScope>
  );
}
