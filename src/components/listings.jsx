import { useTranslation } from 'react-i18next';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Search, SlidersHorizontal, X } from 'lucide-react';
import { fields, listingTypes, supportKinds } from '../../shared/catalog.js';
import { opportunityMode } from '../../shared/volunteering.js';
import { dateLabel, fieldName, kindName, listingTypeName } from '../ui.jsx';
import { Button } from './controls.jsx';
import { ShareShift, ShiftFacts, ShiftStatus } from './shift-details.jsx';
import { SavedIcon, Spark } from './cut-paper.jsx';
import { CutFilterIcon, CutSearchIcon } from './cut-icons.jsx';
import { SeedIcon } from './seed-icon.jsx';
import './listings.css';

const fieldOptions = [{ id: 'all' }, ...fields];
export const initialListingFilters = Object.freeze({ query: '', type: 'all', field: 'all', help: 'all', mode: '', maxMinutes: '' });

export function filterListings(projects, { query, type, field, help = 'all', mode = '', maxMinutes = '' }) {
  const terms = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  return projects.filter((project) => {
    if (field !== 'all' && project.field !== field) return false;
    if (type !== 'all' && (project.listingType ?? 'project') !== type) return false;
    if (help !== 'all' && !project.needs.some((need) => need.type === help)) return false;
    if (mode && opportunityMode(project) !== mode) return false;
    if (maxMinutes && (!project.effortMinutes || project.effortMinutes > Number(maxMinutes))) return false;
    if (!terms.length) return true;
    const words = [
      project.title, project.profile?.name ?? project.organization, project.location,
      project.summary, project.volunteerFit, fieldName(project.field), fields.find(({ id }) => id === project.field)?.label,
      listingTypeName(project.listingType), listingTypes.find(({ id }) => id === project.listingType)?.label,
      project.schedule, project.mapLocation?.label, project.shift?.crew, project.shift?.bring,
      ...project.needs.flatMap(({ type: kind, detail }) => [kindName(kind), supportKinds.find(({ id }) => id === kind)?.label, detail]),
    ].join(' ').toLowerCase();
    return terms.every((term) => words.includes(term));
  });
}

