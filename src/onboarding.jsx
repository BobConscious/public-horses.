import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, ClipboardList, Compass, Sprout } from 'lucide-react';
import { fields, supportKinds } from '../shared/catalog.js';
import { serviceModes } from '../shared/volunteer-preferences.js';
import { signInLink, signUpLink } from './auth-paths.js';
import { Button, Checkbox, Field } from './components/controls.jsx';
import { PlacePicker } from './components/place-picker.jsx';
import { useApi } from './http.js';
import { ProfileEditor } from './profile-editor.jsx';
import { ErrorNotice, LoadState, useLoad } from './ui.jsx';
import './onboarding.css';

const helpPath = '/onboarding?path=help';
const organizePath = '/onboarding?path=organize';
const boardPath = '/#projects';
const helpSteps = ['Your preferences', 'Find and record service'];
const organizerSteps = ['Your organizer profile', 'Your first listing'];

function Guide({ title, steps, current = 0, children }) {
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [title]);
  return (
    <section className="setup-guide container" aria-labelledby="setup-heading">
      {steps && <a className="back-link" href="/onboarding"><ArrowLeft size={16} aria-hidden="true" /> Setup choices</a>}
      {steps && (
        <ol className="setup-steps" aria-label="Setup steps">
          {steps.map((step, index) => (
            <li key={step} aria-current={index === current ? 'step' : undefined}>
              <span aria-hidden="true">{index + 1}</span>{step}
            </li>
          ))}
        </ol>
      )}
      <h1 ref={heading} tabIndex={-1} id="setup-heading">{title}</h1>
      {children}
    </section>
  );
}

function SetupChoices() {
  return (
    <Guide title="Get started">
      <p className="setup-intro">Choose what you want to do first. You can help and organize with the same account.</p>
      <div className="setup-choices">
        <a href={helpPath} className="setup-choice">
          <Compass size={25} aria-hidden="true" />
          <span><strong>Find ways to help</strong><span>Explore service opportunities and set up your private profile.</span></span>
          <ArrowRight size={20} aria-hidden="true" />
        </a>
        <a href={organizePath} className="setup-choice">
          <Building2 size={25} aria-hidden="true" />
          <span><strong>Organize an opportunity</strong><span>Set up a profile for your organization or post as an individual.</span></span>
          <ArrowRight size={20} aria-hidden="true" />
        </a>
      </div>
      <Button variant="plain" href={boardPath}>Browse as a guest</Button>
    </Guide>
  );
}

function GuestSetup({ organize }) {
  const path = organize ? organizePath : helpPath;
  return (
    <Guide title={organize ? 'Set up as an organizer' : 'Find ways to help'} steps={organize ? organizerSteps : helpSteps}>
      <p className="setup-intro">{organize ? 'Create an account to set up your organizer profile and draft an opportunity.'
        : 'Browse and respond directly to an organizer. With an account, you can save preferences and record your service.'}</p>
      <div className="form-actions">
        {organize ? <Button href={signUpLink(path)}>Create an account</Button> : <Button href={boardPath}>Browse as a guest</Button>}
        {!organize && <Button href={signUpLink(path)} variant="outline">Create an account</Button>}
        <Button href={signInLink(path)} variant="plain">Sign in</Button>
      </div>
    </Guide>
  );
}

