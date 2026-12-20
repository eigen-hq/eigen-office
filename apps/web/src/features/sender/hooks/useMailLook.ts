import { useStoredChoice } from '@/features/cloud';

const MAIL_LOOK = 'slider.mail.view';
const MAIL_LOOKS = ['mail', 'chat'] as const;

/**
 * How a mail of people from outside shows: as cards, or as a chat (`MailViewToggle`) – one choice
 * for every mail, kept in this browser.
 */
export const useMailLook = () => useStoredChoice(MAIL_LOOK, MAIL_LOOKS, 'mail');
