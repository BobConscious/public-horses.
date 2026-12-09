import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { fields } from '../../shared/catalog.js';
import { fieldName } from '../ui.jsx';
import { SeedIcon } from './seed-icon.jsx';
import './help-guide.css';

// "Not sure how to help?" asks what the member wants more of, then filters by that seed.
// Give the world you want to live in: want nourishment, give nourishment.
export function HelpGuide({ onChoose, onClose }) {
  const { t } = useTranslation();
  const dialog = useRef(null);
  const heading = useRef(null);

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    heading.current.focus();
  }, []);

  return (
    <dialog ref={dialog} className="help-guide" aria-labelledby="help-guide-title" onClose={onClose}>
      <button type="button" className="help-guide-close" aria-label={t('guide.close')} onClick={() => dialog.current.close()}>
        <X size={22} aria-hidden="true" />
      </button>
      <h2 id="help-guide-title" ref={heading} tabIndex={-1}>{t('guide.question')}</h2>
      <ul className="help-guide-seeds">
        {fields.map(({ id }, index) => (
          <li key={id}>
            <button type="button" className="help-guide-seed" style={{ '--boil-delay': `${index * -170}ms` }} onClick={() => onChoose(id)}>
              <span className="help-guide-icon"><SeedIcon field={id} size={64} /></span>
              {fieldName(id)}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="help-guide-all" onClick={() => onChoose('all')}>{t('guide.all')}</button>
    </dialog>
  );
}
