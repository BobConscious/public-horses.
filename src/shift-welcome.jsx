import { useEffect, useRef, useState } from 'react';
import { ArrowRight, MapPin, Sprout, Users } from 'lucide-react';
import { shiftStop, shiftWindow } from '../shared/shifts.js';
import { Button, Field, Notice } from './components/controls.jsx';
import { HoursReceipt, ShiftGreeter, ShiftStatus } from './components/shift-details.jsx';
import { TapCheckout } from './components/tap-checkout.jsx';
import { VenueArrival } from './components/venue-media.jsx';
import { ShiftBookends } from './shift-practice.jsx';
import { useApi } from './http.js';
import { ErrorNotice, LoadState, useLoad } from './ui.jsx';
import './shift-welcome.css';

const passLink = (id) => `/shifts#shift-${encodeURIComponent(id)}`;
const listingLink = (slug) => `/projects/${encodeURIComponent(slug)}`;

export function ShiftSignup({ project, user }) {
  const api = useApi();
  const [buddy] = useState(() => new URLSearchParams(window.location.search).get('buddy'));
  const [open, setOpen] = useState(Boolean(buddy) || window.location.hash === '#shift-request');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(null);
  const load = useLoad(`/shifts?project=${encodeURIComponent(project.slug)}`);
  const pass = load.data?.passes[0];
  const nameField = useRef(null);

  useEffect(() => {
    if (open && !pending) nameField.current?.focus();
  }, [open, pending]);

  async function join(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setFailure(null);
    const form = new FormData(event.currentTarget);
    try {
      if (!user) await api('/shifts/pass', { method: 'POST' });
      const { pass: joined } = await api(listingLink(project.slug) + '/shift/join', {
        method: 'POST',
        body: { name: form.get('name'), phone: form.get('phone'), ...(buddy && { buddy }) },
      });
      window.location.assign(passLink(joined.id));
    } catch (error) {
      setFailure(error);
      setPending(false);
    }
  }

  if (pass) return <div className="shift-response">
    <Button href={passLink(pass.id)}>Open your shift pass <ArrowRight size={16} aria-hidden="true" /></Button>
  </div>;
  if (!project.open) return null;

  return <div className="shift-response" id="shift-request">
    {!open ? <Button onClick={() => setOpen(true)} aria-controls="shift-join-form" aria-expanded={false}>I’ll help</Button>
      : <form id="shift-join-form" className="shift-join stack-form" aria-label="Request a place" onSubmit={join}>
        <h2>{buddy ? 'Join your buddy' : 'Request a place'}</h2>
        {buddy && <p>If the buddy hold is still open, you can request it here. The organizer confirms each person’s place.</p>}
        <div className="form-columns">
          <Field ref={nameField} label="Your name" name="name" required maxLength={80} autoComplete="name"
            defaultValue={user?.name} disabled={pending} />
          <Field label="Phone number" name="phone" type="tel" required maxLength={32} autoComplete="tel" disabled={pending} />
        </div>
        <p className="field-hint">Your organizer can see your name and phone. Return in this browser to open your shift pass.</p>
        <ErrorNotice error={failure} />
        <div className="form-actions">
          <Button type="submit" disabled={pending}>{pending ? 'Sending…' : 'Send request'}</Button>
          {buddy ? <Button variant="plain" href={listingLink(project.slug) + '#shift-request'}>Request a place on your own</Button>
            : <Button variant="plain" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>}
        </div>
      </form>}
  </div>;
}

function BuddyInvitation({ token, slug }) {
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = new URL(listingLink(slug), window.location.origin);
  link.searchParams.set('buddy', token);

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'Come volunteer with me', url: link.href });
      else {
        await navigator.clipboard.writeText(link.href);
        setCopied(true);
      }
    } catch (error) {
      if (error.name !== 'AbortError') setShow(true);
    }
  }
  return <div className="shift-buddy-link">
    <p>One extra place is held until signup closes. The organizer confirms each person’s place.</p>
    <Button variant="outline" onClick={share}>Share buddy link</Button>
    {copied && <p role="status">Buddy link copied.</p>}
    {show && <Field label="Buddy link" readOnly value={link.href} onFocus={(event) => event.target.select()} />}
  </div>;
}