function PreferencesForm({ profile }) {
  const api = useApi();
  const saving = useRef(false);
  const [mode, setMode] = useState(profile?.mode ?? '');
  const [place, setPlace] = useState(profile?.place ?? null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  async function save(event) {
    event.preventDefault();
    if (saving.current) return;
    if (mode === 'local' && !place) {
      setError('Choose a city for in-person service.');
      return;
    }
    const form = new FormData(event.currentTarget);
    saving.current = true;
    setPending(true);
    setError(null);
    try {
      await api('/mine/volunteer', {
        method: 'PUT', body: { mode, placeId: place?.id ?? null, types: form.getAll('types'), fields: form.getAll('fields') },
      });
      window.location.assign(helpPath + '&step=next');
    } catch (failure) {
      setError(failure);
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return (
    <form className="stack-form setup-form" onSubmit={save}>
      <fieldset disabled={pending}>
        <legend>How would you like to help? <span className="optional">Optional</span></legend>
        <div className="setup-checks">
          {supportKinds.map(({ id, label }) => <Checkbox key={id} label={label} name="types" value={id}
            defaultChecked={profile?.types.includes(id)} />)}
        </div>
      </fieldset>
      <Field label="Where can you help?" as="select" value={mode} onChange={(event) => setMode(event.target.value)} disabled={pending}>
        <option value="">Any location</option>
        {serviceModes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </Field>
      {mode === 'local' && <PlacePicker value={place} onChange={setPlace} disabled={pending} optional={false}
        label="City for in-person service" hint="The board uses the city selected on each listing." />}
      <fieldset disabled={pending}>
        <legend>What interests you? <span className="optional">Optional</span></legend>
        <div className="setup-checks">
          {fields.map(({ id, label }) => <Checkbox key={id} label={label} name="fields" value={id}
            defaultChecked={profile?.fields.includes(id)} />)}
        </div>
      </fieldset>
      <ErrorNotice error={error} />
      <div className="form-actions">
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save preferences'}</Button>
        <Button href={helpPath + '&step=next'} variant="plain">{profile ? 'Back to my profile' : 'Skip setup'}</Button>
        {!profile && <Button href={boardPath} variant="plain">Browse without setting up</Button>}
      </div>
    </form>
  );
}

function labels(entries, selected, fallback) {
  return entries.filter(({ id }) => selected.includes(id)).map(({ label }) => label).join(', ') || fallback;
}

function SavedPreferences({ profile }) {
  return (
    <section className="setup-summary" aria-label="Saved preferences">
      <div className="setup-summary-heading">
        <h2>Your preferences</h2>
        <Button href={helpPath + '&step=preferences'} variant="plain">Edit preferences</Button>
      </div>
      <dl>
        <div><dt>Ways to help</dt><dd>{labels(supportKinds, profile.types, 'Any way to help')}</dd></div>
        <div><dt>Where</dt><dd>{profile.place?.label ?? labels(serviceModes, [profile.mode], 'Any location')}</dd></div>
        <div><dt>Interests</dt><dd>{labels(fields, profile.fields, 'Any interest')}</dd></div>
      </dl>
    </section>
  );
}

function VolunteerGuide({ user, step }) {
  const load = useLoad('/mine/volunteer');
  if (!load.data) return <Guide title="My profile" steps={helpSteps}><LoadState state={load} /></Guide>;
  const { profile } = load.data;
  const edit = step === 'preferences' || (!profile && step !== 'next');

  if (edit) {
    return (
      <Guide title={profile ? 'Edit your preferences' : 'Set up your volunteer profile'} steps={helpSteps}>
        <p className="setup-intro">Only you can see these preferences. Your choices narrow the board and put related interests first.</p>
        <PreferencesForm profile={profile} />
      </Guide>
    );
  }

  return (
    <Guide title={profile ? 'My volunteer profile' : 'Find and record service'} steps={helpSteps} current={1}>
      {profile && <><p className="setup-intro">{user.name} · Private profile</p><SavedPreferences profile={profile} /></>}
      <div className="setup-destinations">
        <section>
          <Compass size={22} aria-hidden="true" />
          <h2>Projects</h2>
          <p>Explore by list, swipe, or map. Save a listing to your shortlist or use the organizer’s response link.</p>
          <div className="form-actions">
            {profile && <Button href="/?for=me#projects">Browse with my preferences</Button>}
            <Button href={boardPath} variant={profile ? 'plain' : 'primary'}>Browse all projects</Button>
          </div>
        </section>
        <section>
          <Sprout size={22} aria-hidden="true" />
          <h2>My garden</h2>
          <p>Record your service on the listing. Then plant its seed in My garden. Your garden and journal are private.</p>
          <Button variant="outline" href="/garden">Open My garden</Button>
        </section>
      </div>
      {!profile && <Button variant="plain" href={helpPath + '&step=preferences'}>Set preferences later</Button>}
    </Guide>
  );
}

function organizerProfilePath(profileId) {
  return organizePath + '&profile=' + encodeURIComponent(profileId);
}

function PrepareListing({ profile }) {
  return (
    <Guide title="Prepare your first listing" steps={organizerSteps} current={1}>
      <div className="setup-summary">
        <h2>{profile.name}</h2>
        <p>{profile.kind === 'organization' ? 'Organization profile' : 'Individual organizer profile'} selected</p>
        {profile.location && <p>{profile.location}</p>}
        <p>A separate reviewer checks your opportunity and its profile. Approval makes the reviewed versions public.</p>
      </div>
      <div className="setup-destinations">
        <section>
          <ClipboardList size={22} aria-hidden="true" />
          <h2>What to have ready</h2>
          <ul className="setup-list">
            <li>The task, where and when to help, and what counts as done.</li>
            <li>A map city for local matches. Use Online as the location for remote work.</li>
            <li>A public response link. You can use your usual signup page.</li>
            <li>A source link the reviewer can use to check the request. This stays private.</li>
          </ul>
          <Button href={'/workspace?new=' + encodeURIComponent(profile.id)}>Start a listing draft</Button>
        </section>
        <section>
          <Building2 size={22} aria-hidden="true" />
          <h2>My projects</h2>
          <p>Save a draft here and return when you are ready. Submit it for review when it is complete.</p>
          <p>Find reviewer notes here. Keep your signup page current as places fill.</p>
          <p>Use <strong>Mark fulfilled</strong> after the work is done.</p>
          {profile.kind === 'organization' && <p>Add completed events to your public garden from a published listing.</p>}
          <Button variant="outline" href="/workspace">Open My projects</Button>
        </section>
      </div>
      <Button variant="plain" href={organizePath}>Choose a different profile</Button>
    </Guide>
  );
}

function OrganizerGuide({ query }) {
  const load = useLoad('/mine/profiles');
  if (!load.data) return <Guide title="Your organizer profile" steps={organizerSteps}><LoadState state={load} /></Guide>;
  const profiles = load.data.profiles;
  const selected = profiles.find(({ id }) => id === query.get('profile'));
  const hasPerson = profiles.some(({ kind }) => kind === 'person');
  const kind = query.get('kind');
  if (selected) return <PrepareListing profile={selected} />;
  if (kind === 'organization' || (kind === 'person' && !hasPerson)) {
    return (
      <Guide title={kind === 'organization' ? 'Set up an organization profile' : 'Set up an individual profile'} steps={organizerSteps}>
        <ProfileEditor kind={kind} startProject onSaved={(saved) => window.location.assign(organizerProfilePath(saved.id))}
          onCancel={() => window.location.assign(organizePath)}
          onReload={() => window.location.assign(organizePath)} />
      </Guide>
    );
  }

  return (
    <Guide title="Who will post the opportunity?" steps={organizerSteps}>
      <p className="setup-intro">{profiles.length ? 'Use one of your profiles or create another. Your account can help and organize.'
        : 'Choose an organization or post as an individual. Both use the same account.'}</p>
      {profiles.length > 0 && (
        <ul className="setup-profiles">
          {profiles.map((profile) => (
            <li key={profile.id}>
              <div><strong>{profile.name}</strong><span>{profile.kind === 'organization' ? 'Organization' : 'Individual'}</span></div>
              <Button href={organizerProfilePath(profile.id)} variant="outline" aria-label={`Use ${profile.name}`}>Use profile</Button>
            </li>
          ))}
        </ul>
      )}
      <div className="form-actions">
        <Button href={organizePath + '&kind=organization'}>Create an organization profile</Button>
        {!hasPerson && <Button href={organizePath + '&kind=person'} variant="outline">Organize as an individual</Button>}
      </div>
    </Guide>
  );
}

export function Onboarding({ user, sessionReady }) {
  const query = new URLSearchParams(window.location.search);
  const path = query.get('path');
  if (path !== 'help' && path !== 'organize') return <SetupChoices />;
  if (!sessionReady) return <Guide title="Get started"><p role="status">Checking your session…</p></Guide>;
  if (!user) return <GuestSetup organize={path === 'organize'} />;
  return path === 'help' ? <VolunteerGuide key={user.id} user={user} step={query.get('step')} />
    : <OrganizerGuide key={user.id} query={query} />;
}
