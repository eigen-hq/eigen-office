import { SettingsLayout } from '@/shell/layouts/SettingsLayout';
import { canPlaceApps } from '@/features/cloud';
import {
  BellIcon,
  DotsSixIcon,
  EnvelopeSimpleIcon,
  FolderIcon,
  GearSixIcon,
  InfoIcon,
  PaletteIcon,
  PhoneIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { PreferenceCards } from './components/PreferenceCards';

/** The page's sections, in order, for the nav at the side. */
const NAV = [
  { id: 'darstellung', title: 'Darstellung', icon: PaletteIcon },
  { id: 'anrufe', title: 'Anrufe', icon: PhoneIcon },
  { id: 'benachrichtigungen', title: 'Benachrichtigungen', icon: BellIcon },
  // Cloud's app only: where each app's pages open.
  ...(canPlaceApps() ? ([{ id: 'apps', title: 'Apps', icon: DotsSixIcon }] as const) : []),
  { id: 'dateien', title: 'Dateien', icon: FolderIcon },
  { id: 'mail', title: 'Post', icon: EnvelopeSimpleIcon },
  { id: 'version', title: 'Version', icon: InfoIcon },
] as const satisfies readonly { id: string; title: string; icon: PhosphorIcon }[];

/**
 * `/einstellungen` – "Einstellungen": one page for all your own, whichever app you came from –
 * your colour first (every app), the voice agents speak with in your calls, then how the files
 * open and how the mail list looks. Each section under its own icon, as in the nav – not under the
 * app it came from (the user, 2026-12-17). Kept apart from "Konto & Anmeldung" (`/konto`), which
 * is only about who you are and how you sign in, and from the instance's dashboard (`/instanz`),
 * reached by the account menu. From Cloud's and Sender's side bar the same opens as a side panel
 * (`PreferencesPanel`).
 */
export function Component() {
  return (
    <SettingsLayout
      docTitle="Einstellungen | Slider"
      title="Einstellungen"
      leading={<GearSixIcon className="text-muted-foreground" />}
      back="app"
      nav={NAV}
    >
      <PreferenceCards />
    </SettingsLayout>
  );
}
