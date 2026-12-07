import { useState } from 'react';
import { ArrowRight, ArrowUpRight, Sprout } from 'lucide-react';
import { invitationKinds } from '../shared/practice.js';
import { Button, Field, Notice } from './components/controls.jsx';
import { useApi } from './http.js';
import { dateLabel, ErrorNotice, LoadState, useLoad } from './ui.jsx';
import './practice-community.css';

const gardenLink = (slug) => `/profiles/${encodeURIComponent(slug)}#organization-garden`;

function PracticeInvitations({ invitations, open, onToggle }) {
  const [place, setPlace] = useState('');
  const matches = invitations.filter(({ location }) => location.toLowerCase().includes(place.trim().toLowerCase()));
  return <details id="practice-invitations" className="community-invitations" open={open}
    onToggle={(event) => onToggle(event.currentTarget.open)}>
    <summary>Practice circles and cohorts</summary>
    <p>Meet in person and learn with a teacher or local group.</p>
    {invitations.length > 1 && <Field label="Find by place" type="search" value={place}
      onChange={(event) => setPlace(event.target.value)} />}
    {matches.length ? <ul className="community-list">
      {matches.map(({ kind, title, date, location, note, url, organization }) => <li key={organization.slug}>
        <h3>{title}</h3>
        <p>{invitationKinds[kind]} · <time dateTime={date}>{dateLabel(date)}</time> · {location}</p>
        <p>{organization.name}</p>
        {note && <p>{note}</p>}
        <Button href={url} variant="outline" target="_blank" rel="noopener noreferrer">
          Open event page <ArrowUpRight size={16} aria-hidden="true" />
        </Button>
      </li>)}
    </ul> : <p className="field-hint">{place ? 'No current invitations match this place.' : 'Check back for local invitations.'}</p>}
  </details>;
}

export function CommunityPage({ attendee }) {
  const load = useLoad('/community');
  const progress = useLoad(attendee ? '/community/practice-invitation' : null);
  const [open, setOpen] = useState(false);
  return <div className="community-page page-panel container">
    <header><h1>Community</h1></header>
    {!load.data ? <LoadState state={load} /> : <>
      {progress.data?.eligible && load.data.invitations.length > 0 && <aside className="community-invitation-note" aria-label="Your practice invitation">
        <p>Take your practice into a room with others, when you’re ready.</p>
        <Button variant="plain" href="#practice-invitations" onClick={() => setOpen(true)}>
          See local practice invitations <ArrowRight size={16} aria-hidden="true" />
        </Button>
      </aside>}
      <section className="community-gardens" aria-labelledby="community-garden-title">
        <h2 id="community-garden-title">Organization gardens</h2>
        {load.data.gardens.length ? <ul className="community-list">
          {load.data.gardens.map(({ slug, name, location, plotCount }) => <li key={slug}>
            <Sprout size={21} aria-hidden="true" />
            <h3><a href={gardenLink(slug)}>{name}</a></h3>
            <p>{location && `${location} · `}{plotCount} {plotCount === 1 ? 'public plot' : 'public plots'}</p>
          </li>)}
        </ul> : <p className="field-hint">Gardens appear here when organizers share their first public plot.</p>}
      </section>
      <PracticeInvitations invitations={load.data.invitations} open={open} onToggle={setOpen} />
    </>}
  </div>;
}

function InvitationForm({ profile }) {
  const api = useApi();
  const path = `/mine/profiles/${encodeURIComponent(profile.id)}/practice-invitation`;
  const load = useLoad(path);
  const [saved, setSaved] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState('');
  const invitation = saved === undefined ? load.data?.invitation : saved;

  async function change(method, values) {
    if (busy) return;
    setBusy(true);
    setFeedback('');
    setError(null);
    try {
      const result = await api(path, { method, body: { ...values, version: invitation?.version ?? 0 } });
      setSaved(result.invitation);
      setFeedback(method === 'PUT' ? 'Invitation published in Community.' : 'Invitation withdrawn.');
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  if (!load.data) return <LoadState state={load} />;
  if (!load.data.canPublish) return <p className="field-hint">Publish a service opportunity for this organization first.</p>;
  return <form className="stack-form" onSubmit={(event) => {
    event.preventDefault();
    change('PUT', Object.fromEntries(new FormData(event.currentTarget)));
  }}>
    <Field label="Invitation title" name="title" required maxLength={96} defaultValue={invitation?.title} />
    <div className="form-columns">
      <Field label="Kind of invitation" as="select" name="kind" defaultValue={invitation?.kind ?? 'circle'}>
        {Object.entries(invitationKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </Field>
      <Field label="In-person location" name="location" required maxLength={120} defaultValue={invitation?.location ?? profile.location} />
    </div>
    <div className="form-columns">
      <Field label="Event date" type="date" name="date" required defaultValue={invitation?.date} />
      <Field label="Event time zone" name="timeZone" required maxLength={80}
        defaultValue={invitation?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone} />
    </div>
    <Field label="Official event link" name="url" type="url" required maxLength={1000} defaultValue={invitation?.url} />
    <Field label="What to expect" as="textarea" rows={2} name="note" optional maxLength={240} defaultValue={invitation?.note} />
    <ErrorNotice error={error} />
    {error?.status === 409 && <Button variant="plain" disabled={busy} onClick={() => {
      setError(null);
      setSaved(undefined);
      load.reload();
    }}>Reload invitation</Button>}
    {feedback && <Notice>{feedback}</Notice>}
    <div className="form-actions">
      <Button type="submit" disabled={busy}>Publish invitation</Button>
      {invitation?.visible && <Button variant="outline" disabled={busy} onClick={() => change('DELETE')}>Withdraw invitation</Button>}
    </div>
  </form>;
}

export function ManagePracticeInvitations({ profiles }) {
  const [open, setOpen] = useState(false);
  const [profileId, setProfileId] = useState('');
  const organizations = profiles.filter(({ kind }) => kind === 'organization');
  const profile = organizations.find(({ id }) => id === profileId) ?? organizations[0];
  if (!profile) return null;
  return <details className="community-invitations community-invitations-editor" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Community invitation</summary>
    {open && <>
      {organizations.length > 1 && <Field label="Organization for this invitation" as="select" value={profile.id}
        onChange={(event) => setProfileId(event.target.value)}>
        {organizations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </Field>}
      <InvitationForm key={profile.id} profile={profile} />
    </>}
  </details>;
}
