import { useInsertionEffect, useRef, useState, type ReactNode } from 'react';
import { ViewSearch } from '@/features/workspaces';
import { TabSlide } from '@/components/motion';
import { PanelBody, PanelNote, PanelTabs } from '@/components/panel';
import { SETTING_GROUPS, SettingScope } from '@/components/settings';
import type { Icon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * What stands in the panel of settings: tabs by what is in them, each
 * a view of its own (`SettingView`), in it its groups (`SettingGroup`) under
 * each other; searched in the panel's head – at a phone's foot –, all of them at once.
 */
export function SettingPanel<View extends string>({
  label,
  views,
  picked,
  onPick,
  children,
}: {
  /** The search's name: „Einstellungen durchsuchen“. */
  label: string;
  views: readonly { id: View; title: string; icon: Icon }[];
  /** The view shown: another place may open one of them (`openSettings`). */
  picked: View;
  onPick: (view: View) => void;
  children: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const view = views.find((each) => each.id === picked) ?? views[0];
  const searched = query.trim() !== '';

  // Another one starts at its top, and so do the hits – before `TabSlide` hangs the last one's picture where it stood
  // (its layout effect comes before one of ours): that jumped to its own top first.
  const shown = view?.id;
  useInsertionEffect(() => {
    if (box.current) box.current.scrollTop = 0;
  }, [shown, query]);

  return (
    <SettingScope query={query} view={shown ?? null}>
      <ViewSearch label={label} value={query} onChange={setQuery} first />
      {/* Searched, all views show at once: no tab is the picked one. */}
      {view && !searched && (
        <PanelTabs
          label={t('Abschnitte')}
          segments={views.map(({ id, title, icon }) => ({ value: id, label: title, icon }))}
          value={view.id}
          onChange={onPick}
        />
      )}
      <PanelBody
        ref={box}
        // A phone's sheet is as high as what is in it: always its whole height, or they
        // would jump away under the finger from one to the next. On a phone its last rows end over
        // the search floating there (`MenuPanel`). Else its last row is level with the page's, as `PanelFoot`.
        className="group/settings pb-2 max-md:h-dvh max-md:flex-initial max-sm:pb-[calc(var(--row-height)+var(--bottom-nav-gap)+0.5rem)]"
      >
        {searched && (
          <div className="group-has-[[data-setting-row]]/settings:hidden">
            <PanelNote>{t('Keine Treffer')}</PanelNote>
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
