import { useState } from 'react';
import {
  ChatsCircleIcon,
  MagnifyingGlassIcon,
  MailboxIcon,
  PersonSimpleTaiChiIcon,
  UserIcon,
  UsersFourIcon,
} from '@phosphor-icons/react';
import { MenuPanel } from '@/components/menu-panel';
import { BottomNav, BottomNavItem } from '@/components/ui/bottom-nav';
import { SidebarMenuButton } from '@/components/ui/sidebar';
import { useSenderOrNull } from '@/features/sender';
import { AccountPanel, WorkspacePanel } from '@/features/workspaces';
import { useScreenKeyboard } from '@/hooks/use-screen-keyboard';
import { routes } from '@/lib/routes';
import { useOpenSettings, useSettingsPanel } from '@/lib/settings-panel';
import { PreferencesPanel } from '@/shell/PreferencesPanel';
import { useBarSearch } from '../hooks/useBarSearch';
import { useCloud } from '../hooks/useCloud';
import { useKeepLastPage } from '../hooks/useLastPages';
import { usePlaces } from '../hooks/usePlaces';
import { CloudSidebar } from './CloudSidebar';

/** The side bar's places that stand in the bar itself, by their ids there. */
const IN_BAR = ['areas', 'team', 'mail', 'agents'];

/**
 * A phone's bar at the lower edge, under the thumb, on every page of Cloud and Sender, which have no
 * header there (the user, 2026-12-23): Bereiche, Team, Mail, Agenten – each opens where one was last
 * in it, as the side bar's rows – and „Profil“: the account's sheet, from it the settings and the
 * workspace's. A press on the one that is open brings a sheet with all the other places and the
 * search; to its start leads the page's path. The count is only what is new: Team's unread.
 */
export function PlacesBar() {
  const { workspace } = useCloud();
  const sender = useSenderOrNull();
  const { placeShown, placeKept, way, team } = usePlaces();
  useKeepLastPage(placeKept);
  const { openSearch } = useBarSearch();
  const [others, setOthers] = useState(false);
  const settings = useOpenSettings();
  const account = useSettingsPanel('account');
  const workspaces = useSettingsPanel('workspace');
  const preferences = useSettingsPanel('preferences');
  // Typing, the page has the room over the keyboard to itself.
  const typing = useScreenKeyboard();
  const places = [
    { to: routes.cloudAreas(workspace.id), label: 'Bereiche', icon: <UsersFourIcon /> },
    ...(sender
      ? [
          {
            to: routes.cloudTeam(workspace.id),
            label: 'Team',
            icon: <ChatsCircleIcon />,
            count: team.unread,
          },
          { to: routes.cloudMail(workspace.id), label: 'Mail', icon: <MailboxIcon /> },
        ]
      : []),
    { to: routes.cloudAgents(workspace.id), label: 'Agenten', icon: <PersonSimpleTaiChiIcon /> },
  ];
  return (
    <>
      {!typing && (
        <BottomNav aria-label="Orte">
          {places.map(({ to, label, icon, count }) => {
            if (to === placeShown)
              return (
                <BottomNavItem
                  key={to}
                  icon={icon}
                  count={count}
                  isCurrent
                  aria-expanded={others}
                  onPress={() => setOthers(!others)}
                >
                  {label}
                </BottomNavItem>
              );
            const { href, routerOptions } = way(to);
            return (
              <BottomNavItem
                key={to}
                href={href}
                routerOptions={routerOptions}
                icon={icon}
                count={count}
                isCurrent={false}
              >
                {label}
              </BottomNavItem>
            );
          })}
          <BottomNavItem
            icon={<UserIcon />}
            isCurrent={settings !== null}
            aria-expanded={settings !== null}
            onPress={account.button.onPress}
          >
            Profil
          </BottomNavItem>
        </BottomNav>
      )}
      <MenuPanel open={others} onClose={() => setOthers(false)} title="Weitere Orte">
        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-4 pb-4">
          <SidebarMenuButton
            className="shrink-0"
            onPress={() => {
              setOthers(false);
              openSearch();
            }}
          >
            <MagnifyingGlassIcon />
            <span>Suchen</span>
          </SidebarMenuButton>
          <CloudSidebar className="w-full" without={IN_BAR} onFold={() => {}} />
        </div>
      </MenuPanel>
      <AccountPanel {...account.panel} />
      <WorkspacePanel {...workspaces.panel} />
      <PreferencesPanel {...preferences.panel} />
    </>
  );
}
