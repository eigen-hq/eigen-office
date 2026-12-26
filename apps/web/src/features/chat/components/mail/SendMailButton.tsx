import { PaperPlaneTiltIcon } from '@phosphor-icons/react';
import { HeadButton } from '@/components/head-button';
import { BottomNavAction } from '@/components/ui/bottom-nav';
import { useInBar } from '@/lib/path-end';

/**
 * Sends the draft that is open, a reply or a new mail: in the page's head beside the list, in the
 * draft's own where it has the page to itself; a new mail's on a phone in the bar at the lower edge.
 */
export function SendMailButton() {
  const inBar = useInBar();
  const send = () =>
    document
      .querySelector<HTMLFormElement>('[data-mail-reply] form, form[data-mail-new]')
      ?.requestSubmit();
  return inBar ? (
    <BottomNavAction icon={<PaperPlaneTiltIcon />} onPress={send}>
      Senden
    </BottomNavAction>
  ) : (
    <HeadButton label="Senden" icon={PaperPlaneTiltIcon} first onPress={send} />
  );
}
