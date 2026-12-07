import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { signInLink } from './auth.jsx';
import { Button, Field, Notice } from './components/controls.jsx';
import { useApi } from './http.js';
import { dateLabel, ErrorNotice, LoadState, useLoad } from './ui.jsx';
import './service-feedback.css';

const experienceLabels = {
  helped: 'I helped with this opportunity.',
  planned: 'I agreed to help, but the work did not take place.',
};

function NoteForm({ path, label, hint, button, onSaved, children, name = 'note',
  limit = 600, optional = false, newReport = false }) {
  const api = useApi();
  const submitting = useRef(false);
  const attempt = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    if (newReport) {
      if (attempt.current?.note !== body.note) {
        attempt.current = { note: body.note, requestId: crypto.randomUUID() };
      }
      body.requestId = attempt.current.requestId;
    }
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await api(path, { method: 'POST', body });
      form.reset();
      attempt.current = null;
      onSaved(result);
    } catch (failure) {
      setError(failure);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <form className="stack-form" onSubmit={submit}>
      <fieldset disabled={pending}>
        {children}
        <Field label={label} name={name} as="textarea" rows={3} maxLength={limit} hint={hint}
          optional={optional} required={!optional} />
        <ErrorNotice error={error} />
        <div className="form-actions">
          <Button type="submit" disabled={pending}>{pending ? 'Saving…' : button}</Button>
        </div>
      </fieldset>
    </form>
  );
}

function SavedNotice({ children }) {
  const notice = useRef(null);
  useEffect(() => { notice.current?.focus({ preventScroll: true }); }, []);
  return <Notice ref={notice} tabIndex={-1}>{children}</Notice>;
}

function Note({ title, note, date, detail }) {
  return (
    <div className="feedback-note">
      <p><strong>{title}</strong> <time dateTime={date}>{dateLabel(date.slice(0, 10))}</time></p>
      {detail && <p>{detail}</p>}
      <p className="feedback-text">{note}</p>
    </div>
  );
}

