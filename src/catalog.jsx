import { CutScene } from './components/cut-paper.jsx';
import { useTranslation } from 'react-i18next';
import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpDown, ArrowUpRight, CircleCheck, List, MapPin } from 'lucide-react';
import { fields } from '../shared/catalog.js';
import { serviceModes, volunteerKinds } from '../shared/volunteering.js';
import { useApi } from './http.js';
import { formError } from './i18n.js';
import { signInLink } from './auth.jsx';
import { Button, Field, Notice } from './components/controls.jsx';
import { FeaturedOpportunities, filterListings, initialListingFilters, ListingFilters, ProjectCards, ProjectOrganizer, ShortlistToggle, SwipeOpportunities } from './components/listings.jsx';
import { SeedIcon } from './components/seed-icon.jsx';
import { ShareShift, ShiftFacts } from './components/shift-details.jsx';
import { useOpportunityChoices } from './shortlist.jsx';
import { HelpGuide } from './components/help-guide.jsx';
import { usePhone, viewChanged, viewRequest } from './use-phone.js';
import { ServiceConfirmation } from './service-confirmation.jsx';
import { OpportunityFeedback } from './service-feedback.jsx';
import { applyVolunteerPreferences } from '../shared/volunteer-preferences.js';
import { Deadline, EmptyProjects, ErrorNotice, LoadState, fieldName, kindName, listingTypeName, officialUrl, useLoad } from './ui.jsx';
import { OfferResponse, ShiftResponse } from './volunteering.jsx';

const ProjectMap = lazy(() => import('./components/project-map.jsx'));
const directoryViews = [
  { id: 'list', Icon: List },
  { id: 'swipe', Icon: ArrowUpDown },
  { id: 'map', Icon: MapPin },
];
const swipeLimit = 5;
// Phones get swipe and map. Wider screens get list and map.
const phoneViews = ['swipe', 'map'];
const wideViews = ['list', 'map'];
class MapBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <>
        <p className="notice" role="status">{this.props.message}</p>
        <ProjectCards projects={this.props.projects} cardActions={this.props.cardActions} shiftStatuses={this.props.shiftStatuses} />
      </>
    );
  }
}

function MapResults({ projects, cardActions, shiftStatuses }) {
  const { t } = useTranslation();
  const pinned = projects.filter(({ mapLocation }) => mapLocation);
  const unpinned = projects.filter(({ mapLocation }) => !mapLocation);
  return (
    <>
      {pinned.length > 0 ? (
        <MapBoundary projects={pinned} cardActions={cardActions} shiftStatuses={shiftStatuses} message={t('map.broken')}>
          <Suspense fallback={<p className="loading" role="status">{t('map.loading')}</p>}>
            <ProjectMap projects={pinned} shiftStatuses={shiftStatuses} />
          </Suspense>
        </MapBoundary>
      ) : <p className="notice">{t('map.noPins')}</p>}
      {unpinned.length > 0 && (
        <section className="unmapped-listings" aria-labelledby="unmapped-heading">
          <h2 id="unmapped-heading">{t('map.unmapped')}</h2>
          <ProjectCards projects={unpinned} heading="h3" cardActions={cardActions} shiftStatuses={shiftStatuses} />
        </section>
      )}
    </>
  );
}

function PassStatus({ title, onUndo }) {
  const { t } = useTranslation();
  return (
    <>
      <span className="project-pass-status">{t('swipe.passed')}</span>
      <Button variant="plain" aria-label={t('swipe.undoNamed', { title })} onClick={onUndo}>{t('swipe.undo')}</Button>
    </>
  );
}

