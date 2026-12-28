import { t } from '@/lib/i18n';
export const isApplePlatform = () => /Mac|iPhone|iPad/.test(navigator.userAgent);

/** The search's key as the hint in its field says it (`isSearchKey`). */
export const searchKeyLabel = () => (isApplePlatform() ? '⌘F' : t('Strg F'));
