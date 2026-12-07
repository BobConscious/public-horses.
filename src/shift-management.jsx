import { useState } from 'react';
import { serviceTime, shiftWindow } from '../shared/shifts.js';
import { Button, Checkbox, Field, Notice } from './components/controls.jsx';
import { downloadShiftText, ShiftStatus } from './components/shift-details.jsx';
import { useApi } from './http.js';
import { ErrorNotice, LoadState, useLoad } from './ui.jsx';
import './shift-management.css';

function ShiftReportForm({ project, path, roster, saved }) {
  const api = useApi();
  const [report, setReport] = useState(saved);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState(null);
  const organization = project.profile.kind === 'organization';
  const attendees = roster.filter(({ confirmed }) => confirmed);

  async function save(event) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    setFeedback('');
    try {
      const result = await api(path + '/report', { method: 'PUT', body: {
        version: report?.version ?? 0, outcome: form.get('outcome'), visible: form.has('visible'),
        attendance: attendees.map(({ id }) => ({ id, minutes: Number(form.get(id)) })),
      } });
      setReport(result.report);
      setFeedback(result.report.visible ? 'Report saved and shared in the organization garden.' : 'Private report saved.');
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  function download() {
    downloadShiftText(project.slug, 'impact-report', [
      'Public Horses | Shift impact report',
      project.title,
      project.profile.name,
      project.location,
      shiftWindow(project.shift),
      `Volunteers who attended: ${report.volunteerCount}`,
      `Total verified time: ${serviceTime(report.verifiedMinutes)} (${report.verifiedMinutes} minutes)`,
      '',
      report.outcome,
    ]);
  }

  return <div className="shift-report">
    <h4>Attendance and impact</h4>
    <form className="stack-form" onSubmit={save}>
      {attendees.length ? <fieldset className="shift-attendance" disabled={pending}>
        <legend>Time served</legend>
        <p className="field-hint">Enter whole minutes. Leave the field empty if someone did not attend.</p>
        <div className="form-columns">
          {attendees.map((offer) => <Field key={offer.id} label={`Minutes for ${offer.name}`}
            name={offer.id} type="number" min={0} max={1440} defaultValue={offer.minutes || undefined} />)}
        </div>
      </fieldset> : <p className="field-hint">No volunteers had a confirmed place.</p>}
      <Field name="outcome" label="What did the group accomplish?" as="textarea" required rows={3} maxLength={360}
        defaultValue={saved?.outcome} disabled={pending}
        hint={organization ? 'This text appears in the public garden if you share the report. Omit names and contact details.' : undefined} />
      {organization && <Checkbox name="visible" label="Share the outcome and totals in the public garden"
        defaultChecked={saved?.visible ?? false} disabled={pending} />}
      <ErrorNotice error={error} />
      {feedback && <Notice>{feedback}</Notice>}
      <div className="form-actions"><Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save impact report'}</Button></div>
    </form>
    {report && <section className="shift-report-result" aria-label="Saved impact report">
      <dl className="project-facts">
        <div><dt>Attended</dt><dd>{report.volunteerCount}</dd></div>
        <div><dt>Verified time</dt><dd>{serviceTime(report.verifiedMinutes)}</dd></div>
      </dl>
      <div className="form-actions">
        <Button variant="outline" onClick={download}>Download impact report</Button>
        {report.visible && <Button variant="plain" href={`/profiles/${encodeURIComponent(project.profile.slug)}#organization-garden`}>
          View organization garden
        </Button>}
      </div>
    </section>}
  </div>;
}

function ShiftManagement({ project }) {
  const api = useApi();
  const path = `/mine/projects/${encodeURIComponent(project.id)}/shift`;
  const load = useLoad(path);
  const [newPlaces, setNewPlaces] = useState([]);
  const [pending, setPending] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState(null);

  async function confirm(offer) {
    if (pending) return;
    setPending(offer.id);
    setError(null);
    setFeedback('');
    try {
      await api(path + `/places/${encodeURIComponent(offer.id)}`, { method: 'PUT' });
      setNewPlaces((ids) => [...ids, offer.id]);
      setFeedback(`Place confirmed for ${offer.name}.`);
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(null);
    }
  }

  function refresh() {
    setNewPlaces([]);
    setFeedback('');
    setError(null);
    load.reload();
  }

  if (!load.data) return <LoadState state={load} />;
  const { ended, roster, report, nextCrewShift } = load.data;
  return <div className="shift-management">
    <div className="form-actions">
      <Button variant="outline" disabled={Boolean(pending)} onClick={refresh}>Refresh roster</Button>
    </div>
    {roster.length ? <ul className="volunteer-offer-list">
      {roster.map((offer) => {
        const confirmed = offer.confirmed || newPlaces.includes(offer.id);
        return <li key={offer.id}>
          <div>
            <strong>{offer.name}</strong>
            <p><a href={`mailto:${encodeURIComponent(offer.email).replace('%40', '@')}`}>{offer.email}</a></p>
            {offer.note && <p>{offer.note}</p>}
            <ShiftStatus status={confirmed ? 'confirmed' : ended ? 'unconfirmed' : 'pending'} />
          </div>
          {!ended && !confirmed && <Button variant="outline" disabled={Boolean(pending)}
            aria-label={`Confirm place for ${offer.name}`} onClick={() => confirm(offer)}>
            {pending === offer.id ? 'Confirming…' : 'Confirm place'}
          </Button>}
        </li>;
      })}
    </ul> : <p>No volunteers have requested a place.</p>}
    <ErrorNotice error={error} />
    {feedback && <Notice>{feedback}</Notice>}
    {ended ? <ShiftReportForm project={project} path={path} roster={roster} saved={report} />
      : <p className="field-hint">After the shift ends, record attendance and what the group accomplished.</p>}
    {nextCrewShift && <p className="shift-next">Next shift with this crew · <a href={`/projects/${encodeURIComponent(nextCrewShift.slug)}`}>
      {nextCrewShift.title}
    </a></p>}
  </div>;
}

export function ManageShift({ project }) {
  const [open, setOpen] = useState(false);
  return <details className="project-offers" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Shift roster and impact <span className="field-hint">· {project.offerCount} {project.offerCount === 1 ? 'request' : 'requests'}</span></summary>
    {open && <ShiftManagement project={project} />}
  </details>;
}