function ShiftPassCard({ pass, refresh }) {
  const api = useApi();
  const path = `/shifts/${encodeURIComponent(pass.id)}`;
  const [pending, setPending] = useState(false);
  const [withdraw, setWithdraw] = useState(false);
  const [error, setError] = useState(null);
  const { welcome } = pass.shift;
  const pendingPlace = pass.status === 'pending';
  const attended = pass.status === 'attended';
  const activeCheckout = pass.checkout?.id;

  async function act(suffix, body, method = 'PUT') {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await api(path + suffix, { method, body });
      refresh();
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  return <article className="shift-pass" id={`shift-${pass.id}`}>
    <div>
      <ShiftStatus status={pass.status} />
      <h2><a href={listingLink(pass.projectSlug)}>{pass.projectTitle}</a></h2>
      <p className="field-hint">{pass.organizer} · {shiftWindow(pass.shift)}</p>
    </div>
    {pendingPlace && <p>Check this pass for confirmation from the organizer.</p>}
    {welcome && !attended && <div className="shift-pass-arrival">
      {pass.venue ? <VenueArrival venue={pass.venue} welcome={welcome} />
        : <p><MapPin size={18} aria-hidden="true" /> <strong>{welcome.entrance}</strong></p>}
      <p>You can leave at {shiftStop(pass.shift)}.</p>
      {pass.buddyName ? <p>Meet {pass.buddyName} at the entrance. {welcome.hostName} is your greeter if you need help.</p>
        : <ShiftGreeter project={{ shift: pass.shift, image: pass.greeterPhoto, venue: pass.venue }} />}
      {pass.arrived ? <Notice>The organizer has your arrival.</Notice>
        : pass.canArrive ? <Button onClick={() => act('/arrival', {})} disabled={pending}>I’m here</Button>
          : pass.status === 'confirmed' && <p className="field-hint">Check in here when you arrive. Check-in opens two hours before the shift.</p>}
    </div>}
    <ShiftBookends pass={pass} refresh={refresh} />
    {welcome && pass.canWithdraw && <div className="shift-pass-buddies">
      <h3><Users size={17} aria-hidden="true" /> Come with someone</h3>
      {pass.buddy?.claimed ? <p>Your buddy requested their place.</p>
        : pass.buddy ? <BuddyInvitation token={pass.buddy.token} slug={pass.projectSlug} /> : null}
      <div className="form-actions">
        {!pass.buddy && <Button variant="outline" onClick={() => act('/buddy', { reserve: true })} disabled={pending}>Bring a buddy</Button>}
        {pass.buddy && !pass.buddy.claimed && <Button variant="plain" onClick={() => act('/buddy', { reserve: false })}
          disabled={pending}>Release buddy place</Button>}
        {!pass.preference && <Button variant="outline" onClick={() => act('/pair', { preference: 'pair' })}
          disabled={pending}>Pair me up</Button>}
        {!pass.preference && pass.canWelcome && <Button variant="outline" onClick={() => act('/pair', { preference: 'welcome' })}
          disabled={pending}>I can welcome someone</Button>}
        {pass.preference && <Button variant="plain" onClick={() => act('/pair', { preference: '' })}
          disabled={pending}>Clear pairing request</Button>}
      </div>
      {pass.preference === 'pair' && !pass.buddyName && <p className="field-hint">We’ll look for a returning volunteer. Meet your greeter if a buddy is unavailable.</p>}
      {pass.preference === 'welcome' && !pass.buddyName && <p className="field-hint">We’ll show your buddy here if someone needs a welcome.</p>}
    </div>}
    {activeCheckout && <TapCheckout key={activeCheckout} checkout={pass.checkout}
      path={path + '/checkout/tap'} onRefresh={refresh} />}
    {attended && <>
      <HoursReceipt offer={{ ...pass, shift: { ...pass.shift, organizer: pass.organizer, location: pass.location,
        verifiedMinutes: pass.minutes, recordedAt: pass.recordedAt } }} />
      {pass.seedId && <div className="shift-seed-link">
        {pass.waterReminder && <Notice>Your seed is ready for water. Take 15 seconds to recall one moment or person you helped.</Notice>}
        <Button href={`/garden?seed=${encodeURIComponent(pass.seedId)}`} variant="outline">
          <Sprout size={17} aria-hidden="true" /> Go to your seed
        </Button>
      </div>}
    </>}
    {pass.canWithdraw && (withdraw ? <div className="form-actions">
      <Button variant="outline" onClick={() => act('', undefined, 'DELETE')} disabled={pending}>Confirm withdrawal</Button>
      <Button variant="plain" onClick={() => setWithdraw(false)} disabled={pending}>Keep my place</Button>
    </div> : <Button variant="plain" onClick={() => setWithdraw(true)} disabled={pending}>Withdraw request</Button>)}
    <ErrorNotice error={error} />
  </article>;
}

export function ShiftPassPage({ guest }) {
  const load = useLoad('/shifts', { pollMs: 2500 });
  const ready = Boolean(load.data);
  useEffect(() => {
    if (ready) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [ready]);

  return <div className="page-panel shift-pass-page container">
    <header>
      <h1>My shifts</h1>
      {guest && <p className="field-hint">Your shift passes are private to this browser.</p>}
    </header>
    {!ready ? <LoadState state={load} /> : load.data.passes.length
      ? <div className="shift-pass-list">
        {load.data.passes.map((pass) => <ShiftPassCard key={pass.id} pass={pass} refresh={load.refresh} />)}
        <ErrorNotice error={load.error} />
      </div>
      : <p>When you request a place, your shift pass appears here.</p>}
    <Button href="/#projects" variant="outline">Browse opportunities</Button>
  </div>;
}
