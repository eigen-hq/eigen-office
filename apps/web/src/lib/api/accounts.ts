import { API_PREFIX } from '@slider/shared';

/** Data rights: the own account's ZIP export in „Konto & Anmeldung“ (BER-145). */

/** Download link of the own data (a plain GET: the browser saves the ZIP). */
export const ACCOUNT_EXPORT_URL = `${API_PREFIX}/me/export`;