export function HomePage({ user, sessionReady }) {
  const { t } = useTranslation();
  const load = useLoad('/projects');
  const params = new URLSearchParams(window.location.search);
  const giving = params.get('give') === '1';
  const personal = !giving && params.get('for') === 'me';
  const saved = useLoad(user ? '/mine/volunteer' : null);
  const shiftStatuses = useMemo(() => new Map(user ? (saved.data?.offers ?? [])
    .filter(({ shift }) => shift).map(({ projectId, shift }) => [projectId, shift.status]) : []), [saved.data, user]);
  const [filters, setFilters] = useState(initialListingFilters);
  const phone = usePhone();
  const allowedViews = phone ? phoneViews : wideViews;
  const [requestedView, setView] = useState(() => new URLSearchParams(window.location.search).get('view'));
  const view = allowedViews.includes(requestedView) ? requestedView : allowedViews[0];
  const [guideOpen, setGuideOpen] = useState(false);
  const [city, setCity] = useState(() => new URLSearchParams(window.location.search).get('city') ?? '');
  const directory = useRef(null);
  const shortlist = useOpportunityChoices();
  const savedIds = new Set(shortlist.entries.map(({ id }) => id));
  const passedOrder = new Map(shortlist.passed.map((id, index) => [id, index]));
  const projects = load.data?.projects ?? [];
  const profile = personal && user ? saved.data?.profile : null;
  const needsPreferences = personal && (!sessionReady || (user && !saved.data));
  const candidates = needsPreferences ? [] : applyVolunteerPreferences(projects, profile)
    .filter((project) => !giving || project.needs.some((need) => need.type === 'funding' && (project.demo || officialUrl(need.url))));
  const cities = [...new Map(candidates.filter(({ mapLocation }) => mapLocation)
    .map(({ mapLocation }) => [mapLocation.id, mapLocation.label])).entries()]
    .sort((left, right) => left[1].localeCompare(right[1]));
  const selectedCity = cities.some(([id]) => id === city) ? city : '';
  const filtered = Boolean(selectedCity || filters.query.trim() || filters.field !== 'all' || filters.type !== 'all'
    || filters.help !== 'all' || filters.mode || filters.maxMinutes);
  const matches = filterListings(candidates, filters).filter(({ mapLocation }) => !selectedCity || mapLocation?.id === selectedCity);
  const pending = matches.filter(({ id }) => !savedIds.has(id) && !passedOrder.has(id));
  const passedMatches = matches.filter(({ id }) => passedOrder.has(id)).map(({ id }) => id);
  const listProjects = [...matches].sort((a, b) => (passedOrder.get(a.id) ?? -1) - (passedOrder.get(b.id) ?? -1));

  useEffect(() => {
    if (window.location.hash === '#projects') directory.current?.scrollIntoView();
  }, [load.data]);

  function setDirectoryView(nextView, nextCity) {
    setView(nextView);
    setCity(nextCity);
    const url = new URL(window.location.href);
    if (nextView === allowedViews[0]) url.searchParams.delete('view');
    else url.searchParams.set('view', nextView);
    if (nextCity) url.searchParams.set('city', nextCity);
    else url.searchParams.delete('city');
    url.hash = 'projects';
    window.history.replaceState(window.history.state, '', url);
    window.dispatchEvent(new CustomEvent(viewChanged, { detail: nextView }));
  }

  function changeView(nextView) {
    if (nextView !== view) setDirectoryView(nextView, selectedCity);
    directory.current?.scrollIntoView();
  }

  // The phone dock asks for Swipe or Map.
  const requestView = useRef(changeView);
  requestView.current = changeView;
  useEffect(() => {
    const onRequest = (event) => requestView.current(event.detail);
    window.addEventListener(viewRequest, onRequest);
    return () => window.removeEventListener(viewRequest, onRequest);
  }, []);

  function browseAll() {
    changeView(allowedViews[0]);
    directory.current?.focus({ preventScroll: true });
  }

  function chooseSeed(field) {
    setGuideOpen(false);
    setFilters({ ...initialListingFilters, field });
    setDirectoryView(allowedViews[0], '');
    requestAnimationFrame(() => directory.current?.scrollIntoView());
  }

  function saveAction(project) {
    const saved = savedIds.has(project.id);
    return <>
      {passedOrder.has(project.id) && <PassStatus title={project.title} onUndo={() => shortlist.undoPass(project.id)} />}
      <ShortlistToggle project={project} saved={saved}
        onToggle={() => saved ? shortlist.remove(project.id) : shortlist.save(project)} />
    </>;
  }

  return (
    <>
      <section className="garden-entrance" aria-labelledby="home-heading">
        <CutScene name="home" className="garden-entrance-art" parallax />
        <div className="garden-entrance-copy container">
          <p className="garden-entrance-identity">{t('home.identity')}</p>
          <h1 id="home-heading">{t('home.slogan')}</h1>
          <p>{t('home.intro')}</p>
          <div className="service-board-actions">
            <Button href="#projects">{t('home.find')}</Button>
            <Button variant="outline" href="/workspace">{t('home.post')}</Button>
          </div>
        </div>
      </section>
      {!phone && <FeaturedOpportunities projects={candidates} />}
      <section id="projects" ref={directory} className="catalog-section container" aria-label={t('catalog.label')} tabIndex={-1}>
        {giving && <div className="catalog-preferences">
          <div>
            <h2>{t('catalog.donationTitle')}</h2>
            <p>{t('catalog.donationText')}</p>
          </div>
          <Button href="/#projects" variant="plain">{t('catalog.all')}</Button>
        </div>}
        {personal && !needsPreferences && <div className="catalog-preferences">
          <p>{profile ? t('catalog.usingPreferences') : t('catalog.savePreferences')}</p>
          <div className="form-actions">
            <Button href="/onboarding?path=help" variant="outline">{t('nav.profile')}</Button>
            <Button href="/#projects" variant="plain">{t('catalog.all')}</Button>
          </div>
        </div>}
        {load.data && !needsPreferences && !giving && <button type="button" className="help-guide-open" aria-haspopup="dialog" onClick={() => setGuideOpen(true)}>
          <SeedIcon field="nourishment" size={20} /><SeedIcon field="happiness" size={20} /><SeedIcon field="health" size={20} />
          {t('guide.prompt')}
        </button>}
        {load.data && !needsPreferences && <div className="catalog-toolbar">
          <div className="catalog-view" role="group" aria-label={t('catalog.view')}>
            {directoryViews.filter(({ id }) => allowedViews.includes(id)).map(({ id, Icon }) => (
              <Button key={id} variant="plain" aria-pressed={view === id} aria-controls="catalog-results"
                onClick={() => changeView(id)}>
                <Icon size={16} aria-hidden="true" /> {t('catalog.' + id)}
              </Button>
            ))}
          </div>
          <p className="result-count" role="status">{t('catalog.count', { count: matches.length })}</p>
        </div>}
        <div className="catalog-layout">
          <ListingFilters filters={filters} onChange={setFilters} active={Boolean(selectedCity)}>
            <div className="catalog-fit-filters">
              <Field as="select" label={t('catalog.whereHelp')} value={filters.mode} onChange={(event) => {
                const mode = event.target.value;
                setFilters({ ...filters, mode });
                if (mode === 'online' && selectedCity) setDirectoryView(view, '');
              }}>
                <option value="">{t('catalog.anywhere')}</option>
                {serviceModes.map(({ id }) => <option key={id} value={id}>{t('mode.' + id)}</option>)}
              </Field>
              {cities.length > 0 && filters.mode !== 'online' && <Field as="select" label={t('catalog.city')} value={selectedCity}
                onChange={(event) => setDirectoryView(view, event.target.value)}>
                <option value="">{t('catalog.allCities')}</option>
                {cities.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </Field>}
              <Field as="select" label={t('catalog.timeAvailable')} value={filters.maxMinutes}
                onChange={(event) => setFilters({ ...filters, maxMinutes: event.target.value })}>
                <option value="">{t('catalog.anyLength')}</option>
                {[30, 45, 60, 90, 120].map((minutes) => <option key={minutes} value={minutes}>{t('catalog.upTo', { minutes })}</option>)}
              </Field>
            </div>
          </ListingFilters>
          <div id="catalog-results" className="catalog-results">
            {!giving && view !== 'swipe' && <p className="catalog-match-link">
              <a className="back-link" href="/volunteer">{t('catalog.findMatches')}</a>
            </p>}
            {needsPreferences ? <LoadState state={saved} /> : !load.data ? <LoadState state={load} />
              : matches.length === 0 && giving && !filtered ? <p>{t('catalog.noDonation')}</p>
              : !matches.length && profile && !filtered ? <p>{t('catalog.noPreferenceMatch')}</p> : matches.length === 0 ? (
              <EmptyProjects filtered={filtered} onReset={() => {
                setFilters(initialListingFilters);
                setDirectoryView(view, '');
              }} />
            ) : view === 'map' ? <MapResults projects={matches} cardActions={saveAction} shiftStatuses={shiftStatuses} /> : view === 'swipe' ? (
              <SwipeOpportunities key={matches.map(({ id }) => id).join(',')} projects={phone ? pending : pending.slice(0, swipeLimit)}
                remaining={pending.length} onSave={shortlist.save} onPass={shortlist.pass} shiftStatuses={shiftStatuses}
                onBrowseAll={phone ? undefined : browseAll}
                onReview={phone && passedMatches.length ? () => shortlist.undoPasses(passedMatches) : undefined} />
            ) : <ProjectCards projects={listProjects} cardActions={saveAction} shiftStatuses={shiftStatuses} />}
          </div>
        </div>
      </section>
      {guideOpen && <HelpGuide onChoose={chooseSeed} onClose={() => setGuideOpen(false)} />}
    </>
  );
}

function attemptKeyFor(user, project) {
  return `ph-support:${user.id}:${project.id}`;
}

function readAttempt(key) {
  try {
    const value = JSON.parse(sessionStorage.getItem(key));
    return value && typeof value.requestId === 'string' ? value : null;
  } catch {
    return null;
  }
}

function saveAttempt(key, value) {
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch {
    // React state retains the request ID for this tab if storage is unavailable.
  }
}

export function clearSupportAttempts(userId) {
  try {
    const prefix = `ph-support:${userId}:`;
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(prefix)) sessionStorage.removeItem(key);
    }
  } catch {
    // Storage may be unavailable in this browser.
  }
}

