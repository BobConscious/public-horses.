import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { chooseSiteLanguage, siteLanguages } from './site-languages.js';
import en from './locales/en.json';
import ru from './locales/ru.json';
import uk from './locales/uk.json';
import es from './locales/es.json';
import vi from './locales/vi.json';

const storageKey = 'ph-language';

function savedLanguage() {
  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

export const siteI18n = i18next.createInstance().use(initReactI18next);
siteI18n.init({
  resources: { en: { translation: en }, ru: { translation: ru }, uk: { translation: uk }, es: { translation: es }, vi: { translation: vi } },
  lng: chooseSiteLanguage([savedLanguage(), ...(navigator.languages ?? []), navigator.language]),
  supportedLngs: Object.keys(siteLanguages),
  fallbackLng: 'en',
  keySeparator: false,
  initAsync: false,
  interpolation: { escapeValue: false },
});

function updatePageLanguage(language) {
  document.documentElement.lang = language;
  const about = /^\/about\/?$/.test(window.location.pathname);
  document.title = siteI18n.t(about ? 'about.documentTitle' : 'site.title');
}

updatePageLanguage(siteI18n.resolvedLanguage);
siteI18n.on('languageChanged', updatePageLanguage);

export function setSiteLanguage(language) {
  if (!Object.hasOwn(siteLanguages, language)) return;
  siteI18n.changeLanguage(language);
  try {
    window.localStorage.setItem(storageKey, language);
  } catch {
    // Continue with the selected language for this page if storage is unavailable.
  }
}

const errorKeys = new Map(Object.entries(en)
  .filter(([key]) => key.startsWith('apiError.'))
  .map(([key, message]) => [message, key]));

export function siteError(t, error) {
  if (error.translationKey) return t(error.translationKey);
  const message = error.message ?? error;
  const key = errorKeys.get(message);
  if (key) return t(key);
  return error instanceof TypeError || message === en['error.request'] ? t('error.request') : message;
}

export function formError(form) {
  const field = Array.from(form.elements).find((control) => control.willValidate && !control.validity.valid);
  if (!field) return null;
  field.focus();
  const { valueMissing, typeMismatch, tooShort } = field.validity;
  const translationKey = valueMissing ? 'error.required' : typeMismatch ? 'error.email'
    : tooShort ? 'error.passwordLength' : 'error.form';
  return { translationKey };
}
