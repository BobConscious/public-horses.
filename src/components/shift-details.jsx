import { useState } from 'react';
import { Link2 } from 'lucide-react';
import { serviceTime, shiftStatusLabel, shiftStop, shiftWindow, socialEnergyLabels } from '../../shared/shifts.js';
import { dateLabel } from '../ui.jsx';
import { Button, Field } from './controls.jsx';
import { GreeterMedia } from './venue-media.jsx';
import './shift-details.css';

export function ShiftFacts({ shift, socialEnergy, detail = false, separateArrival = false }) {
  const { welcome } = shift;
  return <>
    <div><dt>When</dt><dd><time dateTime={shift.startsAt}>{shiftWindow(shift)}</time></dd></div>
    {shift.crew && <div><dt>Crew</dt><dd>{shift.crew}</dd></div>}
    {shift.bring && <div><dt>Bring</dt><dd>{shift.bring}</dd></div>}
    {socialEnergy && <div><dt>Social setting</dt><dd>{socialEnergyLabels[socialEnergy]}</dd></div>}
    {welcome && <>
      {!separateArrival && <>
        <div><dt>Meet here</dt><dd>{welcome.entrance}</dd></div>
        <div><dt>Wear</dt><dd>{welcome.wear}</dd></div>
      </>}
      <div><dt>Experience</dt><dd>{welcome.experience === 'beginner'
        ? <span className="shift-status">No experience needed</span> : 'Experience needed'}</dd></div>
      <div><dt>Hard stop</dt><dd><time dateTime={shift.endsAt}>{shiftStop(shift)}</time>
        {detail && <span className="shift-stop-note">You can leave right at this time.</span>}</dd></div>
    </>}
  </>;
}

export function ShiftGreeter({ project }) {
  const host = project.shift?.welcome;
  if (!host) return null;
  const greeting = project.venue?.greeting;
  return <section className={greeting?.kind === 'video' ? 'shift-greeter shift-greeter--video' : 'shift-greeter'} aria-label="Your greeter">
    {greeting ? <GreeterMedia media={greeting} hostName={host.hostName} />
      : project.image && <img src={project.image.url} alt={project.image.alt} width="72" height="72" />}
    <div>
      <strong>{host.hostName} will meet you</strong>
      {host.hostNote && <p>{host.hostNote}</p>}
    </div>
  </section>;
}

export function ShiftStatus({ status }) {
  return <span className="shift-status" data-state={status}>{shiftStatusLabel[status]}</span>;
}

export function HoursReceipt({ offer }) {
  const { shift } = offer;
  function download() {
    downloadShiftText(offer.projectSlug, 'service-hours', [
      'Public Horses | Organizer-confirmed service',
      offer.projectTitle,
      offer.name,
      shift.organizer,
      shift.location,
      shiftWindow(shift),
      `Time served: ${serviceTime(shift.verifiedMinutes)} (${shift.verifiedMinutes} minutes)`,
      `Organizer record updated: ${dateLabel(shift.recordedAt.slice(0, 10))}`,
      new URL(`/projects/${encodeURIComponent(offer.projectSlug)}`, window.location.origin).href,
    ]);
  }
  return <div className="shift-receipt">
    <p><strong>{serviceTime(shift.verifiedMinutes)} verified</strong> · {shift.organizer}</p>
    <Button variant="outline" onClick={download}>Download hours receipt</Button>
  </div>;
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
