import freeEmailDomains from 'free-email-domains';
import { emailDomain, isCompanyDomain, orgDomain } from '@slider/shared';

/**
 * The maintained list of free and disposable mail providers (~15 000 domains, `free-email-domains`)
 * on top of the shared short list, which the web app uses only as a hint: this is the check that
 * counts.
 */
const FREE_MAIL = new Set<string>(freeEmailDomains);
export const isCompanyMailDomain = (domain: string) =>
  isCompanyDomain(domain) && !FREE_MAIL.has(domain);

/** `firma.de` → `Firma`, `mail.firma.co.uk` → `Firma`. */
export function nameFromDomain(domain: string): string {
  const labels = domain.split('.');
  let index = labels.length - 2;
  if (index > 0 && ['co', 'com', 'org', 'net', 'ac', 'gv', 'or'].includes(labels[index] ?? '')) {
    index -= 1;
  }
  const label = labels[Math.max(index, 0)] ?? domain;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * The firm's domain of an address, where a domain rule may stand (`mail-rules`) – `null` at a mail
 * provider (gmail.com, web.de …), where anyone has an address.
 */
export function ruleDomain(address: string): string | null {
  const domain = emailDomain(address.toLowerCase());
  const org = orgDomain(domain);
  return isCompanyMailDomain(domain) && isCompanyMailDomain(org) ? org : null;
}