export function ListingFilters({ filters, onChange, children, active = false, immersive = false, lead = null }) {
  const { t } = useTranslation();
  const searchId = useId();
  const moreId = useId();
  const searchInput = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [searching, setSearching] = useState(false);
  const refined = active || filters.type !== 'all' || (filters.help ?? 'all') !== 'all' || Boolean(filters.mode) || Boolean(filters.maxMinutes);

  function clearSearch() {
    searchInput.current?.focus();
    onChange({ ...filters, query: '' });
  }

  const flowers = (
    <fieldset className="field-filters">
      <legend>{t('catalog.filterFlower')}</legend>
      <div className="field-options">
        {fieldOptions.map(({ id }) => (
          <button key={id} type="button" aria-pressed={filters.field === id}
            onClick={() => onChange({ ...filters, field: id })}>
            {id !== 'all' && <SeedIcon field={id} size={22} />}
            {id === 'all' ? t('catalog.allFlowers') : fieldName(id)}
          </button>
        ))}
      </div>
    </fieldset>
  );

  // Phones, full screen: a cut-out search icon that opens into a field, and a cut-out filter icon that opens a panel.
  if (immersive) {
    const searchOpen = searching || Boolean(filters.query);
    return (
      <div className="catalog-controls immersive-controls">
        <div className="immersive-bar">
          {lead}
          <div className="immersive-tools">
            {searchOpen ? (
              <div className="search-box immersive-search">
                <CutSearchIcon size={22} />
                <label className="sr-only" htmlFor={searchId}>{t('catalog.search')}</label>
                <input ref={searchInput} id={searchId} type="search" autoFocus value={filters.query}
                  onChange={(event) => onChange({ ...filters, query: event.target.value })} placeholder={t('catalog.searchHint')} />
                <button type="button" aria-label={t('catalog.clearSearch')} onClick={() => { onChange({ ...filters, query: '' }); setSearching(false); }}>
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button type="button" className="cut-button" aria-label={t('catalog.search')} onClick={() => setSearching(true)}>
                <CutSearchIcon />
              </button>
            )}
            <button type="button" className="cut-button" aria-label={t('catalog.filters')} aria-controls={moreId} aria-expanded={expanded}
              data-refined={refined || filters.field !== 'all' || undefined} onClick={() => setExpanded(!expanded)}>
              <CutFilterIcon />
            </button>
          </div>
        </div>
        <div id={moreId} className="immersive-panel" hidden={!expanded}>
          {flowers}
          <div className="catalog-filter-fields">
            <label className="catalog-select-label">
              {t('catalog.listingType')}
              <select value={filters.type} onChange={(event) => onChange({ ...filters, type: event.target.value })}>
                <option value="all">{t('catalog.allListings')}</option>
                {listingTypes.map(({ id }) => <option key={id} value={id}>{listingTypeName(id)}</option>)}
              </select>
            </label>
            <label className="catalog-select-label">
              {t('catalog.ways')}
              <select value={filters.help ?? 'all'} onChange={(event) => onChange({ ...filters, help: event.target.value })}>
                <option value="all">{t('catalog.allWays')}</option>
                {supportKinds.map(({ id }) => <option key={id} value={id}>{kindName(id)}</option>)}
              </select>
            </label>
            {children}
          </div>
          <Button onClick={() => setExpanded(false)}>{t('action.done')}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="catalog-controls">
      <label className="search-label" htmlFor={searchId}>{t('catalog.search')}</label>
      <div className="catalog-search-row">
      <div className="search-box">
        <Search size={17} strokeWidth={1.8} aria-hidden="true" />
        <input ref={searchInput} id={searchId} type="search" value={filters.query}
          onChange={(event) => onChange({ ...filters, query: event.target.value })} placeholder={t('catalog.searchHint')} />
        {filters.query && <button type="button" aria-label={t('catalog.clearSearch')} onClick={clearSearch}><X size={16} aria-hidden="true" /></button>}
      </div>
      <button type="button" className="catalog-more-filters" aria-controls={moreId} aria-expanded={expanded}
        data-refined={refined || undefined} onClick={() => setExpanded(!expanded)}>
        <SlidersHorizontal size={16} aria-hidden="true" /> <span className="catalog-more-label">{t('catalog.filters')}</span>
        {expanded ? <ChevronUp className="catalog-more-chevron" size={16} aria-hidden="true" /> : <ChevronDown className="catalog-more-chevron" size={16} aria-hidden="true" />}
      </button>
      </div>
      <div id={moreId} className="catalog-filter-fields" hidden={!expanded}>
        <label className="catalog-select-label">
          {t('catalog.listingType')}
          <select value={filters.type} onChange={(event) => onChange({ ...filters, type: event.target.value })}>
            <option value="all">{t('catalog.allListings')}</option>
            {listingTypes.map(({ id }) => <option key={id} value={id}>{listingTypeName(id)}</option>)}
          </select>
        </label>
        <label className="catalog-select-label">
          {t('catalog.ways')}
          <select value={filters.help ?? 'all'} onChange={(event) => onChange({ ...filters, help: event.target.value })}>
            <option value="all">{t('catalog.allWays')}</option>
            {supportKinds.map(({ id }) => <option key={id} value={id}>{kindName(id)}</option>)}
          </select>
        </label>
        {children}
      </div>
      {flowers}

    </div>
  );
}

export function ProjectOrganizer({ project, links = true }) {
  if (!links || !project.profile) return <strong>{project.profile?.name ?? project.organization}</strong>;
  return <a className="profile-link" href={`/profiles/${encodeURIComponent(project.profile.slug)}`}>{project.profile.name}</a>;
}

export function ProjectCard({ project, heading: Heading = 'h2', links = true, compact = false, helpAction = false, actions, matchReasons, shiftStatus }) {
  const { t } = useTranslation();
  const share = links && project.open && project.shift;
  return (
    <article className="project-card">
      <div className="project-card-meta">
        <SeedIcon field={project.field} size={18} />
        <p><span className="sr-only">{t('card.seed')}: </span><strong>{fieldName(project.field)}</strong>
          <span aria-hidden="true"> · </span>{listingTypeName(project.listingType)}</p>
      </div>
      <Heading>
        {links && !helpAction ? <a className="project-card-link project-card-open" href={`/projects/${encodeURIComponent(project.slug)}`}>
          {project.title} <ArrowRight size={20} aria-hidden="true" />
        </a> : project.title}
      </Heading>
      <p className="project-byline">{t('card.by')} <ProjectOrganizer project={project} links={links} /></p>
      <div className="project-card-summary">
        <p className="project-summary">{project.summary}</p>
        {project.image && <img className="project-card-image" src={project.image.url} alt={project.image.alt} loading="lazy" decoding="async" />}
      </div>
      {shiftStatus && <ShiftStatus status={shiftStatus} />}
      <dl className="project-facts">
        {project.location && <div><dt>{t('card.where')}</dt><dd>{project.location.toLowerCase() === 'online' ? t('mode.online') : project.location}</dd></div>}
        {project.shift ? <ShiftFacts shift={project.shift} /> : <>
          {!compact && project.schedule && <div><dt>{t('card.when')}</dt><dd>{project.schedule}</dd></div>}
          {project.effortMinutes && <div><dt>{t('card.timeNeeded')}</dt><dd>{t('card.aboutTime', { minutes: project.effortMinutes })}</dd></div>}
        </>}
        <div><dt>{t('catalog.ways')}</dt><dd>{project.needs.map(({ type }) => kindName(type)).join(', ')}</dd></div>
        {!project.shift && !compact && project.endsAt && !project.demo && <div><dt>{t('card.closes')}</dt><dd><time dateTime={project.endsAt}>{dateLabel(project.endsAt)}</time></dd></div>}
      </dl>
      {matchReasons?.length > 0 && <p className="match-reasons"><strong>{t('card.matches')}</strong>{matchReasons.join(' · ')}</p>}
      {(actions || share) && <div className="project-card-actions">
        {actions}{share && <ShareShift project={project} />}
      </div>}
    </article>
  );
}

export function OpportunityHelpLink({ project, fromShortlist = false }) {
  const { t } = useTranslation();
  return (
    <Button variant="outline" className="project-card-open" href={`/projects/${encodeURIComponent(project.slug)}${fromShortlist ? '?from=shortlist' : ''}`}>
      {t('card.help')} <ArrowRight size={17} aria-hidden="true" />
    </Button>
  );
}

export function ShortlistToggle({ project, saved, onToggle }) {
  const { t } = useTranslation();
  return (
    <Button variant="outline" className="shortlist-save" data-saved={saved}
      aria-label={t(saved ? 'shortlist.unsaveNamed' : 'shortlist.saveNamed', { title: project.title })}
      onClick={onToggle}>
      <SavedIcon size={18} className={saved ? 'saved-icon--kept' : ''} /> {saved ? t('shortlist.saved') : t('shortlist.save')}
    </Button>
  );
}

const decisionDistance = 62;

export function SwipeOpportunities({ projects, remaining, onSave, onPass, onBrowseAll, onReview, shiftStatuses }) {
  const { t } = useTranslation();
  const list = useRef(null);
  const listId = useId();
  const finished = useRef(null);
  const gesture = useRef(null);
  const [position, setPosition] = useState(0);
  const [drag, setDrag] = useState(0);
  const [feedback, setFeedback] = useState(null);
  const [sparkAt, setSparkAt] = useState(0);
  const active = position < projects.length ? position : 0;
  const activeProject = projects[active];
  const sequence = projects.map(({ id }) => id).join(',');
  const ready = Math.abs(drag) >= decisionDistance;
  const showFeedback = !ready && feedback;

  useLayoutEffect(() => {
    const track = list.current;
    const card = track?.querySelector('li:not([inert])');
    if (card) track.scrollTop = card.offsetTop;
    else if (feedback) finished.current?.focus({ preventScroll: true });
  }, [sequence, feedback]);

  function updateActive({ currentTarget }) {
    const middle = currentTarget.scrollTop + currentTarget.clientHeight / 2;
    setPosition(Array.from(currentTarget.children).findLastIndex((card) => card.offsetTop <= middle));
  }

  function move(index) {
    const track = list.current;
    const card = track.children[index];
    if (card) track.scrollTop = card.offsetTop;
  }

  useEffect(() => {
    if (!sparkAt) return undefined;
    const done = setTimeout(() => setSparkAt(0), 900);
    return () => clearTimeout(done);
  }, [sparkAt]);

  function decide(saved) {
    setFeedback({ saved, title: activeProject.title });
    // Saving is a real member action, so the spark plays once.
    if (saved) setSparkAt(Date.now());
    if (active + 1 === remaining) setPosition(0);
    if (saved) onSave(activeProject);
    else onPass(activeProject.id);
  }

  function startSwipe(event) {
    const track = event.currentTarget;
    if (!event.isPrimary || event.pointerType === 'mouse' || event.target.closest('a:not(.project-card-open), button, input, label')
      || !track.children[active]?.contains(event.target)) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, projectId: activeProject.id };
  }

  function dragSwipe(event) {
    const start = gesture.current;
    if (start?.id !== event.pointerId) return;
    const horizontal = event.clientX - start.x;
    const distance = Math.abs(horizontal);
    const vertical = Math.abs(event.clientY - start.y);
    if (distance < 12 || distance < vertical * 1.4) {
      setDrag(0);
      return;
    }
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
    setDrag(horizontal);
  }

  function finishSwipe(event) {
    const start = gesture.current;
    if (start?.id !== event.pointerId || event.type === 'lostpointercapture' && event.target !== event.currentTarget) return;
    gesture.current = null;
    setDrag(0);
    const horizontal = event.clientX - start.x;
    const distance = Math.abs(horizontal);
    const vertical = Math.abs(event.clientY - start.y);
    if (event.type === 'pointerup' && start.projectId === activeProject.id && distance >= decisionDistance && distance >= vertical * 1.4) {
      decide(horizontal > 0);
    }
  }

  return (
    <div className="swipe-deck">
      {sparkAt > 0 && <Spark play={sparkAt} className="swipe-spark" />}
      {activeProject && <div className="swipe-navigation">
        <Button variant="outline" aria-label={t('swipe.passNamed', { title: activeProject.title })} onClick={() => decide(false)}>
          <ArrowLeft size={17} aria-hidden="true" /> {t('swipe.pass')}
        </Button>
        <div className="swipe-browse-controls">
          {projects.length > 1 && <Button variant="plain" aria-label={t('swipe.prev')} aria-controls={listId}
            aria-disabled={active === 0} onClick={() => move(active - 1)}>
            <ChevronUp size={17} aria-hidden="true" />
          </Button>}
          <p className="swipe-position" role="status" aria-atomic="true">
            {t('swipe.remaining', { count: remaining })}<span className="sr-only">, {activeProject.title}</span>
          </p>
          {projects.length > 1 && <Button variant="plain" aria-label={t('swipe.next')} aria-controls={listId}
            aria-disabled={active === projects.length - 1} onClick={() => move(active + 1)}>
            <ChevronDown size={17} aria-hidden="true" />
          </Button>}
        </div>
        <Button aria-label={t('shortlist.saveNamed', { title: activeProject.title })} onClick={() => decide(true)}>
          <SavedIcon size={18} /> {t('shortlist.save')}
        </Button>
      </div>}
      <div className="swipe-cue">
        {!showFeedback && activeProject && <p className="swipe-hint" data-ready={ready}>
          {ready ? (drag < 0 ? t('swipe.releasePass') : t('swipe.releaseSave')) : t('swipe.hint')}
        </p>}
        <p className={showFeedback ? 'swipe-feedback' : 'sr-only'} role="status" aria-atomic="true">
          {showFeedback && <>
            {feedback.saved ? <SavedIcon size={16} /> : <ArrowLeft size={16} aria-hidden="true" />}
            {feedback.saved ? t('swipe.saved') : t('swipe.passed')}
            <span className="sr-only">, {feedback.title}</span>
          </>}
        </p>
      </div>
      {activeProject ? <ol id={listId} ref={list} className="swipe-track" role="list" tabIndex={0}
        aria-label={t('swipe.cards')} onScroll={updateActive} onPointerDown={startSwipe} onPointerMove={dragSwipe}
        onPointerUp={finishSwipe} onPointerCancel={finishSwipe} onLostPointerCapture={finishSwipe}>
        {projects.map((project, index) => {
          const dragging = index === active && drag !== 0;
          return (
            <li key={project.id} inert={active !== index} className={dragging ? 'swipe-dragging' : undefined}
              style={dragging ? { '--swipe-offset': `${Math.max(-44, Math.min(drag / 3, 44))}px` } : undefined}>
              <ProjectCard project={project} helpAction shiftStatus={shiftStatuses?.get(project.id)}
                actions={<OpportunityHelpLink project={project} />} />
            </li>
          );
        })}
      </ol> : <div className="empty-state swipe-complete">
        <h2 ref={finished} tabIndex={-1}>{t('swipe.complete')}</h2>
        <p>{onBrowseAll ? t('swipe.completeHint') : t('swipe.completeHintPhone')}</p>
        {onReview && <Button variant="outline" onClick={onReview}>{t('swipe.review')}</Button>}
      </div>}
      {onBrowseAll && (!activeProject || remaining > projects.length) && <Button variant="plain" className="swipe-browse-all" onClick={onBrowseAll}>
        {t('swipe.browse')} <ArrowRight size={16} aria-hidden="true" />
      </Button>}
    </div>
  );
}

