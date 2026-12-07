import { useState } from 'react';
import { Link2 } from 'lucide-react';
import { shiftStatusLabel, shiftWindow } from '../../shared/shifts.js';
import { Button, Field } from './controls.jsx';
import './shift-details.css';

export function ShiftFacts({ shift }) {
  return <>
    <div><dt>When</dt><dd><time dateTime={shift.startsAt}>{shiftWindow(shift)}</time></dd></div>
    {shift.crew && <div><dt>Crew</dt><dd>{shift.crew}</dd></div>}
    {shift.bring && <div><dt>Bring</dt><dd>{shift.bring}</dd></div>}
  </>;
}

export function ShiftStatus({ status }) {
  return <span className="shift-status" data-state={status}>{shiftStatusLabel[status]}</span>;
}

export function ShareShift({ project }) {
  const [feedback, setFeedback] = useState('');
  const [showLink, setShowLink] = useState(false);
  const url = new URL(`/projects/${encodeURIComponent(project.slug)}`, window.location.origin).href;

  async function copyLink() {
    setFeedback('');
    try {
      await navigator.clipboard.writeText(url);
      setFeedback('Shift link copied.');
    } catch {
      setShowLink(true);
      setFeedback('Copy the shift link below.');
    }
  }

  return <div className="shift-share">
    <Button variant="outline" aria-label="Copy shift link" onClick={copyLink}>
      <Link2 size={16} aria-hidden="true" /> Copy link
    </Button>
    <span role="status" className={feedback ? 'field-hint' : 'sr-only'}>{feedback}</span>
    {showLink && <Field label="Shift link" readOnly value={url} onFocus={(event) => event.currentTarget.select()} />}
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
