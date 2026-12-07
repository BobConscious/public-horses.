import { useEffect, useRef, useState } from 'react';
import { fields, supportKinds } from '../shared/catalog.js';
import { matchOpportunities, serviceModes } from '../shared/volunteering.js';
import { serviceTime, shiftWindow } from '../shared/shifts.js';
import { signInLink } from './auth.jsx';
import { Button, Checkbox, Field, Notice } from './components/controls.jsx';
import { PlacePicker } from './components/place-picker.jsx';
import { ProjectCard } from './components/listings.jsx';
import { downloadShiftText, ShiftStatus } from './components/shift-details.jsx';
import { useApi } from './http.js';
import { ErrorNotice, LoadState, dateLabel, kindName, useLoad } from './ui.jsx';
import './volunteering.css';

function VolunteerProfileEditor({ profile, onSaved, onCancel }) {
  const api = useApi();
  const [mode, setMode] = useState(profile?.mode ?? '');
  const [place, setPlace] = useState(profile?.place ?? null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const saving = useRef(false);

  async function save(event) {
    event.preventDefault();
    if (saving.current) return;
    const form = new FormData(event.currentTarget);
    saving.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await api('/mine/volunteer', { method: 'PUT', body: {
        ...Object.fromEntries(form), placeId: place?.id ?? null, types: form.getAll('types'), fields: form.getAll('fields'),
      } });
      onSaved(result.profile);
    } catch (failure) {
      setError(failure);
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return (
    <form className="stack-form volunteer-profile-form" aria-labelledby="volunteer-profile-heading" onSubmit={save}>
      <h2 id="volunteer-profile-heading">Volunteer profile</h2>
      <p>Your profile is private. You choose what to share each time you offer to help.</p>
      <fieldset disabled={pending}>
        <legend>How can you help?</legend>
        <div className="volunteer-options">
          {supportKinds.map(({ id, label }) => <Checkbox key={id} label={label} name="types" value={id}
            defaultChecked={profile?.types.includes(id)} />)}
        </div>
      </fieldset>
      <div className="form-columns">
        <Field label="Where can you help?" as="select" name="mode" disabled={pending} value={mode}
          onChange={(event) => setMode(event.target.value)}>
          <option value="">Anywhere</option>
          {serviceModes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </Field>
        <Field label="Maximum time in minutes" optional type="number" name="maxMinutes" disabled={pending}
          min={1} defaultValue={profile?.maxMinutes ?? undefined}
          hint="A limit hides opportunities without a time estimate." />
      </div>
      {mode === 'local' && <PlacePicker value={place} onChange={setPlace} disabled={pending} optional={false}
        label="City for in-person service" hint="Choose a city where you can help in person." />}
      <fieldset disabled={pending}>
        <legend>Interests <span className="optional">Optional</span></legend>
        <div className="volunteer-options">
          {fields.map(({ id, label }) => <Checkbox key={id} label={label} name="fields" value={id}
            defaultChecked={profile?.fields.includes(id)} />)}
        </div>
      </fieldset>
      <div className="form-columns">
        <Field label="Usual availability" optional name="availability" disabled={pending} maxLength={200}
          defaultValue={profile?.availability} placeholder="Saturday mornings, Eastern time" />
        <Field label="Skills you can offer" optional name="skills" disabled={pending} maxLength={280}
          defaultValue={profile?.skills} placeholder="Bilingual editing, event setup" />
      </div>
      <ErrorNotice error={error} />
      <div className="form-actions">
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save and find matches'}</Button>
        {onCancel && <Button variant="plain" disabled={pending} onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}

function HoursReceipt({ offer }) {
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

function SentOffers({ offers, onWithdraw }) {
  const api = useApi();
  const [confirm, setConfirm] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  async function withdraw() {
    setPending(true);
    setError(null);
    try {
      await api(`/mine/volunteer/offers/${encodeURIComponent(confirm)}`, { method: 'DELETE' });
      onWithdraw(confirm);
      setConfirm(null);
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="sent-offers" aria-labelledby="sent-offers-heading">
      <h2 id="sent-offers-heading">Offers you sent</h2>
      {offers.length ? <ul className="volunteer-offer-list">
        {offers.map((offer) => <li key={offer.id}>
          <div><a href={`/projects/${encodeURIComponent(offer.projectSlug)}`}>{offer.projectTitle}</a>
            {offer.shift ? <>
              <p>{shiftWindow(offer.shift)}</p>
              <ShiftStatus status={offer.shift.status} />
              {offer.shift.status === 'attended' && <HoursReceipt offer={offer} />}
            </> : <p>{kindName(offer.type)} · {dateLabel(offer.createdAt.slice(0, 10))}</p>}
          </div>
          {confirm === offer.id ? <div className="form-actions">
            <Button onClick={withdraw} disabled={pending}>{pending ? 'Withdrawing…' : 'Confirm withdrawal'}</Button>
            <Button variant="plain" disabled={pending} onClick={() => setConfirm(null)}>Cancel</Button>
          </div> : (!offer.shift || offer.shift.canWithdraw) &&
            <Button variant="outline" disabled={pending} onClick={() => setConfirm(offer.id)}>Withdraw offer</Button>}
        </li>)}
      </ul> : <p>You have no offers here.</p>}
      <ErrorNotice error={error} />
    </section>
  );
}

function VolunteerMatches({ profile, opportunities, onEdit }) {
  const matches = opportunities.data ? matchOpportunities(opportunities.data.projects, profile) : [];
  return (
    <section className="volunteer-matches" aria-labelledby="matches-heading">
      <div className="volunteer-section-heading">
        <h2 id="matches-heading">Your matches</h2>
        <Button variant="outline" onClick={onEdit}>Edit volunteer profile</Button>
      </div>
      <p>Check the schedule and current availability before you offer to help.</p>
      {!opportunities.data ? <LoadState state={opportunities} /> : matches.length ? (
        <div className="project-cards">
          {matches.map(({ project, reasons }) => <ProjectCard key={project.id} project={project} heading="h3" matchReasons={reasons} />)}
        </div>
      ) : <p className="notice">No open opportunities match these preferences. Update your profile or browse the service board.</p>}
    </section>
  );
}

export function VolunteerPage({ user, sessionReady }) {
  const account = useLoad(user ? '/mine/volunteer' : null);
  const opportunities = useLoad(user ? '/projects' : null);
  const [savedProfile, setSavedProfile] = useState(null);
  const [editing, setEditing] = useState(false);
  const [withdrawn, setWithdrawn] = useState([]);
  const profile = savedProfile ?? account.data?.profile;

  return (
    <div className="page-panel volunteer-page container">
      <h1>Find a way to help</h1>
      <p>Tell us how you can help. See open opportunities that fit.</p>
      {!sessionReady ? <p role="status">Checking your session…</p> : !user ? (
        <div className="form-actions">
          <Button href={signInLink('/volunteer')}>Sign in to save preferences</Button>
          <Button href="/#projects" variant="outline">Browse the service board</Button>
        </div>
      ) : !account.data ? <LoadState state={account} /> : (
        <>
          {editing || !profile ? <VolunteerProfileEditor profile={profile} onCancel={profile ? () => setEditing(false) : null}
            onSaved={(saved) => { setSavedProfile(saved); setEditing(false); }} /> : (
            <VolunteerMatches profile={profile} opportunities={opportunities} onEdit={() => setEditing(true)} />
          )}
          <SentOffers offers={account.data.offers.filter(({ id }) => !withdrawn.includes(id))}
            onWithdraw={(id) => setWithdrawn((ids) => [...ids, id])} />
          <Button href="/#projects" variant="outline">Browse all opportunities</Button>
        </>
      )}
    </div>
  );
}

function OfferForm({ project, type, user, shiftAccount, onSent }) {
  const ownAccount = useLoad(shiftAccount ? null : '/mine/volunteer');
  const account = shiftAccount ?? ownAccount;
  const api = useApi();
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const sending = useRef(false);

  async function send(event) {
    event.preventDefault();
    if (sending.current) return;
    const body = Object.fromEntries(new FormData(event.currentTarget));
    sending.current = true;
    setPending(true);
    setError(null);
    try {
      const { offer } = await api(`/projects/${encodeURIComponent(project.slug)}/offers/${type}`, { method: 'POST', body });
      setSent(true);
      onSent?.(offer);
    } catch (failure) {
      setError(failure);
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  const alreadySent = account.data?.offers.some((offer) => offer.projectId === project.id && offer.type === type);
  if (!project.shift && (sent || alreadySent)) return <Notice>Offer sent. The organizer will confirm next steps. <a href="/volunteer#sent-offers-heading">View your offers</a></Notice>;
  if (!account.data) return <LoadState state={account} />;
  const { profile } = account.data;
  return (
    <form className="stack-form volunteer-response-form" aria-label={project.shift ? 'Request a place' : `Offer ${kindName(type).toLowerCase()}`} onSubmit={send}>
      <p>{project.shift ? <>Share your contact details with {project.profile.name} to request a place.</>
        : <>Share the details below with {project.profile.name}. The organizer will use them to reply.</>}</p>
      <div className="form-columns">
        <Field label="Your name" required name="name" maxLength={80} defaultValue={user.name} disabled={pending} />
        <Field label="Reply email" required type="email" name="email" maxLength={254} defaultValue={user.email} disabled={pending} />
      </div>
      {!project.shift && <Field label="When can you help?" required name="availability" maxLength={200}
        defaultValue={profile?.availability} disabled={pending} hint="Give the day, time, and time zone that work for this task." />}
      <Field label="Message for the organizer" optional as="textarea" name="note" rows={3} maxLength={500} disabled={pending}
        defaultValue={type === 'skills' ? profile?.skills : undefined} hint="Include skills or details that apply to this request." />
      <ErrorNotice error={error} />
      <div className="form-actions"><Button type="submit" disabled={pending}>
        {pending ? 'Sending…' : project.shift ? 'Send request' : 'Send offer'}
      </Button></div>
    </form>
  );
}

export function OfferResponse({ project, type, user, sessionReady }) {
  const id = `${type}-offer`;
  const [expanded, setExpanded] = useState(() => window.location.hash === `#${id}`);
  const panel = useRef(null);
  const label = `Offer ${kindName(type).toLowerCase()}`;

  useEffect(() => {
    if (window.location.hash === `#${id}`) panel.current?.scrollIntoView();
  }, [id, sessionReady]);

  if (!sessionReady) return <p className="field-hint" role="status">Checking your session…</p>;
  return (
    <div className="volunteer-response" id={id} ref={panel}>
      {user ? <>
        <Button aria-expanded={expanded} aria-controls={`${id}-form`} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Hide offer form' : label}
        </Button>
        <div id={`${id}-form`} hidden={!expanded}>{expanded && <OfferForm project={project} type={type} user={user} />}</div>
      </> : <Button href={signInLink(`/projects/${project.slug}#${id}`)}>{label}</Button>}
    </div>
  );
}

export function ShiftResponse({ project, user, sessionReady }) {
  const account = useLoad(user ? '/mine/volunteer' : null);
  const [expanded, setExpanded] = useState(() => window.location.hash === '#shift-request');
  const [sent, setSent] = useState(null);
  const panel = useRef(null);
  const offer = sent ?? account.data?.offers.find(({ projectId, shift }) => projectId === project.id && shift);
  const type = project.needs.find(({ type }) => type === 'time' || type === 'skills')?.type;

  useEffect(() => {
    if (window.location.hash === '#shift-request') panel.current?.scrollIntoView();
  }, [sessionReady]);

  if (!sessionReady || (!project.open && (!user || (account.data && !offer)))) return null;
  return <div className="volunteer-response shift-response" id="shift-request" ref={panel}>
    {!user ? <Button href={signInLink(`/projects/${encodeURIComponent(project.slug)}#shift-request`)}>Request a place</Button>
      : !account.data ? <LoadState state={account} />
      : offer ? <div className="shift-response-state">
        <div role="status">
          <ShiftStatus status={offer.shift.status} />
          {offer.shift.status === 'pending' && <p>The organizer will review your request.</p>}
        </div>
        {offer.shift.status === 'attended' && <HoursReceipt offer={offer} />}
      </div> : project.open && type && <>
        <Button aria-expanded={expanded} aria-controls="shift-offer-form" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Hide request form' : 'Request a place'}
        </Button>
        <div id="shift-offer-form" hidden={!expanded}>
          {expanded && <OfferForm project={project} type={type} user={user} shiftAccount={account} onSent={setSent} />}
        </div>
      </>}
  </div>;
}

export function OrganizerOffers({ projectId }) {
  const load = useLoad(`/mine/projects/${encodeURIComponent(projectId)}/offers`);
  if (!load.data) return <LoadState state={load} />;
  return load.data.offers.length ? <ul className="volunteer-offer-list">
    {load.data.offers.map((offer) => <li key={offer.id}>
      <div>
        <strong>{offer.name}</strong>
        <p>{kindName(offer.type)} · {dateLabel(offer.createdAt.slice(0, 10))}</p>
        <p>{offer.availability}</p>
        {offer.note && <p>{offer.note}</p>}
      </div>
      <Button variant="outline" href={`mailto:${encodeURIComponent(offer.email).replace('%40', '@')}?subject=${encodeURIComponent(offer.projectTitle)}`}>
        Reply by email
      </Button>
    </li>)}
  </ul> : <p className="field-hint">There are no offers for this request.</p>;
}