function ExperienceFeedback({ feedback, project, path }) {
  const [saved, setSaved] = useState(null);
  const current = saved ?? feedback;
  const organizerName = project.organization;

  if (current?.volunteer) {
    return (
      <div className="feedback-block">
        {saved && <SavedNotice>Feedback sent to {organizerName}.</SavedNotice>}
        <Note title={`Your feedback for ${organizerName}`} note={current.volunteer.note} date={current.volunteer.sentAt}
          detail={experienceLabels[current.volunteer.experience]} />
        {current.organizer && <Note title={`Feedback from ${organizerName}`}
          note={current.organizer.note} date={current.organizer.sentAt} />}
      </div>
    );
  }

  return (
    <div className="feedback-block">
      {current?.organizer && <Note title={`Feedback from ${organizerName}`}
        note={current.organizer.note} date={current.organizer.sentAt} />}
      <details className="feedback-disclosure">
        <summary>Share feedback with the organizer</summary>
        <p>Only you and the account that manages this listing for {organizerName} can read your feedback. They see your account name.</p>
        <NoteForm path={path} onSaved={({ feedback: next }) => setSaved(next)} button="Send private feedback"
          label="Your experience" hint="Did the task match the listing? Did you have what you needed?">
          <Field as="select" label="How did you take part?" name="experience" required defaultValue="">
            <option value="" disabled>Choose one</option>
            {Object.entries(experienceLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </Field>
        </NoteForm>
      </details>
    </div>
  );
}

function ConcernReports({ concerns, path }) {
  const [sent, setSent] = useState([]);
  const reported = [...sent, ...concerns.filter(({ id }) => sent.every((concern) => concern.id !== id))];

  return (
    <details className="feedback-disclosure" id="report-concern">
      <summary>Report a concern to Public Horses</summary>
      <p>Only you and independent Public Horses stewards can read your report. They see your account name.</p>
      <p>Check here for a reply after a steward reviews your report.</p>
      {sent.length > 0 && <SavedNotice key={sent[0].id}>Concern saved privately.</SavedNotice>}
      <NoteForm path={path} label="What happened?" hint="Share only the details the steward needs."
        button="Send concern" limit={1200} newReport
        onSaved={({ concern }) => setSent((previous) => [concern, ...previous.filter(({ id }) => id !== concern.id)])} />
      {reported.length > 0 && (
        <ul className="feedback-list" aria-label="Your concerns">
          {reported.map((concern) => (
            <li key={concern.id}>
              <Note title={concern.reviewedAt ? 'Reviewed' : 'Waiting for review'} note={concern.note} date={concern.sentAt} />
              {concern.reply && <Note title="Reply from Public Horses" note={concern.reply} date={concern.reviewedAt} />}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

function MemberOpportunityFeedback({ project }) {
  const base = `/projects/${encodeURIComponent(project.slug)}`;
  const path = base + '/feedback';
  const load = useLoad(path);
  if (!load.data) return <LoadState state={load} />;

  return (
    <>
      {load.data.canLeaveFeedback && <ExperienceFeedback project={project} path={path} feedback={load.data.feedback} />}
      <ConcernReports concerns={load.data.concerns} path={base + '/concerns'} />
    </>
  );
}

export function OpportunityFeedback({ project, user, sessionReady }) {
  const { t } = useTranslation();
  if (project.demo) return null;
  return (
    <section className="workspace-panel opportunity-feedback" aria-labelledby="opportunity-feedback-title">
      <h2 id="opportunity-feedback-title">{t('feedback.heading')}</h2>
      {user ? <MemberOpportunityFeedback key={user.id} project={project} />
        : sessionReady ? <Button variant="outline" href={signInLink('/projects/' + project.slug)}>{t('feedback.signIn')}</Button>
          : <p className="loading" role="status">{t('site.checkSession')}</p>}
    </section>
  );
}

function OrganizerFeedbackCard({ exchange }) {
  const [sent, setSent] = useState(null);
  const current = sent ?? exchange;
  return (
    <li className="feedback-list-item">
      <h3>{current.volunteerName}</h3>
      <p><a className="feedback-project-link" href={`/projects/${current.projectSlug}`}>{current.projectTitle}</a></p>
      {current.volunteer && <Note title="Feedback from the volunteer" note={current.volunteer.note} date={current.volunteer.sentAt}
        detail={experienceLabels[current.volunteer.experience]} />}
      {sent && <SavedNotice>Feedback sent to {current.volunteerName}.</SavedNotice>}
      {current.organizer ? <Note title="Your feedback" note={current.organizer.note} date={current.organizer.sentAt} /> : (
        <details className="feedback-disclosure">
          <summary>Send feedback to {current.volunteerName}</summary>
          <p>Only you and {current.volunteerName} can read this note.</p>
          <NoteForm path={`/mine/service-feedback/${encodeURIComponent(current.id)}`} onSaved={({ exchange: next }) => setSent(next)}
            label="Feedback for the volunteer" hint="Share what helped or what would make the next shift easier."
            button="Send private feedback" />
        </details>
      )}
    </li>
  );
}

export function OrganizerFeedback() {
  const load = useLoad('/mine/service-feedback');
  return (
    <section className="workspace-panel" aria-labelledby="organizer-feedback-title">
      <div className="feedback-heading">
        <h2 id="organizer-feedback-title">Private feedback</h2>
        <Button variant="plain" onClick={load.reload}>Refresh feedback</Button>
      </div>
      {!load.data ? <LoadState state={load} /> : load.data.exchanges.length ? (
        <ul className="feedback-list">
          {load.data.exchanges.map((exchange) => <OrganizerFeedbackCard key={exchange.id} exchange={exchange} />)}
        </ul>
      ) : <p className="feedback-muted">Feedback will appear here when a volunteer shares their experience or asks you to confirm service.</p>}
    </section>
  );
}

function StewardConcernCard({ concern }) {
  const [saved, setSaved] = useState(null);
  const current = saved ?? concern;
  return (
    <li className="record-card feedback-list-item">
      <h2>{current.projectTitle}</h2>
      <Note title={`Report from ${current.reporterName}`} note={current.note} date={current.sentAt} />
      {saved && <SavedNotice>Review saved.</SavedNotice>}
      {current.reviewedAt ? (
        current.reply ? <Note title="Reply to the reporter" note={current.reply} date={current.reviewedAt} />
          : <p className="feedback-muted">Reviewed</p>
      ) : <NoteForm path={`/concerns/${encodeURIComponent(current.id)}/review`}
        onSaved={({ concern: next }) => setSaved(next)} label="Reply to the reporter" name="reply"
        hint="Only the reporter and independent Public Horses stewards can see this reply."
        button="Mark reviewed" optional />}
    </li>
  );
}

function StewardConcerns() {
  const load = useLoad('/concerns');
  return (
    <div className="workspace-page container">
      <div className="workspace-title">
        <div><h1>Service concerns</h1><p>Review a report and reply privately to the person who sent it.</p></div>
        <Button variant="outline" onClick={load.reload}>Refresh reports</Button>
      </div>
      {!load.data ? <LoadState state={load} /> : load.data.concerns.length ? (
        <ul className="feedback-list record-list">
          {load.data.concerns.map((concern) => <StewardConcernCard key={concern.id} concern={concern} />)}
        </ul>
      ) : <p className="feedback-muted">No reports to review.</p>}
    </div>
  );
}

export function ConcernDesk({ user, sessionReady }) {
  if (!sessionReady) return <p className="loading container" role="status">Checking your session…</p>;
  if (user?.concernSteward) return <StewardConcerns key={user.id} />;
  return (
    <div className="page-panel container">
      <h1>Service concerns</h1>
      {user ? <p>Only Public Horses stewards can open this page.</p>
        : <Button href={signInLink('/concerns')}>Sign in to review concerns</Button>}
    </div>
  );
}
