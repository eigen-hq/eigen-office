import { useAccount } from '@/features/auth';
import { FilesPreferences } from '@/features/cloud';
import { MailPreferences, NotifyPreferences } from '@/features/sender';
import { loadedVersion, useNewerVersion } from '@/lib/app-version';
import { showToast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { FieldGroup, FieldSeparator } from '@/components/ui/field';
import { ArrowClockwiseIcon } from '@phosphor-icons/react';
import { ThemeChoice } from './AppearanceChoices';
import { CallVoiceSection } from './CallVoiceSection';
import {
  AppsSection,
  ColorPicker,
  KeyHintsChoice,
  MotionChoice,
  PageAlignChoice,
  ViewDefaultChoice,
} from './PreferenceSections';

/**
 * All of „Einstellungen“, a card each: on its own page (`/einstellungen`) and in the side panel the
 * side bar's settings button opens (`PreferencesPanel`, the user, 2026-12-22).
 */
export function PreferenceCards() {
  const { user, version } = useAccount();
  // The release this page runs – `/me` already names the server's, newer once one came out.
  const running = loadedVersion() ?? version;
  const newer = useNewerVersion();
  return (
    <>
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
    </>
  );
}
