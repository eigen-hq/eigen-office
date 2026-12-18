import { LOGIN_ERRORS, PRODUCT_NAME, type LoginError, type SignupMode } from '@slider/shared';

/** The URL half (safe `returnTo`, login links) is app-wide: `lib/routes` builds on it too. */
export { loginPath, providerLoginUrl, safeReturnTo } from '@/lib/return-to';

export const isLoginError = (value: string | null): value is LoginError =>
  value !== null && (LOGIN_ERRORS as readonly string[]).includes(value);

/**
 * Friendly explanations for `/login?error=<code>` – the platform's login is the only way in, so
 * only what it can answer; any other code reads as „failed“.
 */
const LOGIN_ERROR_COPY: Partial<Record<LoginError, { title: string; message: string }>> = {
  no_email: {
    title: 'Keine E-Mail-Adresse erhalten',
    message:
      'Eure Firmen-Anmeldung hat uns keine E-Mail-Adresse geschickt. Ohne sie können wir dich nicht anmelden – frag euren Admin.',
  },
  email_unverified: {
    title: 'E-Mail-Adresse nicht bestätigt',
    message:
      'Eure Firmen-Anmeldung meldet die E-Mail-Adresse als nicht bestätigt. Bestätige sie dort und versuche es erneut.',
  },
  denied: {
    title: 'Anmeldung abgebrochen',
    message: 'Die Anmeldung wurde abgebrochen oder nicht erlaubt. Versuche es erneut.',
  },
  rate_limited: {
    title: 'Zu viele Anmeldeversuche',
    message: 'Zu viele Anmeldeversuche von hier. Bitte versuch es in ein paar Minuten noch einmal.',
  },
  account_blocked: {
    title: 'Konto gesperrt',
    message: `Dieses Konto ist für ${PRODUCT_NAME} gesperrt. Wende dich an euren Admin, wenn du glaubst, dass das ein Irrtum ist.`,
  },
};

const FAILED = {
  title: 'Anmeldung fehlgeschlagen',
  message: 'Bei der Anmeldung ist etwas schiefgelaufen. Bitte versuche es erneut.',
};

export const loginErrorCopy = (code: LoginError) => LOGIN_ERROR_COPY[code] ?? FAILED;

/** Under the login card: how an account comes about with this instance's `SIGNUP` (BER-130). */
export function signupHintCopy(signup: SignupMode): string {
  switch (signup) {
    case 'open':
      return 'Noch kein Konto? Es wird beim ersten Anmelden automatisch erstellt.';
    case 'domains':
      return 'Noch kein Konto? Es wird beim ersten Anmelden mit deiner Firmenadresse automatisch erstellt.';
    case 'company':
      return 'Noch kein Konto? Du brauchst eine Einladung – oder deine Firma ist schon dabei, dann meldest du dich einfach mit deiner Firmenadresse an.';
    case 'invite':
      return 'Noch kein Konto? Du brauchst eine Einladung – das Konto wird beim ersten Anmelden über den Einladungslink erstellt.';
  }
}
