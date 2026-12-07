import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { Link2 } from 'lucide-react';
import { shiftStatusLabel, shiftWindow } from '../../shared/shifts.js';
import { Button, Field } from './controls.jsx';
import './shift-details.css';

export function ShiftFacts({ shift }) {
  const { t, i18n } = useTranslation();
  return <>
    <div><dt>{t('card.when')}</dt><dd><time dateTime={shift.startsAt}>{shiftWindow(shift, i18n.resolvedLanguage)}</time></dd></div>
    {shift.crew && <div><dt>{t('shift.crew')}</dt><dd>{shift.crew}</dd></div>}
    {shift.bring && <div><dt>{t('shift.bring')}</dt><dd>{shift.bring}</dd></div>}
  </>;
}

export function ShiftStatus({ status }) {
  const { t } = useTranslation();
  const label = shiftStatusLabel[status] && t('shift.status.' + status);
  return <span className="shift-status" data-state={status}>{label}</span>;
}

export function ShareShift({ project }) {
  const { t } = useTranslation();
  const [feedback, setFeedback] = useState('');
  const [showLink, setShowLink] = useState(false);
  const url = new URL(`/projects/${encodeURIComponent(project.slug)}`, window.location.origin).href;

  async function copyLink() {
    setFeedback('');
    try {
      await navigator.clipboard.writeText(url);
      setFeedback('shift.copied');
    } catch {
      setShowLink(true);
      setFeedback('shift.copyBelow');
    }
  }

  return <div className="shift-share">
    <Button variant="outline" aria-label={t('shift.copyLabel')} onClick={copyLink}>
      <Link2 size={16} aria-hidden="true" /> {t('shift.copy')}
    </Button>
    <span role="status" className={feedback ? 'field-hint' : 'sr-only'}>{feedback && t(feedback)}</span>
    {showLink && <Field label={t('shift.link')} readOnly value={url} onFocus={(event) => event.currentTarget.select()} />}
  </div>;
}

export function downloadShiftText(slug, suffix, lines) {
  const address = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = address;
  link.download = `${slug}-${suffix}.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(address), 1000);
}
