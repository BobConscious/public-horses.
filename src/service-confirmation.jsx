import { useEffect, useRef, useState } from 'react';
import { Button, Field, Notice } from './components/controls.jsx';
import { SeedPhotoEditor } from './garden-photos.jsx';
import { useApi } from './http.js';
import { dateLabel, ErrorNotice, kindName, LoadState, useLoad } from './ui.jsx';
import './service-confirmation.css';

const confirmationLabels = {
  pending: 'Waiting for the organizer',
  confirmed: 'Organizer confirmed',
  unable: 'Organizer was unable to confirm',
};

export function ServiceConfirmation({ seed, onUpdate }) {
  const api = useApi();
  const sending = useRef(false);
  const focusResult = useRef(false);
  const result = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const confirmation = seed.confirmation;

  useEffect(() => {
    if (confirmation && focusResult.current) {
      focusResult.current = false;
      result.current?.focus({ preventScroll: true });
    }
  }, [confirmation]);

  async function send(event) {
    event.preventDefault();
    if (sending.current) return;
    const note = new FormData(event.currentTarget).get('note');
    sending.current = true;
    setPending(true);
    setError(null);
    try {
      const reply = await api(`/garden/${encodeURIComponent(seed.id)}/confirmation`, { method: 'POST', body: { note } });
      focusResult.current = true;
      onUpdate(reply.seed);
    } catch (failure) {
      setError(failure);
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  if (confirmation) return (
    <div className="service-confirmation" ref={result} tabIndex={-1}>
      <p className="service-confirmation-status" role="status">{confirmationLabels[confirmation.status]}</p>
      {confirmation.organizerNote && <p className="service-confirmation-note">{confirmation.organizerNote}</p>}
    </div>
  );
  if (!seed.canRequestConfirmation) return null;

  return (
    <details className="service-confirmation">
      <summary>Ask organizer to confirm</summary>
      <form className="stack-form" onSubmit={send}>
        <p>The organizer sees your account name, how you helped, and the note below. They can send you private feedback on this opportunity.</p>
        <p>If they confirm your service, they can share photos with you in your garden.</p>
        <p>Your garden stays private.</p>
        <Field label="Note for the organizer" name="note" as="textarea" required rows={3} maxLength={300} disabled={pending}
          hint="Say what you did and when you helped." />
        <ErrorNotice error={error} />
        <div className="form-actions">
          <Button type="submit" disabled={pending}>{pending ? 'Sending…' : 'Request confirmation'}</Button>
        </div>
      </form>
    </details>
  );
}

function ConfirmationRequest({ request, onAnswer }) {
  const api = useApi();
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  async function answer(event) {
    event.preventDefault();
    const status = event.nativeEvent.submitter?.value;
    if (submitting.current || !status) return;
    const note = new FormData(event.currentTarget).get('note');
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      await api(`/mine/service-confirmations/${encodeURIComponent(request.id)}`, { method: 'POST', body: { status, note } });
      onAnswer(request, status);
    } catch (failure) {
      setError(failure);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <li className="service-confirmation-request">
      <h3>{request.volunteerName}</h3>
      <p>{request.projectTitle} · {kindName(request.type)}</p>
      <p className="service-confirmation-note">{request.note}</p>
      <p className="service-confirmation-date">
        Requested <time dateTime={request.requestedAt}>{dateLabel(request.requestedAt.slice(0, 10))}</time>
      </p>
      <form className="stack-form" onSubmit={answer}>
        <Field label="Note for the volunteer" name="note" as="textarea" optional rows={2} maxLength={300} disabled={pending}
          hint="Tell them what their help made possible." />
        <ErrorNotice error={error} />
        <div className="form-actions">
          <Button type="submit" value="confirmed" disabled={pending}>Confirm service</Button>
          <Button type="submit" value="unable" variant="outline" disabled={pending}>Unable to confirm</Button>
        </div>
      </form>
    </li>
  );
}

export function OrganizerConfirmations() {
  const list = useLoad('/mine/service-confirmations');
  const heading = useRef(null);
  const [message, setMessage] = useState('');
  const [answers, setAnswers] = useState({});
  const [showConfirmed, setShowConfirmed] = useState(false);
  const requests = list.data?.requests.filter(({ id }) => !Object.hasOwn(answers, id));
  const confirmed = [
    ...Object.values(answers).filter(Boolean).reverse(),
    ...(list.data?.confirmed ?? []).filter(({ id }) => !Object.hasOwn(answers, id)),
  ];

  function answered(request, status) {
    const confirmed = status === 'confirmed';
    setAnswers((previous) => ({ ...previous, [request.id]: confirmed ? request : null }));
    setMessage(confirmed ? 'Service confirmed. You can now share photos below.' : 'Response saved.');
    if (confirmed) setShowConfirmed(true);
    heading.current?.focus({ preventScroll: true });
  }

  function refresh() {
    setAnswers({});
    setMessage('');
    list.reload();
  }

  return (
    <section className="workspace-panel service-confirmations" aria-labelledby="service-confirmations-title">
      <div className="service-confirmations-heading">
        <h2 id="service-confirmations-title" tabIndex={-1} ref={heading}>Service confirmations</h2>
        <Button variant="plain" onClick={refresh}>Refresh requests</Button>
      </div>
      <p>Confirm the work to add your verification to the volunteer’s seed.</p>
      {message && <Notice>{message}</Notice>}
      {!requests ? <LoadState state={list} /> : requests.length ? (
        <ul className="service-confirmation-requests">
          {requests.map((request) => <ConfirmationRequest key={request.id} request={request} onAnswer={answered} />)}
        </ul>
      ) : <p className="service-confirmation-date">No requests to review.</p>}
      {confirmed.length > 0 && (
        <details className="service-confirmed" open={showConfirmed}
          onToggle={(event) => setShowConfirmed(event.currentTarget.open)}>
          <summary>Confirmed service ({confirmed.length})</summary>
          <ul className="service-confirmation-requests">
            {confirmed.map((request) => (
              <li className="service-confirmation-request" key={request.id}>
                <h3>{request.volunteerName}</h3>
                <p>{request.projectTitle} · {kindName(request.type)}</p>
                <p className="service-confirmation-note">{request.note}</p>
                <p className="service-confirmation-date">
                  Requested <time dateTime={request.requestedAt}>{dateLabel(request.requestedAt.slice(0, 10))}</time>
                </p>
                <SeedPhotoEditor seedId={request.id} organizer />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
