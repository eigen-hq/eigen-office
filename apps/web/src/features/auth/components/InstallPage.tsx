import type { ReactNode } from 'react';
import { PRODUCT_NAME } from '@slider/shared';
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
import { APP_NAMES } from '@/lib/apps';
import { openInstallPrompt, useInstallState, type Phone } from '@/lib/install';
import { CenteredCard, CenteredLayout } from '@/shell/layouts/CenteredLayout';
import { Button } from '@/components/ui/button';
import { Item, ItemContent, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item';

/** The name under the icon on the home screen (`cloud.webmanifest`). */
const ICON_NAME = APP_NAMES.cloud;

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
          title={`${PRODUCT_NAME} ist installiert`}
          message={`Öffne „${ICON_NAME}“ auf deinem ${homeScreen}.`}
        />
      ) : (
        <CenteredCard
          icon={<DeviceMobileIcon />}
          title={`${PRODUCT_NAME} installieren`}
          message={`Auf dem Handy öffnest du ${PRODUCT_NAME} als App von deinem ${homeScreen}.`}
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
              <Step icon={<SquaresFourIcon />}>„{ICON_NAME}“ dort öffnen</Step>
            </ItemGroup>
          )}
          <p className="text-sm text-muted-foreground">
            Schon installiert? Dann öffne „{ICON_NAME}“ auf deinem {homeScreen}.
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
