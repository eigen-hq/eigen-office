import { PaperPlaneTiltIcon } from '@phosphor-icons/react';
import { HeadButton } from '@/components/head-button';

/**
 * Sends the draft that is open, a reply or a new mail: in the page's head beside the list, in the
 * draft's own where it has the page to itself; a new mail's on a phone in the bar at the lower edge.
 */
export function SendMailButton() {
  return (
    <HeadButton
      label="Senden"
      icon={PaperPlaneTiltIcon}
      first
      onPress={() =>
        document
          .querySelector<HTMLFormElement>('[data-mail-reply] form, form[data-mail-new]')
          ?.requestSubmit()
      }
    />
  );
}
