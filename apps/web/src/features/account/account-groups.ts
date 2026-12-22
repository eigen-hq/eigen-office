import { SETTING_ICONS } from '@/components/setting-rows';

/** The groups of „Konto & Anmeldung“ (`AccountRows`), in order: the page's side nav, the panel's tabs. */
export const ACCOUNT_GROUPS = [
  { id: 'profil', title: 'Profil', icon: SETTING_ICONS.profil },
  { id: 'anmeldung', title: 'Anmeldung', icon: SETTING_ICONS.anmeldung },
  { id: 'konten', title: 'Verknüpfte Konten', icon: SETTING_ICONS.konten },
  { id: 'ki-apps', title: 'KI-Apps', icon: SETTING_ICONS['ki-apps'] },
  { id: 'daten', title: 'Deine Daten', icon: SETTING_ICONS.daten },
];
