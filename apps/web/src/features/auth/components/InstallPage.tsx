import type { ReactNode } from 'react';
import {
  CaretDownIcon,
  CheckCircleIcon,
  DeviceMobileIcon,
  DotsThreeVerticalIcon,
  DownloadSimpleIcon,
  ExportIcon,
  PlusSquareIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react';
import { openInstallPrompt, useInstallState, type Phone } from '@/lib/install';
import { CenteredCard, CenteredLayout } from '@/shell/layouts/CenteredLayout';
import { Button } from '@/components/ui/button';
import { Item, ItemContent, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item';

/** The installed app's name, under its icon on the home screen (`cloud.webmanifest`). */
const APP_NAME = 'Eigen';

/**
 * The way to install the web app on this phone: Chrome's own dialog where it offers one, else the
 * steps by hand (an iPhone lets no page install itself).
 */
export function InstallPage({ phone }: { phone: Phone }) {
  const state = useInstallState();
  const homeScreen = phone === 'iphone' ? 'Home-Bildschirm' : 'Startbildschirm';
  return (
    <CenteredLayout docTitle="Installieren | Slider">
      {state === 'installed' ? (
        <CenteredCard
          icon={<CheckCircleIcon />}
          title={`${APP_NAME} ist installiert`}
          message={`Öffne „${APP_NAME}“ auf deinem ${homeScreen}.`}
        />
      ) : (
        <CenteredCard
          icon={<DeviceMobileIcon />}
          title={`${APP_NAME} installieren`}
          message={`Auf dem Handy öffnest du ${APP_NAME} als App von deinem ${homeScreen}.`}
        >
          {state === 'asked' ? (
            <Button size="lg" className="w-full" onPress={() => void openInstallPrompt()}>
              <DownloadSimpleIcon data-icon="inline-start" />
              Installieren
            </Button>
          ) : (
            <ItemGroup>
              {phone === 'iphone' ? (
                <>
                  {/* As Safari has it since iOS 26: „Teilen“ in the menu, the entry folded away. */}
                  <Step icon={<ExportIcon />}>Unter „•••“ auf „Teilen“ tippen</Step>
                  <Step icon={<CaretDownIcon />}>„Mehr anzeigen“ wählen</Step>
                  <Step icon={<PlusSquareIcon />}>„Zum Home-Bildschirm“ wählen</Step>
                </>
              ) : (
                <>
                  <Step icon={<DotsThreeVerticalIcon />}>Menü des Browsers öffnen</Step>
                  <Step icon={<PlusSquareIcon />}>„Zum Startbildschirm“ wählen</Step>
                </>
              )}
              <Step icon={<SquaresFourIcon />}>„{APP_NAME}“ dort öffnen</Step>
            </ItemGroup>
          )}
          <p className="text-sm text-muted-foreground">
            Schon installiert? Dann öffne „{APP_NAME}“ auf deinem {homeScreen}.
          </p>
        </CenteredCard>
      )}
    </CenteredLayout>
  );
}

function Step({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <Item role="listitem" variant="muted">
      <ItemMedia variant="icon">{icon}</ItemMedia>
      <ItemContent>
        <ItemTitle>{children}</ItemTitle>
      </ItemContent>
    </Item>
  );
}
