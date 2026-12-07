import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, CalendarPlus, FilePenLine, Plus, ShieldCheck } from 'lucide-react';
import { fields, listingTypes, profileKinds, supportKinds } from '../shared/catalog.js';
import { serviceModes, volunteerKinds } from '../shared/volunteering.js';
import { socialEnergyLabels } from '../shared/shifts.js';
import { useApi } from './http.js';
import { signInLink } from './auth.jsx';
import { Deadline, ErrorNotice, LoadState, dateLabel, fieldName, kindName, officialUrl, useLoad } from './ui.jsx';
import { Button, Checkbox, Field, Notice, StatusChip } from './components/controls.jsx';
import { PlacePicker } from './components/place-picker.jsx';
import { ProfileEditor, ProfileList } from './profile-editor.jsx';
import { ListingImageEditor, ReviewListingImage, useListingImage, usePrivateListingImage } from './listing-image-editor.jsx';
import { ShiftFacts } from './components/shift-details.jsx';
import { OrganizerConfirmations } from './service-confirmation.jsx';
import { OrganizerFeedback } from './service-feedback.jsx';
import { ManageGardenPlots } from './organization-garden.jsx';
import { ManagePracticeInvitations } from './practice-community.jsx';
import { OrganizerOffers } from './volunteering.jsx';
import { ManageShift } from './shift-management.jsx';
import './workspace-queue.css';

const QuickShift = lazy(() => import('./quick-shift.jsx'));

const editable = new Set(['draft', 'changes_requested']);
const listingLabel = (type) => listingTypes.find(({ id }) => id === type)?.label ?? 'Project';
const workspaceViews = {
  all: 'All',
  attention: 'Needs attention',
  published: 'Published',
  offers: 'With offers',
  review: 'Under review',
  past: 'Past',
};
const workspaceStatuses = {
  changes_requested: { view: 'attention', order: 0 },
  draft: { view: 'attention', order: 1 },
  published: { view: 'published', order: 2 },
  submitted: { view: 'review', order: 3 },
  expired: { view: 'past', order: 4 },
  fulfilled: { view: 'past', order: 4 },
  closed: { view: 'past', order: 4 },
};
const workspaceMessages = {
  submit: 'Opportunity sent for review.',
  close: 'Opportunity closed. Find it under Past.',
  fulfill: 'Opportunity marked fulfilled. Find it under Past.',
};
const timeZones = ['UTC', ...(Intl.supportedValuesOf?.('timeZone') ?? [])];

function clearSetupDraftLink() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('new')) return;
  url.searchParams.delete('new');
  window.history.replaceState(window.history.state, '', url);
}

function SignedOut({ path, title, setupPath, children }) {
  return (
    <section className="page-panel container">
      <h1>{title}</h1>
      <p>{children}</p>
      <div className="form-actions">
        {setupPath && <Button href={setupPath}>Set up as an organizer</Button>}
        <Button href={signInLink(path)} variant={setupPath ? 'outline' : 'primary'}>Sign in <ArrowRight size={17} aria-hidden="true" /></Button>
      </div>
    </section>
  );
}