export function FeaturedOpportunities({ projects }) {
  const { t } = useTranslation();
  const featured = projects.filter(({ open }) => open).slice(0, 6);
  const strip = useRef(null);
  const listId = useId();
  const headingId = useId();
  const [edges, setEdges] = useState({ previous: false, next: false });

  useEffect(() => {
    const list = strip.current;
    if (!list) return;
    function measure() {
      const previous = list.scrollLeft > 1;
      const next = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
      setEdges((current) => current.previous === previous && current.next === next ? current : { previous, next });
    }
    const resize = new ResizeObserver(measure);
    resize.observe(list);
    list.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => {
      resize.disconnect();
      list.removeEventListener('scroll', measure);
    };
  }, [featured.length]);

  function step(direction) {
    const list = strip.current;
    const [first, second] = list.children;
    if (second) list.scrollBy({ left: (second.offsetLeft - first.offsetLeft) * direction });
  }

  if (!featured.length) return null;
  const scrollable = edges.previous || edges.next;
  return (
    <section className="featured-opportunities" aria-labelledby={headingId}>
      <div className="container">
        <div className="featured-opportunities-header">
          <h2 id={headingId}>{t('featured.title')}</h2>
          <div className="featured-opportunities-actions">
            <a className="back-link" href="#projects">{t('featured.all')} <ArrowRight size={16} aria-hidden="true" /></a>
            {scrollable && <div className="featured-opportunities-arrows">
              <Button variant="outline" aria-controls={listId} aria-label={t('featured.prev')} disabled={!edges.previous}
                onClick={() => step(-1)}><ChevronLeft size={18} aria-hidden="true" /></Button>
              <Button variant="outline" aria-controls={listId} aria-label={t('featured.next')} disabled={!edges.next}
                onClick={() => step(1)}><ChevronRight size={18} aria-hidden="true" /></Button>
            </div>}
          </div>
        </div>
        <ul ref={strip} id={listId} className="featured-opportunities-strip" role="list" tabIndex={scrollable ? 0 : undefined}
          aria-label={t('featured.cards')}>
          {featured.map((project) => <li key={project.id}><ProjectCard project={project} heading="h3" compact /></li>)}
        </ul>
      </div>
    </section>
  );
}

export function ProjectCards({ projects, heading, links = true, cardActions, shiftStatuses }) {
  return (
    <div className="project-cards">
      {projects.map((project) => <ProjectCard key={project.id} project={project} heading={heading} links={links}
        actions={cardActions?.(project)} shiftStatus={shiftStatuses?.get(project.id)} />)}
    </div>
  );
}
