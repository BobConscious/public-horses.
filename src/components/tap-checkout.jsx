import { useEffect, useRef, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { Button, Notice } from './controls.jsx';
import { useApi } from '../http.js';
import { ErrorNotice } from '../ui.jsx';

function vector(reading) {
  const values = [reading?.x, reading?.y, reading?.z];
  return values.every(Number.isFinite) ? values : null;
}

export function TapCheckout({ checkout, path, host = false, onRefresh }) {
  const api = useApi();
  const capture = useRef(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => () => capture.current?.stop(), []);

  async function arm() {
    if (capture.current) return;
    setBusy(true);
    setError(null);
    const session = {
      active: true,
      stop() {
        session.active = false;
        session.cleanup?.();
        capture.current = null;
      },
    };
    capture.current = session;
    try {
      const motion = window.DeviceMotionEvent;
      if (!window.isSecureContext || !motion) throw new Error('Motion sensing is unavailable on this phone.');
      if (typeof motion.requestPermission === 'function' && await motion.requestPermission() !== 'granted') {
        throw new Error('Motion permission was declined.');
      }
      if (!session.active) return;
      let previous;
      let detectedReading = false;
      const detect = (event) => {
        const movement = vector(event.acceleration);
        const gravity = vector(event.accelerationIncludingGravity);
        const change = gravity && previous
          ? gravity.map((axis, index) => axis - previous[index]) : null;
        previous = gravity;
        if (movement || gravity) detectedReading = true;
        if (!((movement && Math.hypot(...movement) >= 3) || (change && Math.hypot(...change) >= 3.5))) return;
        session.stop();
        setStatus('Sending your tap…');
        api(path, { method: 'POST', body: { checkoutId: checkout.id } }).then(
          ({ checkout: result }) => setStatus(result.verified ? 'Service confirmed.' : 'Tap received. Waiting for the other phone.'),
          (failure) => { setError(failure); setStatus(''); },
        ).finally(() => {
          setBusy(false);
          onRefresh();
        });
      };
      window.addEventListener('devicemotion', detect);
      const timer = setTimeout(() => {
        session.stop();
        setBusy(false);
        setStatus('');
        setError(detectedReading ? 'No tap detected. You can try again.' : 'This browser did not provide motion readings.');
      }, 20000);
      session.cleanup = () => {
        clearTimeout(timer);
        window.removeEventListener('devicemotion', detect);
      };
      setStatus('Ready. Gently tap the phone cases together.');
    } catch (failure) {
      if (session.active) {
        session.stop();
        setStatus('');
        setError(failure);
        setBusy(false);
      }
    }
  }

  return <section className="shift-tap" aria-label="Tap phones checkout">
    <p><Smartphone size={17} aria-hidden="true" /> <strong>Tap phones</strong></p>
    <p>Open this checkout on both phones. Each person chooses <strong>Enable motion</strong>.</p>
    {checkout.needsRestart ? <Notice>{host ? 'This tap expired. Reopen Tap phones to try again.'
      : 'This tap expired. Ask the organizer to reopen Tap phones.'}</Notice>
      : checkout.sent ? <Notice>Tap received. Waiting for the other phone.</Notice>
        : <>
          <Button variant="outline" disabled={busy} onClick={arm}>Enable motion</Button>
          {status && <p role="status">{status}</p>}
        </>}
    <ErrorNotice error={error} />
    <p className="field-hint">{host ? 'You can also confirm service from the roster.' : 'Your organizer can also confirm service from the roster.'}</p>
  </section>;
}
