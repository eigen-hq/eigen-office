import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ViewSearch } from '@/features/workspaces';
import { TabSlide } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { SETTING_GROUPS, SettingScope } from '@/components/settings';
import { useOpenSettings } from '@/lib/settings-panel';
import { cn } from '@/lib/utils';
import { rowHeightClass } from '@/lib/page-row';

/**
 * What stands in each panel of settings – the general ones, one's account, the workspace's: its
 * groups (`SettingGroup`) under each other, searched in the panel's head. Tabs only where a list
 * without an end is among them (members): then each is a view of its own (`SettingView`) – one
 * alone needs no tab.
 */
export function SettingPanel({
  label,
  views = [],
  children,
}: {
  /** The search's name: „Einstellungen durchsuchen“. */
  label: string;
  views?: readonly { id: string; title: string }[];
  children: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Asked for at one of its groups (`openSettings`): its view first, then there.
  const asked = useOpenSettings();
  const [seen, setSeen] = useState<typeof asked>(null);
  if (asked !== seen) {
    setSeen(asked);
    if (asked?.section) {
      setQuery('');
      if (views.some((each) => each.id === asked.section)) setPicked(asked.section);
    }
  }
  useEffect(() => {
    if (!asked?.section) return;
    box.current?.querySelector(`#${CSS.escape(asked.section)}`)?.scrollIntoView({ block: 'start' });
  }, [asked]);
  const view = views.find((each) => each.id === picked) ?? views[0];
  const tabs = views.length > 1;

  return (
    <SettingScope query={query} view={view?.id ?? null}>
      <ViewSearch label={label} value={query} onChange={setQuery} first className="max-sm:px-2" />
      {/* Searched, all views show at once: no tab is the picked one. */}
      {view && tabs && query.trim() === '' && (
        <div className="flex px-2">
          <SegmentedControl
            label="Abschnitte"
            segments={views.map(({ id, title }) => ({ value: id, label: title }))}
            value={view.id}
            onChange={(id) => {
              setPicked(id);
              if (box.current) box.current.scrollTop = 0;
            }}
          />
        </div>
      )}
      {/* `relative`: the choices' hidden inputs stay in the scrolling part, not the panel's height. */}
      <div
        ref={box}
        className={cn(
          'group/settings relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-8',
          // One row free under the title, as over each group.
          !tabs && query.trim() === '' && 'sm:pt-9 sm:pointer-coarse:pt-10',
        )}
      >
        {query.trim() !== '' && (
          <p
            className={cn(
              'flex items-center px-2 text-sm text-muted-foreground group-has-[[data-setting-row]]/settings:hidden',
              rowHeightClass,
            )}
          >
            Keine Treffer
          </p>
        )}
        <TabSlide
          // Searched, all of them stand there: no tab's page.
          tab={{
            of: query.trim() === '' ? label : `${label}?`,
            at: [view ? views.indexOf(view) : 0],
          }}
          className={SETTING_GROUPS}
        >
          {children}
        </TabSlide>
      </div>
    </SettingScope>
  );
}
