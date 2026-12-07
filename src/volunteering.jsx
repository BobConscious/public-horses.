import { useTranslation } from 'react-i18next';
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
import { formError } from './i18n.js';
import { ErrorNotice, LoadState, dateLabel, fieldName, kindName, useLoad } from './ui.jsx';
import './volunteering.css';

function VolunteerProfileEditor({ profile, onSaved, onCancel }) {
  const { t } = useTranslation();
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
      <h2 id="volunteer-profile-heading">{t('volunteer.profile')}</h2>
      <p>{t('volunteer.privacy')}</p>
      <fieldset disabled={pending}>
        <legend>{t('volunteer.how')}</legend>
        <div className="volunteer-options">
          {supportKinds.map(({ id }) => <Checkbox key={id} label={kindName(id)} name="types" value={id}
            defaultChecked={profile?.types.includes(id)} />)}
        </div>
      </fieldset>
      <div className="form-columns">
        <Field label={t('volunteer.where')} as="select" name="mode" disabled={pending} value={mode}
          onChange={(event) => setMode(event.target.value)}>
          <option value="">{t('catalog.anywhere')}</option>
          {serviceModes.map(({ id }) => <option key={id} value={id}>{t('mode.' + id)}</option>)}
        </Field>
        <Field label={t('volunteer.maximum')} optional type="number" name="maxMinutes" disabled={pending}
          min={1} defaultValue={profile?.maxMinutes ?? undefined}
          hint={t('volunteer.limitHint')} />
      </div>
      {mode === 'local' && <PlacePicker value={place} onChange={setPlace} disabled={pending} optional={false}
        label={t('volunteer.city')} hint={t('volunteer.cityHint')} />}
      <fieldset disabled={pending}>
        <legend>{t('volunteer.interests')} <span className="optional">{t('form.optional')}</span></legend>
        <div className="volunteer-options">
          {fields.map(({ id }) => <Checkbox key={id} label={fieldName(id)} name="fields" value={id}
            defaultChecked={profile?.fields.includes(id)} />)}
        </div>
      </fieldset>
      <div className="form-columns">
        <Field label={t('volunteer.availability')} optional name="availability" disabled={pending} maxLength={200}
          defaultValue={profile?.availability} placeholder={t('volunteer.availabilityExample')} />
        <Field label={t('volunteer.skills')} optional name="skills" disabled={pending} maxLength={280}
          defaultValue={profile?.skills} placeholder={t('volunteer.skillsExample')} />
      </div>
      <ErrorNotice error={error} />
      <div className="form-actions">
        <Button type="submit" disabled={pending}>{pending ? t('action.saving') : t('volunteer.saveFind')}</Button>
        {onCancel && <Button variant="plain" disabled={pending} onClick={onCancel}>{t('action.cancel')}</Button>}
      </div>
    </form>
  );
}

function HoursReceipt({ offer }) {
  const { t, i18n } = useTranslation();
  const { shift } = offer;
  const language = i18n.resolvedLanguage;
  const duration = serviceTime(shift.verifiedMinutes, language);
  function download() {
    downloadShiftText(offer.projectSlug, 'service-hours', [
      t('shift.receiptHeading'),
      offer.projectTitle,
      offer.name,
      shift.organizer,
      shift.location,
      shiftWindow(shift, language),
      t('shift.receiptTime', { duration, minutes: shift.verifiedMinutes }),
      t('shift.receiptUpdated', { date: dateLabel(shift.recordedAt.slice(0, 10)) }),
      new URL(`/projects/${encodeURIComponent(offer.projectSlug)}`, window.location.origin).href,
    ]);
  }
  return <div className="shift-receipt">
    <p><strong>{t('shift.verified', { duration })}</strong> · {shift.organizer}</p>
    <Button variant="outline" onClick={download}>{t('shift.hoursReceipt')}</Button>
  </div>;
}

function SentOffers({ offers, onWithdraw }) {
  const { t, i18n } = useTranslation();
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
      <h2 id="sent-offers-heading">{t('volunteer.offers')}</h2>
      {offers.length ? <ul className="volunteer-offer-list">
        {offers.map((offer) => <li key={offer.id}>
          <div><a href={`/projects/${encodeURIComponent(offer.projectSlug)}`}>{offer.projectTitle}</a>
            {offer.shift ? <>
              <p>{shiftWindow(offer.shift, i18n.resolvedLanguage)}</p>
              <ShiftStatus status={offer.shift.status} />
              {offer.shift.status === 'attended' && <HoursReceipt offer={offer} />}
            </> : <p>{kindName(offer.type)} · {dateLabel(offer.createdAt.slice(0, 10))}</p>}
          </div>
          {confirm === offer.id ? <div className="form-actions">
            <Button onClick={withdraw} disabled={pending}>{pending ? t('volunteer.withdrawing') : t('volunteer.confirmWithdrawal')}</Button>
            <Button variant="plain" disabled={pending} onClick={() => setConfirm(null)}>{t('action.cancel')}</Button>
          </div> : (!offer.shift || offer.shift.canWithdraw) &&
            <Button variant="outline" disabled={pending} onClick={() => setConfirm(offer.id)}>{t('volunteer.withdraw')}</Button>}
        </li>)}
      </ul> : <p>{t('volunteer.noOffers')}</p>}
      <ErrorNotice error={error} />
    </section>
  );
}

