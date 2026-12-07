import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Copy, MapPin, Plus } from 'lucide-react';
import { fields } from '../shared/catalog.js';
import { parseQuickShift, quickShiftWindow, venueDate } from '../shared/quick-shift.js';
import { socialEnergyLabels } from '../shared/shifts.js';
import { Button, Checkbox, Field, Notice } from './components/controls.jsx';
import { GreetingCapture } from './greeting-capture.jsx';
import { useApi } from './http.js';
import { ShiftDictation } from './shift-dictation.jsx';
import { ErrorNotice, LoadState, useLoad } from './ui.jsx';
import { readMedia, VenueEditor } from './venue-editor.jsx';
import './quick-shift.css';

const blank = { title: '', summary: '', date: '', startTime: '', endTime: '', capacity: '', gear: '',
  field: '', beginner: true, socialEnergy: '', crew: '' };

function stopLabel(stamp) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' })
    .format(new Date(stamp + 'Z'));
}

function scheduleLabel(stamp) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
    .format(new Date(stamp + 'Z'));
}

export default function QuickShift({ profiles, projects, preferredProfile, onCancel, onPublished }) {
  const api = useApi();
  const load = useLoad('/mine/venues');
  const [selected, setSelected] = useState(null);
  const [venueEditor, setVenueEditor] = useState(null);
  const [savedVenue, setSavedVenue] = useState(null);
  const [form, setForm] = useState(blank);
  const [transcript, setTranscript] = useState('');
  const [captureNote, setCaptureNote] = useState('');
  const [greeting, setGreeting] = useState(null);
  const [host, setHost] = useState({ name: '', note: '' });
  const [keepGreeting, setKeepGreeting] = useState(true);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const heading = useRef(null);
  const publishing = useRef(false);
  const request = useRef(null);
  const venues = load.data?.venues ?? [];
  const choice = savedVenue?.id === selected ? savedVenue : venues.find(({ id }) => id === selected);
  const scopedVenues = preferredProfile ? venues.filter(({ profileId }) => profileId === preferredProfile) : venues;
  const last = projects.filter((project) => project.shift && ['published', 'closed'].includes(project.status)
    && (!preferredProfile || project.profile?.id === preferredProfile))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))[0];
  const schedule = quickShiftWindow(form);
  const showingGreeting = Boolean(greeting || choice?.greeting);

  useEffect(() => { heading.current?.focus(); }, []);

  function assign(name, value) {
    setForm((previous) => ({ ...previous, [name]: value }));
    if (captureNote) setCaptureNote('');
  }

  function choose(venue) {
    setSelected(venue.id);
    setForm((previous) => ({ ...previous, field: venue.field }));
    setHost({ name: venue.hostName, note: venue.hostNote });
    setGreeting(null);
    setKeepGreeting(true);
    setCameraBusy(false);
    setError(null);
    setCaptureNote('');
  }

  function duplicate() {
    const venue = venues.find(({ id }) => id === last.venue?.id);
    if (venue) choose(venue);
    setForm({
      ...blank, title: last.title, summary: last.summary === last.title ? '' : last.summary,
      startTime: last.shift.startLocal.slice(11), endTime: last.shift.endLocal.slice(11),
      capacity: last.shift.welcome?.capacity?.toString() ?? '', gear: last.shift.bring, field: last.field,
      beginner: last.shift.welcome?.experience !== 'experience', socialEnergy: last.socialEnergy,
      crew: last.shift.crew,
    });
    setCaptureNote('Choose a new date for the copy.');
    setTranscript('');
  }

  function useDescription(value) {
    const parsed = parseQuickShift(value, { timeZone: choice.timeZone });
    setForm((previous) => ({ ...previous, ...parsed }));
    if (!Object.keys(parsed).length) setCaptureNote('Enter the shift details below.');
    else if (!parsed.startTime || !parsed.endTime) setCaptureNote('Check the start and end times. Include AM or PM.');
    else setCaptureNote('Card filled in. Check the date and times.');
  }

  async function publish(event) {
    event.preventDefault();
    if (publishing.current || cameraBusy) return;
    if (!schedule || form.startTime === form.endTime) return setError('Choose a date and an end time after the start.');
    if (!form.socialEnergy) return setError('Choose a social setting.');
    if (!showingGreeting) return setError('Record a greeting or add a greeter photo.');
    publishing.current = true;
    setPending(true);
    setError(null);
    try {
      let uploaded;
      if (greeting) {
        const data = await readMedia(greeting.blob);
        uploaded = greeting.kind === 'photo' ? { kind: 'photo', image: { data, alt: `Photo of ${host.name}` } }
          : { kind: 'video', contentType: greeting.blob.type, data };
      }
      const payload = {
        venueId: choice.id, venueVersion: choice.version, profileId: choice.profileId,
        title: form.title, summary: form.summary, capacity: Number(form.capacity), field: form.field,
        gear: form.gear, beginner: form.beginner, socialEnergy: form.socialEnergy, crew: form.crew, ...schedule,
        saveGreeting: Boolean(uploaded && keepGreeting),
        ...(uploaded && { greeting: uploaded, hostName: host.name, hostNote: host.note }),
      };
      const fingerprint = JSON.stringify(payload);
      if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
      const { project } = await api('/mine/shifts/quick', {
        method: 'POST', body: { ...payload, requestId: request.current.key },
      });
      onPublished(project);
    } catch (failure) {
      setError(failure);
      if (failure.status === 409) {
        setSavedVenue(null);
        load.refresh();
      }
    } finally {
      publishing.current = false;
      setPending(false);
    }
  }

  if (venueEditor) return <VenueEditor key={venueEditor.id ?? 'new'} venue={venueEditor.id ? venueEditor : null}
    profiles={profiles} preferredProfile={preferredProfile}
    onCancel={() => setVenueEditor(null)}
    onSaved={(venue) => {
      setSavedVenue(venue);
      choose(venue);
      setVenueEditor(null);
      load.refresh();
    }} />;

  return <section className="workspace-panel quick-shift" aria-labelledby="quick-title">
    <div className="quick-heading">
      <h2 id="quick-title" ref={heading} tabIndex={-1}>Quick shift</h2>
      <Button variant="plain" onClick={onCancel} disabled={pending}>Back to opportunities</Button>
    </div>
    {!load.data ? <LoadState state={load} /> : <>
      <section className="quick-venues" aria-labelledby="quick-venue-heading">
        <div className="quick-heading">
          <h3 id="quick-venue-heading">Venue</h3>
          <Button variant="outline" onClick={() => { setCameraBusy(false); setVenueEditor({}); }} disabled={pending}>
            <Plus size={17} aria-hidden="true" /> Add venue
          </Button>
        </div>
        {scopedVenues.length > 0 ? <div className="venue-cards" role="group" aria-label="Saved venues">
          {scopedVenues.map((venue) => <button type="button" key={venue.id} className="venue-card"
            aria-pressed={choice?.id === venue.id} onClick={() => { if (choice?.id !== venue.id) choose(venue); }} disabled={pending}>
            <img src={venue.doorway.url} alt="" />
            <span><strong>{venue.name}</strong><small>{venue.location}</small>
              {profiles.length > 1 && !preferredProfile && <small>{profiles.find(({ id }) => id === venue.profileId)?.name}</small>}
            </span>
          </button>)}
        </div> : <p className="field-hint">Save an arrival pin, door photo, and clothing once for this venue.</p>}
        <div className="form-actions">
          {last && <Button variant="outline" onClick={duplicate} disabled={pending}>
            <Copy size={16} aria-hidden="true" /> Duplicate last shift
          </Button>}
          {choice && <Button variant="plain" onClick={() => { setCameraBusy(false); setVenueEditor(choice); }} disabled={pending}>Edit venue</Button>}
        </div>
        {captureNote && !choice && <Notice>{captureNote} Pick a saved venue first.</Notice>}
      </section>
      {choice && <form className="quick-form stack-form" onSubmit={publish}>
        <section>
          <h3>Shift details</h3>
          <ShiftDictation key={choice.id} text={transcript} onText={setTranscript} onApply={useDescription} />
          {captureNote && <Notice>{captureNote}</Notice>}
          <div className="quick-fields">
            <Field label="Shift task" required name="title" maxLength={96} value={form.title}
              onChange={(event) => assign('title', event.target.value)} />
            <div className="quick-schedule">
              <Field label="Local date" type="date" required value={form.date}
                min={venueDate(new Date(), choice.timeZone)} onChange={(event) => assign('date', event.target.value)} />
              <Field label="Starts" type="time" required value={form.startTime} onChange={(event) => assign('startTime', event.target.value)} />
              <Field label="Hard stop" type="time" required value={form.endTime} onChange={(event) => assign('endTime', event.target.value)} />
            </div>
            <div className="form-columns">
              <Field label="Volunteer places" type="number" min={1} max={500} required value={form.capacity}
                onChange={(event) => assign('capacity', event.target.value)} />
              <Field label="Gear to bring" maxLength={160} optional value={form.gear}
                onChange={(event) => assign('gear', event.target.value)} />
            </div>
            <details className="quick-extra">
              <summary>Summary, crew, and seed</summary>
              <Field label="Shift summary" optional maxLength={200} value={form.summary}
                onChange={(event) => assign('summary', event.target.value)} />
              <div className="form-columns">
                <Field label="Crew name" optional maxLength={72} value={form.crew}
                  onChange={(event) => assign('crew', event.target.value)} />
                <Field label="Seed to plant" as="select" required value={form.field} onChange={(event) => assign('field', event.target.value)}>
                  {fields.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                </Field>
              </div>
            </details>
          </div>
        </section>
        <fieldset className="quick-options">
          <legend>Social setting</legend>
          <div className="form-actions">
            {Object.entries(socialEnergyLabels).map(([id, label]) => <Button key={id} variant="outline"
              aria-pressed={form.socialEnergy === id} onClick={() => assign('socialEnergy', id)}>{label}</Button>)}
          </div>
          <Checkbox label="No experience needed" checked={form.beginner}
            onChange={(event) => assign('beginner', event.target.checked)} />
        </fieldset>
        <section className="quick-preview" aria-labelledby="quick-preview-heading">
          <h3 id="quick-preview-heading">Volunteer preview</h3>
          <p className="field-hint">The arrival pin, doorway photo, and greeter will be public.</p>
          <div className="quick-preview-content">
            <div>
              <h4>{form.title || 'Shift task'}</h4>
              <p>{form.summary}</p>
              {schedule && <p><strong>{scheduleLabel(schedule.startLocal)}</strong> · {stopLabel(schedule.startLocal)} to {stopLabel(schedule.endLocal)}
                {schedule.startLocal.slice(0, 10) !== schedule.endLocal.slice(0, 10) && ' next day'} · {choice.timeZone}</p>}
              {schedule && <p className="quick-stop">Okay to leave right at {stopLabel(schedule.endLocal)}.</p>}
              {form.capacity && <p>{form.capacity} {Number(form.capacity) === 1 ? 'place' : 'places'}</p>}
              <p><MapPin size={16} aria-hidden="true" /> <strong>{choice.name}</strong></p>
              <p>{choice.entrance}</p>
              <p><strong>Wear</strong> {choice.wear}</p>
              {form.gear && <p><strong>Bring</strong> {form.gear}</p>}
              {form.socialEnergy && <p>{socialEnergyLabels[form.socialEnergy]} · {form.beginner ? 'No experience needed' : 'Experience needed'}</p>}
            </div>
            <img src={choice.doorway.url} alt={choice.doorway.alt} />
          </div>
          <div className="quick-greeting">
            <h4>{greeting ? host.name || 'Greeter' : choice.greeting?.hostName ?? choice.hostName} will meet you</h4>
            {!greeting && choice.hostNote && <p>{choice.hostNote}</p>}
            <GreetingCapture key={choice.id} saved={choice.greeting} greeting={greeting}
              hostName={host.name} onChange={setGreeting} onBusy={setCameraBusy} />
            {greeting && <>
              <Field label="Greeter name" required maxLength={80} value={host.name}
                onChange={(event) => setHost((previous) => ({ ...previous, name: event.target.value }))} />
              <Field label="Greeter note" optional maxLength={180} value={host.note}
                onChange={(event) => setHost((previous) => ({ ...previous, note: event.target.value }))} />
              <Checkbox label="Save this greeting for the venue" checked={keepGreeting}
                onChange={(event) => setKeepGreeting(event.target.checked)} />
            </>}
          </div>
          <ErrorNotice error={error} />
          <Button type="submit" disabled={pending || cameraBusy}>
            {pending ? 'Publishing…' : 'Publish shift'} <ArrowUpRight size={18} aria-hidden="true" />
          </Button>
        </section>
      </form>}
    </>}
  </section>;
}
