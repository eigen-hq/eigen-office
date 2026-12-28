import { reloadHeld } from './app-version';
import { keepLanguage, language, t, type Language } from './i18n';
import { showToast } from './toast';

/** The interface in the other language: the page loads anew – not while that would end a call or a recording. */
export function chooseLanguage(next: Language) {
  if (next === language) return;
  if (reloadHeld()) {
    showToast(
      t('Die Sprache lässt sich erst nach dem Anruf oder der Aufnahme wechseln.'),
      'danger',
    );
    return;
  }
  keepLanguage(next);
  window.location.reload();
}