function VolunteerMatches({ profile, opportunities, onEdit }) {
  const { t } = useTranslation();
  const matches = opportunities.data ? matchOpportunities(opportunities.data.projects, profile) : [];
  return (
    <section className="volunteer-matches" aria-labelledby="matches-heading">
      <div className="volunteer-section-heading">
        <h2 id="matches-heading">{t('volunteer.matches')}</h2>
        <Button variant="outline" onClick={onEdit}>{t('volunteer.edit')}</Button>
      </div>
      <p>{t('volunteer.check')}</p>
      {!opportunities.data ? <LoadState state={opportunities} /> : matches.length ? (
        <div className="project-cards">
          {matches.map(({ project, reasons }) => <ProjectCard key={project.id} project={project} heading="h3" matchReasons={reasons} />)}
        </div>
      ) : <p className="notice">{t('volunteer.noneMatch')}</p>}
    </section>
  );
}

export function VolunteerPage({ user, sessionReady }) {
  const { t } = useTranslation();
  const account = useLoad(user ? '/mine/volunteer' : null);
  const opportunities = useLoad(user ? '/projects' : null);
  const [savedProfile, setSavedProfile] = useState(null);
  const [editing, setEditing] = useState(false);
  const [withdrawn, setWithdrawn] = useState([]);
  const profile = savedProfile ?? account.data?.profile;

  return (
    <div className="page-panel volunteer-page container">
      <h1>{t('about.help')}</h1>
      <p>{t('volunteer.intro')}</p>
      {!sessionReady ? <p role="status">{t('site.checkSession')}</p> : !user ? (
        <div className="form-actions">
          <Button href={signInLink('/volunteer')}>{t('volunteer.signIn')}</Button>
          <Button href="/#projects" variant="outline">{t('board.browse')}</Button>
        </div>
      ) : !account.data ? <LoadState state={account} /> : (
        <>
          {editing || !profile ? <VolunteerProfileEditor profile={profile} onCancel={profile ? () => setEditing(false) : null}
            onSaved={(saved) => { setSavedProfile(saved); setEditing(false); }} /> : (
            <VolunteerMatches profile={profile} opportunities={opportunities} onEdit={() => setEditing(true)} />
          )}
          <SentOffers offers={account.data.offers.filter(({ id }) => !withdrawn.includes(id))}
            onWithdraw={(id) => setWithdrawn((ids) => [...ids, id])} />
          <Button href="/#projects" variant="outline">{t('board.all')}</Button>
        </>
      )}
    </div>
  );
}

function OfferForm({ project, type, user, shiftAccount, onSent }) {
  const { t } = useTranslation();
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
    const problem = formError(event.currentTarget);
    if (problem) {
      setError(problem);
      return;
    }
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
  if (!project.shift && (sent || alreadySent)) return <Notice>{t('offer.sent')} <a href="/volunteer#sent-offers-heading">{t('offer.view')}</a></Notice>;
  if (!account.data) return <LoadState state={account} />;
  const { profile } = account.data;
  return (
    <form className="stack-form volunteer-response-form" aria-label={t(project.shift ? 'shift.request' : 'detail.offer.' + type)}
      onSubmit={send} noValidate>
      <p>{t(project.shift ? 'shift.shareDetails' : 'offer.shareDetails', { organizer: project.profile.name })}</p>
      <div className="form-columns">
        <Field label={t('offer.name')} required name="name" maxLength={80} defaultValue={user.name} disabled={pending} />
        <Field label={t('offer.replyEmail')} required type="email" name="email" maxLength={254} defaultValue={user.email} disabled={pending} />
      </div>
      {!project.shift && <Field label={t('offer.when')} required name="availability" maxLength={200}
        defaultValue={profile?.availability} disabled={pending} hint={t('offer.whenHint')} />}
      <Field label={t('offer.message')} optional as="textarea" name="note" rows={3} maxLength={500} disabled={pending}
        defaultValue={type === 'skills' ? profile?.skills : undefined} hint={t('offer.messageHint')} />
      <ErrorNotice error={error} />
      <div className="form-actions"><Button type="submit" disabled={pending}>
        {pending ? t('offer.sending') : project.shift ? t('shift.send') : t('offer.send')}
      </Button></div>
    </form>
  );
}

export function OfferResponse({ project, type, user, sessionReady }) {
  const { t } = useTranslation();
  const id = `${type}-offer`;
  const [expanded, setExpanded] = useState(() => window.location.hash === `#${id}`);
  const panel = useRef(null);
  const label = t('detail.offer.' + type);

  useEffect(() => {
    if (window.location.hash === `#${id}`) panel.current?.scrollIntoView();
  }, [id, sessionReady]);

  if (!sessionReady) return <p className="field-hint" role="status">{t('site.checkSession')}</p>;
  return (
    <div className="volunteer-response" id={id} ref={panel}>
      {user ? <>
        <Button aria-expanded={expanded} aria-controls={`${id}-form`} onClick={() => setExpanded(!expanded)}>
          {expanded ? t('offer.hide') : label}
        </Button>
        <div id={`${id}-form`} hidden={!expanded}>{expanded && <OfferForm project={project} type={type} user={user} />}</div>
      </> : <Button href={signInLink(`/projects/${project.slug}#${id}`)}>{label}</Button>}
    </div>
  );
}

export function ShiftResponse({ project, user, sessionReady }) {
  const { t } = useTranslation();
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
    {!user ? <Button href={signInLink(`/projects/${encodeURIComponent(project.slug)}#shift-request`)}>{t('shift.request')}</Button>
      : !account.data ? <LoadState state={account} />
      : offer ? <div className="shift-response-state">
        <div role="status">
          <ShiftStatus status={offer.shift.status} />
          {offer.shift.status === 'pending' && <p>{t('shift.reviewRequest')}</p>}
        </div>
        {offer.shift.status === 'attended' && <HoursReceipt offer={offer} />}
      </div> : project.open && type && <>
        <Button aria-expanded={expanded} aria-controls="shift-offer-form" onClick={() => setExpanded(!expanded)}>
          {expanded ? t('shift.hide') : t('shift.request')}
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
