import { SuiteLogo } from '@/features/cloud';
import { SidebarMenuButton } from '@/components/ui/sidebar';
import { useActiveWorkspace, WorkspaceButton } from '@/features/workspaces';
import { useSettingsPanel } from '@/lib/settings-panel';
import { ROW_MENU_CLASS, type useRowMenu } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { GlideInBar } from '@/components/motion';
import { LanguageButton } from './LanguageButton';
import { PreferencesPanel } from './PreferencesPanel';
import { SideBarFoldButton, sideBarEdge, useSideBarFolded } from './SideBar';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { useSideBarProfiles } from './useSideBarProfiles';
import { Button } from '@/components/ui/button';
import { GearSixIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/*
 * Cloud, wide, has no header (the user, 2026-12-15: „Top-Leiste verschwinden lassen“):
 * what it held stands in its side bar – the app at its top,
 * at its foot the settings and the workspace.
 * No AI panel beside their pages (the user: „KI-Seitenmenüs … einfach mal allgemein weg“). The
 * page beside keeps its rows level with the bar's: its title with the app's, its path with the
 * profile's name, its toolbar with „Aktuell“ (`CloudPage`).
 */

/**
 * The bar's first row: the app, its whole width; folded its mark – shadcn's sidebar menu button
 * as every row, its mark on the rows' icons' axis, open and folded. It leads nowhere: pressed, the
 * bar's next profile is on, held or right-clicked its menu opens („Schnellwechsel“, `SideBarMenu`;
 * the user, 2026-12-25), never by a press – with a single profile that does nothing.
 */
export function SideBarHead({ menu }: { menu: ReturnType<typeof useRowMenu> }) {
  const folded = useSideBarFolded();
  const { current, next } = useSideBarProfiles();
  return (
    <div
      {...menu.holdProps}
      className={cn(
        'flex h-8 pointer-coarse:h-9 shrink-0 items-center',
        folded && 'bar-beside:w-8',
        sideBarEdge,
        ROW_MENU_CLASS,
      )}
    >
      <SidebarMenuButton
        aria-label={t('Schnellwechsel | {{name}}', { name: current.name })}
        onPress={next}
        // Held it only goes down, no ground under it either.
        data-hold-ground="false"
        // No ground under the pointer, only its cursor (the user, 2026-12-22). As wide as the bar at
        // once, as the rows: eased, its name was uncovered a trace later.
        className={cn(
          'transition-none hover:bg-transparent active:bg-transparent',
          folded && 'w-8',
        )}
      >
        <SuiteLogo folded={folded} />
      </SidebarMenuButton>
    </div>
  );
}

/**
 * The bar's foot: the language, the settings and the workspace's picture (its tab in them), in this order open and
 * folded. One's own picture is not among them (the user, 2026-12-27): an account belongs to its
 * one workspace; one's profile is the settings' first tab.
 * Open, they stand in the fold button's row, the language and the settings beside it, the picture at the right
 * end – no arrow, no calendar. Folded, they always stand over the fold button as the bar's other
 * icons, no arrow either (the user, 2026-12-22). The latter two open the settings' side panel at the
 * right (`MenuPanel`), pressed again it closes; while it is open on its tab its button has the primary ground, as the
 * row of the page one is on (the user, 2026-12-22). Folding, they glide from the row to the column
 * and back with the bar (`GlideInBar`, the user, 2026-12-23) – the same buttons in both.
 */
export function SideBarFoot({
  folded,
  onFold,
}: {
  /** As set, not as it looks (`useSideBarFolded`): its icons go as the bar starts to glide. */
  folded: boolean;
  /** The fold button, at the very bottom: open and folded in the same place. */
  onFold?: ((folded: boolean) => void) | undefined;
}) {
  const workspace = useActiveWorkspace();
  const { button, workspaceButton, panel } = useSettingsPanel();
  if (!workspace) return null;
  return (
    <div className="mt-auto flex shrink-0 flex-col gap-1 pt-8 pointer-coarse:pt-9">
      <div
        className={cn('flex gap-1', folded ? 'flex-col' : 'items-center pointer-coarse:min-h-9')}
      >
        {onFold && (
          // `transition-none`: „Bewegung reduzieren“ (index.css) eases every property for a moment –
          // `order` too, the button stood at the row's end for a frame.
          <span className={cn('flex transition-none', folded && 'order-last')}>
            <SideBarFoldButton folded={folded} onFold={onFold} />
          </span>
        )}
        <GlideInBar folded={folded}>
          <LanguageButton folded={folded} />
        </GlideInBar>
        <GlideInBar folded={folded}>
          <TooltipTrigger isDisabled={!folded}>
            <Button
              aria-label={t('Einstellungen')}
              size="icon"
              variant={button.open ? 'default' : 'ghost'}
              // The bar open, beside the fold button: grey as it.
              className={cn(!folded && !button.open && 'text-muted-foreground')}
              aria-expanded={button.open}
              onPress={button.onPress}
            >
              <GearSixIcon />
            </Button>
            <Tooltip placement="right">{t('Einstellungen')}</Tooltip>
          </TooltipTrigger>
        </GlideInBar>
        <span className={cn('flex shrink-0 gap-1', folded ? 'flex-col' : 'ml-auto')}>
          <GlideInBar folded={folded}>
            <WorkspaceButton {...workspaceButton} tip={folded} />
          </GlideInBar>
        </span>
      </div>
      <PreferencesPanel {...panel} />
    </div>
  );
}