function SupportForm({ project, user }) {
  const { t } = useTranslation();
  const api = useApi();
  const attemptKey = attemptKeyFor(user, project);
  const [attempt, setAttempt] = useState(() => readAttempt(attemptKey));
  const [type, setType] = useState(attempt?.type ?? project.needs[0]?.type ?? '');
  const [intention, setIntention] = useState(attempt?.intention ?? project.field);
  const [note, setNote] = useState(attempt?.note ?? '');
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState(null);
  const submitting = useRef(false);

  async function report(event) {
    event.preventDefault();
    if (submitting.current) return;
    const problem = formError(event.currentTarget);
    if (problem) {
      setError(problem);
      return;
    }
    submitting.current = true;
    setPending(true);
    setError(null);
    const payload = attempt ?? { projectId: project.id, type, intention, note, requestId: crypto.randomUUID() };
    setAttempt(payload);
    saveAttempt(attemptKey, payload);
    try {
      const { seed } = await api('/support', { method: 'POST', body: payload });
      setSaved(seed);
      saveAttempt(attemptKey, null);
      setAttempt(null);
    } catch (failure) {
      if ([400, 403, 404, 409, 422].includes(failure.status)) {
        saveAttempt(attemptKey, null);
        setAttempt(null);
      }
      if (failure.status === 404) setUnavailable(true);
      if (failure.status === 400 && !project.needs.some((need) => need.type === type)) setType(project.needs[0]?.type ?? '');
      setError(failure);
    } finally {
      setPending(false);
      submitting.current = false;
    }
  }

  if (saved) {
    return (
      <div className="support-saved">
        <div role="status">
          <CircleCheck size={32} aria-hidden="true" />
          <h2>{t('record.saved')}</h2>
          <p>{t('record.seed')}</p>
        </div>
        <div className="form-actions">
          <Button href="/garden">{t('record.openGarden')}</Button>
          <Button href="/garden#service-journal" variant="outline">{t('record.journal')}</Button>
          <Button href="/#projects" variant="outline">{t('detail.another')}</Button>
        </div>
        <ServiceConfirmation seed={saved} onUpdate={setSaved} />
      </div>
    );
  }

  if (unavailable) {
    return (
      <div><ErrorNotice error={error ?? t('record.unavailable')} />
        <Button href="/garden" variant="outline">{t('record.openGarden')}</Button>
      </div>
    );
  }

  return (
    <form className="stack-form report-form" onSubmit={report} noValidate>
      <fieldset disabled={Boolean(attempt)}>
        <label>{t('record.how')}
          <select value={type} onChange={(event) => setType(event.target.value)} required>
            {project.needs.map(({ type: value }) => <option value={value} key={value}>{kindName(value)}</option>)}
          </select>
        </label>
        <label>{t('record.intention')}
          <select value={intention} onChange={(event) => setIntention(event.target.value)} required>
            {fields.map(({ id }) => <option value={id} key={id}>{fieldName(id)}</option>)}
          </select>
        </label>
        <Field label={t('record.note')} optional hint={t('record.private')} as="textarea"
          rows={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
        <label className="check-field"><input type="checkbox" defaultChecked={Boolean(attempt)} required /> {t('record.already')}</label>
      </fieldset>
      <ErrorNotice error={error} />
      {error?.status === 401 ? <Button href={signInLink(`/projects/${project.slug}`)}>{t('record.retryAuth')}</Button>
        : <Button type="submit" disabled={pending}>{pending ? t('action.saving') : attempt ? t('record.retry') : t('record.save')}</Button>}
    </form>
  );
}

export function ProjectPage({ slug, user, sessionReady }) {
  const { t } = useTranslation();
  const load = useLoad(`/projects/${encodeURIComponent(slug)}`);
  const project = load.data?.project;
  const shortlist = useOpportunityChoices();
  const saved = shortlist.entries.some(({ id }) => id === project?.id);
  const fromShortlist = new URLSearchParams(window.location.search).get('from') === 'shortlist';
  const serviceMode = serviceModes.find(({ id }) => id === project?.serviceMode);
  return (
    <div className="detail-page container">
      <a href={fromShortlist ? '/?shortlist=1#projects' : '/#projects'} className="back-link">
        <ArrowLeft size={17} aria-hidden="true" /> {fromShortlist ? t('shortlist.back') : t('board.name')}
      </a>
      {!project ? <LoadState state={load} /> : (
        <>
          <section className="project-intro">
            <h1>{project.title}</h1>
            <div className="detail-bylines">
              <ProjectOrganizer project={project} />
              <span>{project.location.toLowerCase() === 'online' ? t('mode.online') : project.location}</span>
              {serviceMode && serviceMode.label.toLowerCase() !== project.location.toLowerCase() && <span>{t('mode.' + serviceMode.id)}</span>}
              <span>{listingTypeName(project.listingType)}</span>
              <span className="field-label"><SeedIcon field={project.field} size={18} /> {fieldName(project.field)}</span>
              {!project.demo && !project.shift && <Deadline date={project.endsAt} />}
            </div>
            {project.schedule && <p className="project-schedule">{project.schedule}</p>}
            {!project.shift && project.effortMinutes && <p className="project-schedule">{t('detail.aboutTime', { minutes: project.effortMinutes })}</p>}
            <p>{project.summary}</p>
            {project.shift && <dl className="project-facts shift-detail-facts"><ShiftFacts shift={project.shift} /></dl>}
            {project.shift && !project.demo && <ShiftResponse project={project} user={user} sessionReady={sessionReady} />}
            {project.open && <div className="project-card-actions">
              {shortlist.passed.includes(project.id) && <PassStatus title={project.title} onUndo={() => shortlist.undoPass(project.id)} />}
              <ShortlistToggle project={project} saved={saved}
                onToggle={() => saved ? shortlist.remove(project.id) : shortlist.save(project)} />
              {!fromShortlist && shortlist.entries.length > 0 && <Button variant="plain" href="/?shortlist=1#projects">
                {t('shortlist.view')}
              </Button>}
              {project.shift && <ShareShift project={project} />}
            </div>}
            {project.demo && <p className="project-example">{t('detail.preview')}</p>}
            {!project.open && (
              <div className="closed-opportunity">
                <Notice>{project.fulfilledAt
                  ? t('detail.fulfilled')
                  : project.shift ? t('detail.shiftClosed') : t('detail.closed')}</Notice>
                {project.nextCrewShift ? <div className="shift-next">
                  <strong>{t('detail.nextShift')}</strong>
                  <p><a href={`/projects/${encodeURIComponent(project.nextCrewShift.slug)}`}>{project.nextCrewShift.title}</a></p>
                </div> : <Button href="/#projects" variant="outline">{t('detail.another')}</Button>}
              </div>
            )}
          </section>

          <div className="project-body">
            <div className="project-story">
              {project.volunteerFit && (
                <section aria-labelledby="project-fit-heading">
                  <h2 id="project-fit-heading">{t('detail.fit')}</h2>
                  <p className="project-fit-text">{project.volunteerFit}</p>
                </section>
              )}
              <section id="needs" aria-labelledby="needs-heading">
                <h2 id="needs-heading">{t('detail.needs')}</h2>
                {project.completion && <div className="project-completion">
                  <h3>{t('detail.completion')}</h3>
                  <p>{project.completion}</p>
                </div>}
                <ul className="need-list">
                  {project.needs.map((need) => {
                    const url = project.open && !project.demo ? officialUrl(need.url) : null;
                    const hostId = `${need.type}-response-host`;
                    const availabilityHint = need.type === 'time' && !project.shift ? 'time-response-hint' : '';
                    const descriptionIds = availabilityHint ? `${hostId} ${availabilityHint}` : hostId;
                    const acceptsOffer = url && project.acceptsOffers && volunteerKinds.some(({ id }) => id === need.type);
                    return (
                      <li key={need.type} className={acceptsOffer ? 'need-with-offer' : undefined}>
                        <div><h3>{kindName(need.type)}</h3><p>{need.detail}</p></div>
                        {url && <div className="need-action">
                          {acceptsOffer ? <a href={url} target="_blank" rel="noopener noreferrer" className="back-link" aria-describedby={hostId}>
                            {t('detail.checkHost')} <ArrowUpRight size={16} aria-hidden="true" />
                          </a> : <Button href={url} target="_blank" rel="noopener noreferrer" aria-describedby={descriptionIds}>
                            {t('detail.offer.' + need.type, { defaultValue: t('detail.reply') })} <ArrowUpRight size={17} aria-hidden="true" />
                          </Button>}
                          <p id={hostId}>{t('detail.opens', { host: new URL(url).host })}</p>
                          {availabilityHint && <p id={availabilityHint}>{t('detail.current')}</p>}
                        </div>}
                        {acceptsOffer && !project.shift && <OfferResponse project={project} type={need.type} user={user} sessionReady={sessionReady} />}
                      </li>
                    );
                  })}
                </ul>
              </section>
              <section aria-labelledby="story-heading">
                <h2 id="story-heading">{t('detail.about')}</h2>
                {project.story.split(/\n+/).filter(Boolean).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                {project.mapLocation && <a className="back-link project-map-link"
                  href={`/?view=map&city=${encodeURIComponent(project.mapLocation.id)}#projects`}>
                  <MapPin size={16} aria-hidden="true" /> {t('detail.map', { city: project.mapLocation.label })}
                </a>}
                {project.image && <img className="project-detail-image" src={project.image.url} alt={project.image.alt} decoding="async" />}
              </section>
            </div>
            <aside className="support-panel" aria-labelledby="support-heading">
              <h2 id="support-heading">{t('record.heading')}</h2>
              <p>{t('record.intro')}</p>
              {user ? <SupportForm key={`${project.id}/${user.id}`} project={project} user={user} />
                : sessionReady ? <Button href={signInLink(`/projects/${project.slug}`)}>{t('record.signIn')}</Button> : <p role="status">{t('site.checkSession')}</p>}
            </aside>
          </div>
          <OpportunityFeedback project={project} user={user} sessionReady={sessionReady} />
        </>
      )}
    </div>
  );
}
