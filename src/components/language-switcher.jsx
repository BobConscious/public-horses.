import { Globe2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { setSiteLanguage } from '../i18n.js';
import { siteLanguages } from '../site-languages.js';

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  return (
    <label className="site-language">
      <span aria-hidden="true"><Globe2 size={16} />{language.toUpperCase()}</span>
      <select aria-label={t('nav.language')} value={language} onChange={(event) => setSiteLanguage(event.target.value)}>
        {Object.entries(siteLanguages).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
      </select>
    </label>
  );
}
