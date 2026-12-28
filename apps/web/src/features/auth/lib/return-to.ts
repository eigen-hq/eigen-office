import { LOGIN_ERRORS, PRODUCT_NAME, type LoginError } from '@slider/shared';
import { t } from '@/lib/i18n';

export const isLoginError = (value: string | null): value is LoginError =>
  value !== null && (LOGIN_ERRORS as readonly string[]).includes(value);

/**
 * Friendly explanations for `/login?error=<code>` – the platform's login is the only way in, so
 * only what it can answer; any other code reads as „failed“.
 */
const LOGIN_ERROR_COPY: Partial<Record<LoginError, { title: string; message: string }>> = {
  no_email: {
    title: t('Keine E-Mail-Adresse erhalten'),
    message: t(
      'Eure Firmen-Anmeldung hat uns keine E-Mail-Adresse geschickt. Ohne sie können wir dich nicht anmelden – frag euren Admin.',
    ),
  },
  denied: {
    title: t('Anmeldung abgebrochen'),
    message: t('Die Anmeldung wurde abgebrochen oder nicht erlaubt. Versuche es erneut.'),
  },
  account_blocked: {
    title: t('Konto gesperrt'),
    message: t(
      'Dieses Konto ist für {{productName}} gesperrt. Wende dich an euren Admin, wenn du glaubst, dass das ein Irrtum ist.',
      { productName: PRODUCT_NAME },
    ),
  },
};

const FAILED = {
  title: t('Anmeldung fehlgeschlagen'),
  message: t('Bei der Anmeldung ist etwas schiefgelaufen. Bitte versuche es erneut.'),
};

export const loginErrorCopy = (code: LoginError) => LOGIN_ERROR_COPY[code] ?? FAILED;
