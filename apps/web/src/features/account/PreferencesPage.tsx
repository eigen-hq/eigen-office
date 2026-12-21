import { SettingsLayout } from '@/shell/layouts/SettingsLayout';
import { useAccount } from '@/features/auth';
import { canPlaceApps, FilesPreferences } from '@/features/cloud';
import { MailPreferences, NotifyPreferences } from '@/features/sender';
import { loadedVersion, useNewerVersion } from '@/lib/app-version';
import { ThemeChoice } from './components/AppearanceChoices';
import { CallVoiceSection } from './components/CallVoiceSection';
import {
  AppsSection,
  ColorPicker,
  KeyHintsChoice,
  MotionChoice,
  PageAlignChoice,
  ViewDefaultChoice,
} from './components/PreferenceSections';
import { Button } from '@/components/ui/button';
import { showToast } from '@/lib/toast';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { FieldGroup, FieldSeparator } from '@/components/ui/field';
import {
  ArrowClockwiseIcon,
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
 * reached by the account menu.
 */
export function Component() {
  const { user, version } = useAccount();
  // The release this page runs – `/me` already names the server's, newer once one came out.
  const running = loadedVersion() ?? version;
  const newer = useNewerVersion();

  return (
    <SettingsLayout
      docTitle="Einstellungen | Slider"
      title="Einstellungen"
      leading={<GearSixIcon className="text-muted-foreground" />}
      back="app"
      nav={NAV}
    >
      <Card id="darstellung" role="region" aria-label="Darstellung" className="scroll-mt-4">
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Darstellung
          </CardTitle>
          <CardDescription>Gilt überall, in jeder App.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-(--card-spacing)">
          {/* shadcn's fields, a separator between them. */}
          <FieldGroup>
            <ColorPicker color={user.color} onNotify={showToast} />
            <FieldSeparator />
            <ThemeChoice />
            <FieldSeparator />
            <ViewDefaultChoice />
            <FieldSeparator />
            <PageAlignChoice />
            <FieldSeparator />
            <MotionChoice />
            <FieldSeparator />
            <KeyHintsChoice />
          </FieldGroup>
        </CardContent>
      </Card>
      <CallVoiceSection onNotify={showToast} />
      <NotifyPreferences />
      <AppsSection />
      <FilesPreferences onNotify={showToast} />
      <MailPreferences />
      <Card id="version" role="region" aria-label="Version" className="scroll-mt-4">
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Version
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-(--card-spacing)">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="text-sm text-foreground">
              {running ? `Version ${running}` : 'Entwicklungsversion'}
              {newer && <span className="text-muted-foreground"> | Version {newer} ist da</span>}
            </p>
            {newer && (
              <Button onPress={() => window.location.reload()}>
                <ArrowClockwiseIcon data-icon="inline-start" />
                Neu laden
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </SettingsLayout>
  );
}
