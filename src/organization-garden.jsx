import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import { serviceTime } from '../shared/shifts.js';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { Button, Checkbox, Field, Notice } from './components/controls.jsx';
import { drawPlant } from './garden-world-art.js';
import { useApi } from './http.js';
import { dateLabel, ErrorNotice, LoadState, useLoad } from './ui.jsx';
import './organization-garden.css';

const maxDrawnPlants = 240;
const plotBatchSize = 9;

function PlotArt({ volunteerCount, field }) {
  const canvas = useRef(null);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 400, 160);
    const visibleCount = Math.min(volunteerCount, maxDrawnPlants);
    if (!visibleCount) return;
    const columns = Math.min(visibleCount, Math.ceil(Math.sqrt(visibleCount * 3)));
    const rows = Math.ceil(visibleCount / columns);
    const stepX = Math.min(43, 331 / columns);
    const stepY = Math.min(32, 108 / rows);
    const scale = Math.min(1.65, stepX / 17, stepY / 16);
    const bloom = { waters: 3, intention: field };
    const volunteersPerPlant = Math.floor(volunteerCount / visibleCount);
    const remaining = volunteerCount % visibleCount;
    for (let index = 0; index < visibleCount; index += 1) {
      const row = Math.floor(index / columns);
      const column = index % columns;
      const rowLength = Math.min(columns, visibleCount - row * columns);
      const x = 200 + (column - (rowLength - 1) / 2) * stepX;
      const y = 88 + (row - (rows - 1) / 2) * stepY + ((index * 7) % 3 - 1) * scale;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      if (volunteersPerPlant > 1 || index < remaining) {
        ctx.save();
        ctx.translate(-5, 1);
        ctx.scale(.66, .66);
        drawPlant(ctx, 0, 0, bloom);
        ctx.restore();
      }
      drawPlant(ctx, 0, 0, bloom);
      ctx.restore();
    }
  }, [volunteerCount, field]);

  return (
    <span className="organization-plot-art" aria-hidden="true">
      <canvas ref={canvas} width={800} height={320} />
    </span>
  );
}

function EventDate({ eventDate, startTime }) {
  const { t, i18n } = useTranslation();
  const date = dateLabel(eventDate);
  const time = startTime && new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    hour: 'numeric', minute: '2-digit', timeZone: 'UTC',
  }).format(new Date(`2000-01-01T${startTime}:00Z`));
  return (
    <time dateTime={startTime ? eventDate + 'T' + startTime : eventDate}>
      {startTime ? t('garden.eventTime', { date, time }) : date}
    </time>
  );
}