function ProjectEditor({ project, copyFrom, profiles, preferredProfile, onSaved, onCancel }) {
  const api = useApi();
  const details = project ?? copyFrom;
  const image = useListingImage(project?.image);
  const [place, setPlace] = useState(details?.mapLocation ?? null);
  const [serviceMode, setServiceMode] = useState(details?.serviceMode ?? '');
  const [acceptsOffers, setAcceptsOffers] = useState(details?.acceptsOffers ?? false);
  const [scheduled, setScheduled] = useState(Boolean(details?.shift));
  const [needs, setNeeds] = useState(() => copyFrom
    ? copyFrom.needs.map(({ type, detail }) => ({ type, detail, url: '' }))
    : project?.needs ?? []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const submitting = useRef(false);
  const heading = useRef(null);
  const profileId = details?.profile?.id ?? preferredProfile ?? (profiles.length === 1 ? profiles[0].id : '');
  const title = project ? 'Edit draft' : copyFrom ? 'Reuse opportunity as a draft' : 'New service opportunity';
  const hasVolunteerNeed = needs.some((need) => volunteerKinds.some(({ id }) => id === need.type));

  useEffect(() => { heading.current?.focus(); }, []);

  function setNeed(type, input, value) {
    setNeeds((current) => current.map((need) => need.type === type ? { ...need, [input]: value } : need));
  }

  function toggleNeed(type, checked) {
    setNeeds((current) => checked ? [...current, { type, detail: '', url: '' }] : current.filter((need) => need.type !== type));
  }

  async function save(event) {
    event.preventDefault();
    if (submitting.current || image.reading) return;
    if (!needs.length) {
      setError('Choose at least one way someone can help.');
      return;
    }
    const form = new FormData(event.currentTarget);
    const { startLocal, endLocal, timeZone, bring, crew, entrance, wear, experience, hostName, hostNote,
      capacity, ...values } = Object.fromEntries(form);
    const body = { ...values, needs,
      shift: scheduled ? { startLocal, endLocal, timeZone, bring, crew,
        welcome: { entrance, wear, experience, hostName, hostNote, capacity: Number(capacity) } } : null,
      placeId: serviceMode === 'online' ? null : place?.id ?? null, acceptsOffers: form.has('acceptsOffers'),
      image: image.imagePayload(), ...(project && { version: project.version }) };
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await api(project ? `/mine/projects/${encodeURIComponent(project.id)}` : '/projects', { method: project ? 'PATCH' : 'POST', body });
      onSaved(result.project);
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
      submitting.current = false;
    }
  }

  return (
    <section className="workspace-panel" aria-labelledby="editor-heading">
      <h2 ref={heading} tabIndex={-1} id="editor-heading">{title}</h2>
      {project?.reviewNote && <p className="notice"><strong>Reviewer note</strong><br />{project.reviewNote}</p>}
      {copyFrom && <p className="notice">Check the task details and how many people you need. Add the new dates and links.</p>}
      <form className="stack-form" onSubmit={save}>
        <Field label="Opportunity title" required name="title" maxLength={96} defaultValue={details?.title} />
        <div className="form-columns">
          <Field label="Organizer profile" as="select" required name="profileId" defaultValue={profileId}>
            <option value="" disabled>Choose a profile</option>
            {profiles.map((profile) => <option key={profile.id} value={profile.id}>
              {profile.name} ({profileKinds.find(({ id }) => id === profile.kind)?.label})
            </option>)}
          </Field>
          <Field label="Listing type" as="select" required name="listingType" defaultValue={details?.listingType ?? 'project'}>
            {listingTypes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </Field>
        </div>
        <Checkbox label="Schedule a volunteer shift" checked={scheduled} onChange={(event) => setScheduled(event.target.checked)}
          hint="Set the hours for one shift. Volunteers can request a place on Public Horses." />
        <div className="form-columns">
          <Field label="Field" as="select" name="field" required defaultValue={details?.field ?? ''}>
            <option value="" disabled>Choose a field</option>
            {fields.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
          </Field>
          {!scheduled && <Field label="Last day to help" required type="date" name="endsAt" defaultValue={project?.endsAt} />}
        </div>
        {scheduled && <fieldset className="needs-editor">
          <legend>Shift details</legend>
          <div className="form-columns">
            <Field label="Shift starts" required type="datetime-local" name="startLocal" defaultValue={project?.shift?.startLocal} />
            <Field label="Hard stop time" required type="datetime-local" name="endLocal" defaultValue={project?.shift?.endLocal}
              hint="Volunteers can leave at this time." />
          </div>
          <Field label="Time zone" required name="timeZone" list="shift-time-zones" maxLength={80}
            defaultValue={details?.shift?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}
            hint="Use the shift location’s time zone, such as America/New_York." />
          <datalist id="shift-time-zones">{timeZones.map((zone) => <option value={zone} key={zone} />)}</datalist>
          <div className="form-columns">
            <Field label="What to bring" optional name="bring" maxLength={160} defaultValue={details?.shift?.bring}
              placeholder="Gloves and a water bottle" />
            <Field label="Crew name" optional name="crew" maxLength={72} defaultValue={details?.shift?.crew}
              hint="Use the same name on later shifts with this crew." />
          </div>
          <Field label="Exact meeting point" name="entrance" required maxLength={240}
            defaultValue={details?.shift?.welcome?.entrance} placeholder="Park on Oak Street and use the green side gate."
            hint="Give the entrance and parking details. For online shifts, explain how to join." />
          <div className="form-columns">
            <Field label="What to wear" name="wear" required maxLength={160} defaultValue={details?.shift?.welcome?.wear}
              placeholder="Closed shoes and clothes that can get dirty" />
            <Field label="Experience" name="experience" as="select" required defaultValue={details?.shift?.welcome?.experience ?? ''}>
              <option value="" disabled>Choose an option</option>
              <option value="beginner">No experience needed</option>
              <option value="experience">Experience needed</option>
            </Field>
          </div>
          <div className="form-columns">
            <Field label="Who will greet volunteers?" name="hostName" required maxLength={80}
              defaultValue={details?.shift?.welcome?.hostName} />
            <Field label="Number of volunteer places" name="capacity" type="number" min={1} max={500} required
              defaultValue={details?.shift?.welcome?.capacity} />
          </div>
          <Field label="A note from the greeter" name="hostNote" optional maxLength={180}
            defaultValue={details?.shift?.welcome?.hostNote} placeholder="I’ll be in a green vest by the side gate." />
        </fieldset>}
        <div className="form-columns">
          <Field label="Location" required name="location" maxLength={96} defaultValue={details?.location}
            hint="Enter the public location or write Online." />
          {!scheduled && <Field label="Schedule" optional name="schedule" maxLength={200} defaultValue={project?.schedule}
            hint="Give the date, start time, time zone, and time needed." />}
        </div>
        <Field label="Social setting" as="select" name="socialEnergy" required={scheduled} optional={!scheduled}
          defaultValue={details?.socialEnergy ?? ''} hint="Describe how much interaction the work involves.">
          <option value="">Choose a social setting</option>
          {Object.entries(socialEnergyLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </Field>
        <div className="form-columns">
          <Field label="Where people can help" optional as="select" name="serviceMode" value={serviceMode}
            onChange={(event) => setServiceMode(event.target.value)}>
            <option value="">Choose a setting</option>
            {serviceModes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </Field>
          {!scheduled && <Field label="Estimated time in minutes" optional type="number" name="effortMinutes" min={1}
            defaultValue={details?.effortMinutes ?? undefined} hint="An estimate helps volunteers find tasks they have time for." />}
        </div>
        {serviceMode !== 'online' && <PlacePicker value={place} onChange={setPlace} disabled={pending} />}
        <Field label="Short summary" as="textarea" required name="summary" rows={2} maxLength={200} defaultValue={details?.summary}
          hint={scheduled ? 'Describe the task volunteers will do.' : undefined} />
        <Field label="What counts as complete?" as="textarea" optional name="completion" rows={2} maxLength={280}
          defaultValue={details?.completion} hint="For example, set out 12 mats and greet people before class." />
        <Field label="Opportunity description" as="textarea" required name="story" rows={5} maxLength={4000} defaultValue={details?.story} />
        <Field label="Who might enjoy this?" as="textarea" optional name="volunteerFit" rows={3} maxLength={400}
          defaultValue={details?.volunteerFit} hint="Say what people might enjoy, what helps, and whether beginners are welcome." />
        <ListingImageEditor editor={image} pending={pending} greeter={scheduled} />
        <fieldset className="needs-editor">
          <legend>What do you need?</legend>
          {supportKinds.map(({ id, label }) => {
            const current = needs.find(({ type }) => type === id);
            const linkHint = id === 'funding' ? 'Use the HTTPS address where people can donate.'
              : (acceptsOffers || scheduled) && volunteerKinds.some((kind) => kind.id === id)
                ? 'Use a page you manage to show task details and current availability.'
                : 'People respond on this page. Use a page you manage and keep its details current.';
            return (
              <div key={id}>
                <Checkbox label={label} checked={Boolean(current)} onChange={(event) => toggleNeed(id, event.target.checked)} />
                {current && (
                  <div className="need-editor-fields">
                    <Field label={`${label} request`} as="textarea" required rows={2} maxLength={360} value={current.detail}
                      onChange={(event) => setNeed(id, 'detail', event.target.value)} />
                    <Field label={id === 'funding' ? 'Donation page link' : `Official link for ${label.toLowerCase()}`}
                      hint={linkHint} required type="url" placeholder="https://"
                      value={current.url} onChange={(event) => setNeed(id, 'url', event.target.value)} />
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
        {hasVolunteerNeed && !scheduled && <Checkbox label="Receive volunteer offers in your workspace" name="acceptsOffers" checked={acceptsOffers}
          onChange={(event) => setAcceptsOffers(event.target.checked)}
          hint="Use this for Time and Skills. Keep your official page current so volunteers can check availability." />}
        <Field label="Link that confirms the request" name="proofUrl" required type="url" placeholder="https://"
          defaultValue={project?.proofUrl} hint="This review field stays private. You can reuse the public response link if it confirms the request." />
        <ErrorNotice error={error} />
        <div className="form-actions">
          <Button type="submit" disabled={pending || image.reading}>{pending ? 'Saving…' : 'Save draft'}</Button>
          <Button variant="plain" disabled={pending} onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </section>
  );
}

function workspaceStatus(project) {
  if (project.fulfilledAt) return 'fulfilled';
  if (project.status === 'published' && !project.open) return 'expired';
  return project.status;
}

function WorkspaceCard({ project, projects, status, busy, profilesReady, onEdit, onCopy, onSubmit, onOutcome }) {
  const [offersOpen, setOffersOpen] = useState(false);
  const onBoard = project.status === 'published' || project.status === 'closed';
  const outcomeAt = project.fulfilledAt ?? project.closedAt;
  const links = project.open ? project.needs.map(({ type, url }) => ({ type, href: officialUrl(url) }))
    .filter(({ href }) => href) : [];
  const titleId = `workspace-opportunity-${project.id}`;
  return (
    <article className="record-card workspace-card" aria-labelledby={titleId}>
      <div className="workspace-card-status">
        <StatusChip status={status} />
        {outcomeAt ? <span className="detail-meta">{status === 'fulfilled' ? 'Fulfilled' : 'Closed'} on{' '}
          <time dateTime={outcomeAt}>{dateLabel(outcomeAt.slice(0, 10))}</time>
        </span> : project.shift ? (status === 'expired' && <span className="detail-meta">Shift signups closed</span>)
          : status === 'expired' ? <span className="detail-meta">Deadline passed on{' '}
          <time dateTime={project.endsAt}>{dateLabel(project.endsAt)}</time>
        </span> : <Deadline date={project.endsAt} />}
      </div>
      <h3 id={titleId}>{project.title}</h3>
      <p>{project.profile?.name ?? project.organization} · {listingLabel(project.listingType)} · {fieldName(project.field)}</p>
      {project.schedule && <p>{project.schedule}</p>}
      {project.shift && <dl className="project-facts"><ShiftFacts shift={project.shift} socialEnergy={project.socialEnergy} /></dl>}
      {status === 'changes_requested' && project.reviewNote && (
        <p className="record-note"><strong>Reviewer note</strong><br />{project.reviewNote}</p>
      )}
      {links.length > 0 && (
        <ul className="workspace-response-links" aria-label="Official response pages">
          {links.map(({ type, href }) => (
            <li key={type}><a href={href} target="_blank" rel="noopener noreferrer">
              Check {type === 'time' ? 'signup' : kindName(type).toLowerCase()} page <ArrowUpRight size={15} aria-hidden="true" />
            </a></li>
          ))}
        </ul>
      )}
      <div className="form-actions">
        {editable.has(status) && <>
          <Button variant="outline" disabled={busy || !profilesReady} onClick={onEdit}>
            {status === 'changes_requested' ? 'Make changes' : 'Edit draft'}
          </Button>
          <Button disabled={busy} onClick={onSubmit}>Submit for review</Button>
        </>}
        {onBoard && <>
          <Button variant="outline" href={`/projects/${project.slug}`}>
            View opportunity <ArrowUpRight size={16} aria-hidden="true" />
          </Button>
          <Button variant="outline" disabled={busy || !profilesReady} onClick={onCopy}>Reuse as draft</Button>
        </>}
        {project.status === 'published' && <>
          <Button variant="plain" disabled={busy} onClick={() => onOutcome('fulfill')}>Mark fulfilled</Button>
          <Button variant="plain" disabled={busy} onClick={() => onOutcome('close')}>Close opportunity</Button>
        </>}
      </div>
      {!project.shift && project.offerCount > 0 && <details className="project-offers" onToggle={(event) => setOffersOpen(event.currentTarget.open)}>
        <summary>{project.offerCount} volunteer {project.offerCount === 1 ? 'offer' : 'offers'}</summary>
        {offersOpen && <OrganizerOffers projectId={project.id} />}
      </details>}
      {onBoard && project.shift && <ManageShift project={project} />}
      {onBoard && !project.shift && project.profile?.kind === 'organization' && <ManageGardenPlots project={project} projects={projects} />}
    </article>
  );
}

function OutcomeDialog({ project, action, onCancel, onConfirm }) {
  const dialog = useRef(null);
  const fulfill = action === 'fulfill';

  useEffect(() => {
    const panel = dialog.current;
    panel.showModal();
    return () => panel.close();
  }, []);

  function cancel(event) {
    event.preventDefault();
    dialog.current.close();
    onCancel();
  }

  return (
    <dialog ref={dialog} className="workspace-outcome" aria-labelledby="outcome-title" aria-describedby="outcome-description"
      onCancel={cancel}>
      <h2 id="outcome-title">{fulfill ? 'Mark fulfilled' : 'Close opportunity'}</h2>
      <p><strong>{project.title}</strong></p>
      <p id="outcome-description">{fulfill
        ? 'Confirm after someone who saw the work verifies that it is complete.'
        : 'This ends the request on the service board. You can reuse it as a draft with updated details.'}</p>
      {fulfill && project.completion && <p className="record-note"><strong>What counts as complete?</strong><br />{project.completion}</p>}
      <div className="form-actions">
        <Button variant="outline" onClick={cancel}>Cancel</Button>
        <Button onClick={() => { dialog.current.close(); onConfirm(); }}>{fulfill ? 'Confirm fulfillment' : 'Confirm closure'}</Button>
      </div>
    </dialog>
  );
}

function WorkspaceProjects({ canReviewConcerns }) {
  const api = useApi();
  const list = useLoad('/mine/projects');
  const profileList = useLoad('/mine/profiles');
  const [editor, setEditor] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);
  const [manageProfiles, setManageProfiles] = useState(false);
  const [profileFilter, setProfileFilter] = useState('');
  const [view, setView] = useState('all');
  const changing = useRef(false);
  const queueHeading = useRef(null);
  const returnToQueue = useRef(false);
  const profiles = profileList.data?.profiles ?? [];
  const setupProfile = useRef(new URLSearchParams(window.location.search).get('new'));
  const showProfiles = editor?.type === 'profile' || (!editor && (manageProfiles || profiles.length === 0));
  const projects = list.data?.projects ?? [];
  const scoped = projects.filter((project) => !profileFilter || project.profile?.id === profileFilter)
    .map((project) => ({ project, status: workspaceStatus(project) }));
  const totals = { all: scoped.length, attention: 0, published: 0, review: 0, past: 0, offers: 0 };
  for (const { project, status } of scoped) {
    totals[workspaceStatuses[status].view] += 1;
    if (project.offerCount) totals.offers += 1;
  }
  const visible = scoped.filter(({ project, status }) => view === 'all' || workspaceStatuses[status].view === view
    || (view === 'offers' && project.offerCount))
    .sort((a, b) => workspaceStatuses[a.status].order - workspaceStatuses[b.status].order);

  useEffect(() => {
    if (!setupProfile.current || !profileList.data) return;
    const profile = profileList.data.profiles.find(({ id }) => id === setupProfile.current);
    setupProfile.current = null;
    if (profile) setEditor({ type: 'project', preferredProfile: profile.id });
    else clearSetupDraftLink();
  }, [profileList.data]);

  useEffect(() => {
    if (editor || !returnToQueue.current) return;
    returnToQueue.current = false;
    queueHeading.current?.focus();
  }, [editor]);

  function openEditor(next) {
    setMessage('');
    setError(null);
    setEditor(next);
  }

  function startProject() {
    openEditor(profiles.length
      ? { type: 'project', preferredProfile: profileFilter || undefined }
      : { type: 'profile', startProject: true });
  }

  function startQuickShift() {
    openEditor(profiles.length
      ? { type: 'quick', preferredProfile: profileFilter || undefined }
      : { type: 'profile', startQuick: true });
  }

  function closeEditor() {
    returnToQueue.current = true;
    setEditor(null);
    clearSetupDraftLink();
  }

  function profileSaved(profile) {
    if (editor.record) list.reload();
    if (editor.startProject) setEditor({ type: 'project', preferredProfile: profile.id });
    else if (editor.startQuick) setEditor({ type: 'quick', preferredProfile: profile.id });
    else closeEditor();
    setMessage('Profile saved.');
    profileList.reload();
  }

  function quickPublished(project) {
    closeEditor();
    setView('published');
    setMessage(<>Shift published. <a href={`/projects/${encodeURIComponent(project.slug)}`}>View published shift</a></>);
    list.reload();
  }

  function draftSaved(project) {
    closeEditor();
    if (profileFilter) setProfileFilter(project.profile.id);
    setView('attention');
    setMessage('Draft saved.');
    list.reload();
  }

  async function change(project, action) {
    if (changing.current) return;
    changing.current = true;
    const fulfilled = action === 'fulfill';
    const endpoint = fulfilled ? 'close' : action;
    setError(null);
    setMessage('');
    setBusy(true);
    try {
      await api(`/mine/projects/${encodeURIComponent(project.id)}/${endpoint}`, {
        method: 'POST', body: { version: project.version, ...(fulfilled && { fulfilled: true }) },
      });
      setMessage(workspaceMessages[action]);
      queueHeading.current?.focus();
      list.reload();
    } catch (failure) {
      setError(failure);
      if (failure.status === 409) {
        queueHeading.current?.focus();
        list.reload();
      }
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="workspace-page container">
      <div className="workspace-title">
        <div>
          <h1>Organizer workspace</h1>
          <p>Post from a saved venue or send a standard opportunity for review.</p>
        </div>
        {!editor && <div className="form-actions">
          {canReviewConcerns && <Button href="/concerns" variant="outline">Service concerns</Button>}
          <Button href="/onboarding?path=organize" variant="plain">Organizer setup</Button>
          <Button variant="outline" disabled={busy || !profileList.data} onClick={startProject}>
            <Plus size={19} aria-hidden="true" /> Post a service opportunity
          </Button>
          <Button disabled={busy || !profileList.data || !list.data} onClick={startQuickShift}>
            <CalendarPlus size={19} aria-hidden="true" /> Quick shift
          </Button>
        </div>}
      </div>
      {message && <Notice>{message}</Notice>}
      <ErrorNotice error={error} />
      {!editor && <div className="workspace-queue workspace-queue-heading">
        <h2 id="workspace-opportunities" ref={queueHeading} tabIndex={-1}>Opportunities</h2>
        {profiles.length > 0 && <Button variant="plain" aria-expanded={manageProfiles} aria-controls="workspace-profile-manager"
          onClick={() => setManageProfiles((shown) => !shown)}>{manageProfiles ? 'Hide profiles' : 'Manage profiles'}</Button>}
      </div>}
      <div id="workspace-profile-manager" hidden={!showProfiles}>
        {showProfiles && <ProfileList state={profileList} busy={Boolean(editor) || busy}
          onAdd={() => openEditor({ type: 'profile' })}
          onEdit={(profile) => openEditor({ type: 'profile', record: profile })}>
          {editor?.type === 'profile' && <ProfileEditor profile={editor.record} hasPerson={profiles.some(({ kind }) => kind === 'person')}
            startProject={editor.startProject || editor.startQuick} onSaved={profileSaved} onCancel={closeEditor}
            onReload={() => { closeEditor(); profileList.reload(); }} />}
        </ProfileList>}
      </div>
      {editor?.type === 'project' && (!profileList.data ? <LoadState state={profileList} /> : (
        <ProjectEditor key={editor.record?.id ?? editor.copyFrom?.id ?? 'new'} project={editor.record} copyFrom={editor.copyFrom}
          profiles={profiles} preferredProfile={editor.preferredProfile} onSaved={draftSaved} onCancel={closeEditor} />
      ))}
      {editor?.type === 'quick' && (!profileList.data ? <LoadState state={profileList} /> : (
        <Suspense fallback={<p className="loading" role="status">Opening the shift composer…</p>}>
          <QuickShift profiles={profiles} projects={projects} preferredProfile={editor.preferredProfile}
            onCancel={closeEditor} onPublished={quickPublished} />
        </Suspense>
      ))}
      {!editor && <section className="workspace-queue" aria-labelledby="workspace-opportunities">
        {!list.data ? <LoadState state={list} /> : (projects.length > 0 || profiles.length > 1) ? <>
          <div className="workspace-filters">
            <div className="workspace-status-filter" role="group" aria-label="Filter by status">
              {Object.entries(workspaceViews).filter(([id]) => id !== 'offers' || totals.offers || view === 'offers').map(([id, label]) => (
                <Button key={id} variant={id === view ? 'primary' : 'outline'} aria-pressed={id === view}
                  onClick={() => setView(id)}>{label} <span>{totals[id]}</span></Button>
              ))}
            </div>
            {profiles.length > 1 && (
              <Field label="Organizer profile" as="select" value={profileFilter} onChange={(event) => setProfileFilter(event.target.value)}>
                <option value="">All profiles</option>
                {profiles.map(({ id, name, kind }) => <option key={id} value={id}>
                  {name} ({profileKinds.find((item) => item.id === kind)?.label})
                </option>)}
              </Field>
            )}
          </div>
          {visible.length ? <div className="record-list">
            {visible.map(({ project, status }) => <WorkspaceCard key={project.id} project={project} projects={projects} status={status}
              busy={busy} profilesReady={Boolean(profileList.data)}
              onEdit={() => openEditor({ type: 'project', record: project })}
              onCopy={() => openEditor({ type: 'project', copyFrom: project })}
              onSubmit={() => change(project, 'submit')}
              onOutcome={(action) => setOutcome({ project, action })} />)}
          </div> : <p className="workspace-empty" role="status">No opportunities match these filters.</p>}
        </> : <div className="empty-state"><FilePenLine size={30} strokeWidth={1.6} aria-hidden="true" /><h3>No service opportunities yet</h3></div>}
      </section>}
      {!editor && projects.some(({ status }) => status === 'published' || status === 'closed') && <>
        <ManagePracticeInvitations profiles={profiles} />
        <OrganizerConfirmations />
        <OrganizerFeedback />
      </>}
      {outcome && <OutcomeDialog {...outcome} onCancel={() => setOutcome(null)} onConfirm={() => {
        setOutcome(null);
        change(outcome.project, outcome.action);
      }} />}
    </div>
  );
}

export function Workspace({ user, sessionReady }) {
  if (!sessionReady) return <p className="loading container" role="status">Checking your session…</p>;
  if (!user) return <SignedOut path="/workspace" title="Post a service opportunity" setupPath="/onboarding?path=organize">
    Sign in to draft a request for time, skills, supplies, or money.
  </SignedOut>;
  return <WorkspaceProjects key={user.id} canReviewConcerns={user.concernSteward} />;
}

function ReviewCard({ project, onDecision, onRefresh }) {
  const api = useApi();
  const preview = usePrivateListingImage(project.image);
  const canPublish = !project.image || Boolean(preview.data?.dataUrl);
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const saving = useRef(false);
  const refreshButton = useRef(null);
  const needsRefresh = error?.status === 409 || error?.status === 404;
  const proof = officialUrl(project.proofUrl);
  const { profile } = project;
  const website = officialUrl(profile?.websiteUrl);

  useEffect(() => {
    if (needsRefresh) refreshButton.current?.focus();
  }, [needsRefresh]);

  async function decide(event) {
    event.preventDefault();
    if (saving.current || needsRefresh) return;
    const decision = event.nativeEvent.submitter?.value;
    if (!decision || (decision === 'publish' && !canPublish)) return;
    if (decision === 'changes_requested' && !note.trim()) {
      setError('Write what the organizer should change.');
      return;
    }
    saving.current = true;
    setPending(true);
    setError(null);
    try {
      await api(`/review/${encodeURIComponent(project.id)}`, { method: 'POST', body: { decision, note, version: project.version } });
      onDecision(decision);
    } catch (failure) {
      setError(failure);
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return (
    <article className="record-card review-card">
      <StatusChip status="submitted" />
      <h2>{project.title}</h2>
      <p>{listingLabel(project.listingType)} · {project.location} · {fieldName(project.field)}</p>
      {project.mapLocation && <p><strong>City on the map</strong> · {project.mapLocation.label}</p>}
      {project.shift ? <dl className="project-facts"><ShiftFacts shift={project.shift} socialEnergy={project.socialEnergy} /></dl> : <Deadline date={project.endsAt} />}
      {project.schedule && <p>{project.schedule}</p>}
      <section className="review-profile" aria-label="Submitted organizer profile">
        <h3>Submitted profile</h3>
        <p><strong>{profile?.name ?? project.organization}</strong>
          {profile && ` · ${profileKinds.find(({ id }) => id === profile.kind)?.label}`}
          {profile?.location && ` · ${profile.location}`}
        </p>
        {profile?.bio && <p className="review-story">{profile.bio}</p>}
        {website && <a className="back-link" href={website} target="_blank" rel="noopener noreferrer">
          {new URL(website).hostname} <ArrowUpRight size={15} aria-hidden="true" />
        </a>}
      </section>
      <p>{project.summary}</p>
      {project.effortMinutes && <p>Estimated time is {project.effortMinutes} minutes.</p>}
      {project.serviceMode && <p>Service setting is {serviceModes.find(({ id }) => id === project.serviceMode)?.label.toLowerCase()}.</p>}
      {project.acceptsOffers && <p>The organizer will receive Time and Skills offers in the workspace.</p>}
      {project.completion && <div className="project-completion">
        <h3>What counts as complete</h3>
        <p>{project.completion}</p>
      </div>}
      <p className="review-story">{project.story}</p>
      {project.volunteerFit && <>
        <h3>Who might enjoy this?</h3>
        <p className="review-story">{project.volunteerFit}</p>
      </>}
      {project.image && <ReviewListingImage image={project.image} preview={preview} />}
      <ul className="review-needs">
        {project.needs.map((need) => {
          const url = officialUrl(need.url);
          return <li key={need.type}><strong>{kindName(need.type)}</strong><p>{need.detail}</p>{url && <a href={url} target="_blank" rel="noopener noreferrer">Check support link <ArrowUpRight size={14} aria-hidden="true" /></a>}</li>;
        })}
      </ul>
      {proof && <a className="back-link" href={proof} target="_blank" rel="noopener noreferrer">Check proof link <ArrowUpRight size={15} aria-hidden="true" /></a>}
      <form className="stack-form" onSubmit={decide}>
        <Field label="Reviewer note" as="textarea" value={note} onChange={(event) => setNote(event.target.value)} rows={3} maxLength={500} />
        <ErrorNotice error={error} />
        <div className="form-actions">
          <Button type="submit" value="changes_requested" variant="outline" disabled={pending || needsRefresh}>Request changes</Button>
          <Button type="submit" value="publish" disabled={pending || needsRefresh || !canPublish}>Publish project</Button>
          {needsRefresh && <Button ref={refreshButton} variant="outline" onClick={onRefresh}>Refresh review queue</Button>}
        </div>
      </form>
    </article>
  );
}

function ReviewQueue() {
  const list = useLoad('/review');
  const [message, setMessage] = useState('');
  const heading = useRef(null);

  function refresh() {
    heading.current?.focus();
    setMessage('');
    list.reload();
  }

  return (
    <div className="workspace-page container">
      <div className="workspace-title"><div><h1 ref={heading} tabIndex={-1}>Review projects</h1><p>Before you publish, confirm who made the request and where people can help.</p></div></div>
      {message && <Notice>{message}</Notice>}
      {!list.data ? <LoadState state={list} /> : list.data.projects.length ? (
        <div className="record-list">
          {list.data.projects.map((project) => <ReviewCard key={`${project.id}/${project.version}`} project={project}
            onRefresh={refresh}
            onDecision={(decision) => { setMessage(decision === 'publish' ? 'Project published.' : 'Change request saved.'); list.reload(); }} />)}
        </div>
      ) : <div className="empty-state"><ShieldCheck size={30} strokeWidth={1.6} aria-hidden="true" /><h2>No projects to review</h2></div>}
    </div>
  );
}

export function Review({ user, sessionReady }) {
  if (!sessionReady) return <p className="loading container" role="status">Checking your session…</p>;
  if (!user) return <SignedOut path="/review" title="Review projects">Sign in with a reviewer account to see submitted projects.</SignedOut>;
  if (!user.reviewer) return <div className="page-panel container"><h1>Review projects</h1><p>This page is available to reviewers.</p><Button href="/workspace" variant="outline">Your projects</Button></div>;
  return <ReviewQueue />;
}
