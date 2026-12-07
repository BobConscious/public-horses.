import { useState } from 'react';
import { serviceTime, shiftWindow } from '../shared/shifts.js';
import { Button, Checkbox, Field, Notice } from './components/controls.jsx';
import { downloadShiftText, ShiftStatus } from './components/shift-details.jsx';
import { TapCheckout } from './components/tap-checkout.jsx';
import { useApi } from './http.js';
import { ErrorNotice, LoadState, useLoad } from './ui.jsx';
import './shift-management.css';

function ShiftReportForm({ project, path, roster, saved, refresh }) {
  const api = useApi();
  const [report, setReport] = useState(saved);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState(null);
  const [minutesEdited, setMinutesEdited] = useState({});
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
        attendance: attendees.map(({ id, minutes }) => ({
          id, minutes: Number(form.get(id)), previousMinutes: minutesEdited[id] ? minutesEdited[id].prior : minutes,
        })),
      } });
      setReport(result.report);
      setMinutesEdited({});
      refresh();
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
            name={offer.id} type="number" min={0} max={1440}
            value={minutesEdited[offer.id]?.value ?? offer.minutes ?? ''}
            onChange={(event) => {
              const value = event.target.value;
              setMinutesEdited((edits) => ({ ...edits, [offer.id]: {
                value, prior: edits[offer.id] ? edits[offer.id].prior : offer.minutes,
              } }));
            }} />)}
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
  const load = useLoad(path, { pollMs: 2500 });
  const [openCheckout, setOpenCheckout] = useState(null);
  const [pending, setPending] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState(null);

  async function act(offer, action) {
    if (pending) return;
    setPending(offer.id);
    setError(null);
    setFeedback('');
    try {
      const place = path + `/places/${encodeURIComponent(offer.id)}`;
      if (action === 'prepare') {
        const { checkout } = await api(place + '/checkout', { method: 'POST' });
        setOpenCheckout(checkout?.verified ? null : offer.id);
      } else {
        await api(action === 'verify' ? place + '/checkout' : place, { method: 'PUT' });
        setFeedback(action === 'verify' ? `Service confirmed for ${offer.name}.` : `Place confirmed for ${offer.name}.`);
      }
      load.refresh();
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(null);
    }
  }

  function refresh() {
    setFeedback('');
    setError(null);
    load.reload();
  }

  if (!load.data) return <LoadState state={load} />;
  const { ended, roster, report, nextCrewShift, canCheckout } = load.data;
  const arrivals = roster.filter((offer) => offer.arrivedAt && offer.minutes === null);
  return <div className="shift-management">
    <div className="form-actions">
      <Button variant="outline" disabled={Boolean(pending)} onClick={refresh}>Refresh roster</Button>
    </div>
    <div aria-live="polite" aria-atomic="true">
      {arrivals.length > 0 && <p className="shift-arrival-notice"><strong>Arrived</strong> {arrivals.map((offer) => offer.name).join(', ')}</p>}
    </div>
    {roster.length ? <ul className="volunteer-offer-list">
      {roster.map((offer) => {
        const confirmed = offer.confirmed;
        const hasCheckout = openCheckout === offer.id && offer.checkout?.id;
        return <li key={offer.id} className="shift-roster-row">
          <div>
            <strong>{offer.name}</strong>
            {offer.phone ? <p><a href={`tel:${offer.phone.replace(/[^+\d]/gu, '')}`}>{offer.phone}</a></p>
              : offer.email && <p><a href={`mailto:${encodeURIComponent(offer.email).replace('%40', '@')}`}>{offer.email}</a></p>}
            {offer.note && <p>{offer.note}</p>}
            {offer.buddyName ? <p>Paired with {offer.buddyName}.</p> : offer.pairRequested && <p>Asked for a welcome buddy.</p>}
            <ShiftStatus status={offer.minutes > 0 ? 'attended' : offer.minutes === 0 ? 'absent'
              : confirmed ? 'confirmed' : ended ? 'unconfirmed' : 'pending'} />
            {offer.arrivedAt && offer.minutes === null && <span className="shift-status shift-arrived">Arrived</span>}
          </div>
          {!ended && !confirmed && <Button variant="outline" disabled={Boolean(pending)}
            aria-label={`Confirm place for ${offer.name}`} onClick={() => act(offer, 'place')}>
            {pending === offer.id ? 'Confirming…' : 'Confirm place'}
          </Button>}
          {canCheckout && confirmed && offer.minutes === null && <div className="shift-roster-actions">
            <div className="form-actions">
              <Button onClick={() => act(offer, 'verify')} aria-label={`Confirm service for ${offer.name}`}
                disabled={Boolean(pending)}>Confirm service</Button>
              {offer.arrivedAt && (!hasCheckout || offer.checkout.needsRestart) &&
                <Button variant="outline" aria-label={`Tap phones with ${offer.name}`}
                  onClick={() => act(offer, 'prepare')} disabled={Boolean(pending)}>Tap phones</Button>}
            </div>
            {hasCheckout && <TapCheckout key={offer.checkout.id} checkout={offer.checkout}
              path={path + `/places/${encodeURIComponent(offer.id)}/checkout/tap`} host onRefresh={load.refresh} />}
          </div>}
        </li>;
      })}
    </ul> : <p>No volunteers have requested a place.</p>}
    <ErrorNotice error={error} />
    <ErrorNotice error={load.error} />
    {feedback && <Notice>{feedback}</Notice>}
    {ended ? <ShiftReportForm project={project} path={path} roster={roster} saved={report} refresh={load.refresh} />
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
