import { Globe2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { setSiteLanguage } from '../i18n.js';
import { siteLanguages } from '../site-languages.js';

// Quiet by design: the site follows the browser's language, so most people never need this.
export function LanguageSwitcher({ className = '' }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  return (
    <label className={'site-language ' + className}>
      <span aria-hidden="true"><Globe2 size={15} />{siteLanguages[language] ?? language}</span>
      <select aria-label={t('nav.language')} value={language} onChange={(event) => setSiteLanguage(event.target.value)}>
        {Object.entries(siteLanguages).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
      </select>
    </label>
  );
}