function volunteerLabel(count) {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'volunteer' : 'volunteers'}`;
}

function PublicGardenPlot({ plot, hasOpenListings }) {
  const { t, i18n } = useTranslation();
  const verified = plot.verifiedMinutes !== undefined;
  return (
    <li>
      <details className="organization-plot">
        <summary>
          <PlotArt volunteerCount={plot.volunteerCount} field={plot.field} />
          <span className="organization-plot-summary">
            <span>
              <strong>{plot.title}</strong>
              <span className="organization-plot-meta">
                <EventDate eventDate={plot.eventDate} startTime={plot.startTime} />
                <span>{t('garden.volunteers', { count: plot.volunteerCount })}</span>
                {verified && <span>{t('shift.verified', { duration: serviceTime(plot.verifiedMinutes, i18n.resolvedLanguage) })}</span>}
              </span>
            </span>
            <ChevronDown size={19} aria-hidden="true" />
          </span>
        </summary>
        <div className="organization-plot-outcome">
          <p>{plot.outcome}</p>
          {plot.volunteerCount > maxDrawnPlants && <p className="organization-garden-caption">{t('garden.groupPlants')}</p>}
          {plot.nextProjectSlug ? (
            <Button variant="outline" href={`/projects/${plot.nextProjectSlug}`}>
              {verified ? t('garden.nextShift') : t('garden.nextOpportunity')} <ArrowUpRight size={16} aria-hidden="true" />
            </Button>
          ) : hasOpenListings && <Button variant="outline" href="#profile-projects">{t('garden.openListings')}</Button>}
        </div>
      </details>
    </li>
  );
}

export function OrganizationGarden({ plots, hasOpenListings, demo }) {
  const { t } = useTranslation();
  const section = useRef(null);
  const [shown, setShown] = useState(plotBatchSize);
  useEffect(() => {
    if (window.location.hash === '#organization-garden') {
      section.current?.focus({ preventScroll: true });
      section.current?.scrollIntoView();
    }
  }, []);

  return (
    <section className="organization-garden" id="organization-garden" ref={section} tabIndex={-1} aria-labelledby="organization-garden-title">
      <h2 id="organization-garden-title">{t('garden.organization')}</h2>
      {plots.length ? (
        <>
          <p className="organization-garden-caption">{demo && t('garden.organizationExamples') + " "}{t('garden.organizationIntro')}</p>
          <ul className="organization-garden-plots">
            {plots.slice(0, shown).map((plot) => <PublicGardenPlot key={plot.id} plot={plot} hasOpenListings={hasOpenListings} />)}
          </ul>
          {shown < plots.length && <Button variant="outline" onClick={() => setShown((count) => count + plotBatchSize)}>
            {t('garden.moreEvents')}
          </Button>}
          {demo && <Button variant="outline" href="/experience?view=garden">{t('garden.tryPersonal')}</Button>}
        </>
      ) : <p>{t('garden.organizationBlank')}</p>}
    </section>
  );
}

function GardenPlotForm({ path, plot, project, projects, onSaved, onCancel }) {
  const api = useApi();
  const heading = useRef(null);
  const submitting = useRef(false);
  const [count, setCount] = useState(plot?.volunteerCount ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const currentDate = new Date().toISOString().slice(0, 10);
  const nextListings = projects.filter((candidate) => candidate.open && candidate.profile?.id === project.profile.id);
  const nextId = nextListings.some(({ id }) => id === plot?.nextProjectId) ? plot.nextProjectId : '';
  const previewCount = Number.isSafeInteger(Number(count)) && Number(count) >= 0 ? Number(count) : 0;

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

  async function save(event) {
    event.preventDefault();
    if (submitting.current) return;
    const form = new FormData(event.currentTarget);
    const body = {
      eventDate: form.get('eventDate'),
      startTime: form.get('startTime'),
      outcome: form.get('outcome'),
      volunteerCount: Number(form.get('volunteerCount')),
      nextProjectId: form.get('nextProjectId') ?? '',
      ...(plot ? { version: plot.version, visible: form.has('visible') } : { metGoal: form.has('metGoal') }),
    };
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await api(plot ? path + '/' + encodeURIComponent(plot.id) : path, {
        method: plot ? 'PATCH' : 'POST', body,
      });
      onSaved(result.plot);
    } catch (failure) {
      setError(failure);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <form className="stack-form organization-garden-form" onSubmit={save}>
      <h3 ref={heading} tabIndex={-1}>{plot ? 'Edit garden plot' : 'Add a completed event'}</h3>
      <p>These details appear on the organization’s public profile. Describe the group’s result in public terms.</p>
      <fieldset disabled={pending}>
        <div className="form-columns">
          <Field label="Event date" type="date" name="eventDate" required max={currentDate} defaultValue={plot?.eventDate ?? currentDate} />
          <Field label="Start time" type="time" name="startTime" defaultValue={plot?.startTime ?? ''} optional
            hint="Enter a time if you held more than one session that day." />
        </div>
        <Field label="Volunteers who took part" name="volunteerCount" type="number" min={0} step={1}
          max={Number.MAX_SAFE_INTEGER} required value={count} onChange={(event) => setCount(event.target.value)}
          hint="Enter the number of people you confirm took part. Count each person once." />
        <div className="organization-plot-preview">
          <PlotArt volunteerCount={previewCount} field={project.field} />
          <p className="organization-garden-caption">{volunteerLabel(previewCount)}</p>
        </div>
        <Field label="What did the group accomplish?" name="outcome" as="textarea" rows={3}
          maxLength={360} required defaultValue={plot?.outcome ?? ''} />
        {nextListings.length > 0 && <Field label="Next opportunity" name="nextProjectId" as="select" optional defaultValue={nextId}>
          <option value="">Choose an open listing</option>
          {nextListings.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
        </Field>}
        {plot ? <Checkbox label="Show this plot in the public garden" name="visible" defaultChecked={plot.visible} />
          : <Checkbox label="This event met its goal" name="metGoal" required />}
        <ErrorNotice error={error} />
        <div className="form-actions">
          <Button type="submit">{pending ? 'Saving…' : plot ? 'Save changes' : 'Publish plot'}</Button>
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}

function GardenPlotList({ project, projects }) {
  const path = `/mine/projects/${encodeURIComponent(project.id)}/garden-plots`;
  const load = useLoad(path);
  const [updated, setUpdated] = useState(null);
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState(null);
  const trigger = useRef(null);
  const status = useRef(null);
  useEffect(() => { if (message) status.current?.focus({ preventScroll: true }); }, [message]);

  if (!load.data) return <LoadState state={load} />;
  const plots = updated ?? load.data.plots;

  function start(event, plot = null) {
    trigger.current = event.currentTarget;
    setMessage(null);
    setEditing({ plot });
  }

  function finish(plot) {
    const next = [plot, ...plots.filter(({ id }) => id !== plot.id)]
      .sort((a, b) => (b.eventDate + b.startTime).localeCompare(a.eventDate + a.startTime));
    setUpdated(next);
    setEditing(null);
    setMessage(plot.visible ? 'Plot is public.' : 'Plot is hidden.');
  }

  function cancel() {
    setEditing(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  function reload() {
    setUpdated(null);
    setMessage(null);
    load.reload();
  }

  return (
    <>
      <div className="form-actions">
        <Button disabled={Boolean(editing)} onClick={start}>Add completed event</Button>
        <Button variant="plain" disabled={Boolean(editing)} onClick={reload}>Refresh plots</Button>
        <Button variant="plain" href={`/profiles/${project.profile.slug}#organization-garden`}>View public garden</Button>
      </div>
      {message && <Notice ref={status} tabIndex={-1}>{message}</Notice>}
      {editing && <GardenPlotForm key={editing.plot?.id ?? 'new'} path={path} plot={editing.plot}
        project={project} projects={projects} onSaved={finish} onCancel={cancel} />}
      {plots.length > 0 && <ul className="organization-garden-records">
        {plots.map((plot) => (
          <li key={plot.id}>
            <div>
              <strong><EventDate eventDate={plot.eventDate} startTime={plot.startTime} /></strong>
              <p className="organization-garden-caption">{volunteerLabel(plot.volunteerCount)} · {plot.visible ? 'Public' : 'Hidden'}</p>
              <p>{plot.outcome}</p>
            </div>
            <Button variant="outline" disabled={Boolean(editing)} onClick={(event) => start(event, plot)}>Edit plot</Button>
          </li>
        ))}
      </ul>}
    </>
  );
}

export function ManageGardenPlots({ project, projects }) {
  const [started, setStarted] = useState(false);
  return (
    <details className="manage-garden-plots" onToggle={(event) => { if (event.currentTarget.open) setStarted(true); }}>
      <summary>Garden plots</summary>
      {started && <GardenPlotList project={project} projects={projects} />}
    </details>
  );
}
