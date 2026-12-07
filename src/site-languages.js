export const siteLanguages = Object.freeze({
  en: 'English',
  ru: 'Русский',
  uk: 'Українська',
  es: 'Español',
  vi: 'Tiếng Việt',
});

export function chooseSiteLanguage(preferences) {
  for (const tag of preferences) {
    if (typeof tag !== 'string') continue;
    const language = tag.trim().toLowerCase().split('-')[0];
    if (Object.hasOwn(siteLanguages, language)) return language;
  }
  return 'en';
}
