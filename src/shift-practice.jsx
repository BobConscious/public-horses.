import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Pause, Play } from 'lucide-react';
import { shiftPracticeAudio } from '../shared/practice.js';
import { shiftWindow } from '../shared/shifts.js';
import { Button, Notice } from './components/controls.jsx';
import { ShiftStatus } from './components/shift-details.jsx';
import { useApi } from './http.js';
import { ErrorNotice, useLoad } from './ui.jsx';
import './shift-practice.css';

function PracticePlayer({ kind, visible }) {
  const clip = shiftPracticeAudio[kind];
  const audio = useRef(null);
  const [opened, setOpened] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const show = visible || opened && !finished;
  useEffect(() => {
    const player = audio.current;
    return () => { if (player && !player.paused) player.pause(); };
  }, [show]);
  if (!show) return null;

  async function toggle() {
    const player = audio.current;
    setOpened(true);
    if (!player.paused) {
      player.pause();
      return;
    }
    try {
      await player.play();
      setFinished(false);
      setUnavailable(false);
    } catch (failure) {
      if (failure.name !== 'AbortError') setUnavailable(true);
    }
  }

  return <div className="shift-practice-player">
    <audio ref={audio} src={clip.url} preload="none"
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => {
        setPlaying(false);
        setFinished(true);
        if (!visible) setOpened(false);
      }} />
    <Button variant="outline" aria-pressed={playing} onClick={toggle}>
      {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
      {playing ? `Pause ${kind === 'arrival' ? 'arrival breath' : 'release'}` : clip.title}
    </Button>
    {opened && <details className="shift-practice-transcript" open={unavailable || undefined}>
      <summary>Read the {kind === 'arrival' ? 'arrival breath' : 'release'}</summary>
      {clip.lines.map(([offset, line]) => <p key={offset}>{line}</p>)}
    </details>}
    {unavailable && <p className="field-hint" role="status">Audio could not play. The transcript is open.</p>}
  </div>;
}

export function ShiftBookends({ pass, refresh }) {
  const api = useApi();
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const { arrival, release } = pass.bookends ?? {};

  async function dismiss() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/shifts/${encodeURIComponent(pass.id)}/release`, { method: 'PUT' });
      setDismissed(true);
      refresh();
    } catch (failure) {
      setError(failure);
      if (failure.status === 409) refresh();
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PracticePlayer kind="arrival" visible={arrival} />
    {release && !dismissed && <section className="shift-release" aria-label="After the shift">
      <p>{shiftPracticeAudio.release.lines[0][1]}</p>
      <div className="shift-release-actions">
        <PracticePlayer kind="release" visible />
        <Button variant="plain" disabled={busy} onClick={dismiss}>{busy ? 'Saving…' : 'Done'}</Button>
      </div>
      <ErrorNotice error={error} />
    </section>}
  </>;
}

function ServeShift({ pass, refresh }) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const path = `/shifts#shift-${encodeURIComponent(pass.id)}`;
  async function arrive() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/shifts/${encodeURIComponent(pass.id)}/arrival`, { method: 'PUT' });
      refresh();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return <section className="serve-shift" aria-label="Your active shift">
    <div className="serve-shift-heading">
      <div>
        <h2><a href={path}>{pass.projectTitle}</a></h2>
        <p>{pass.organizer} · {shiftWindow(pass.shift)}</p>
      </div>
      <ShiftStatus status={pass.status} />
    </div>
    {pass.status === 'confirmed' && pass.arrived && <Notice>The organizer has your arrival.</Notice>}
    <ShiftBookends pass={pass} refresh={refresh} />
    <div className="form-actions">
      {pass.canArrive && <Button disabled={busy} onClick={arrive}>I’m here</Button>}
      <Button variant="plain" href={path}>{pass.status === 'attended' ? 'Open hours receipt' : 'Open shift pass'}
        <ArrowRight size={16} aria-hidden="true" />
      </Button>
    </div>
    <ErrorNotice error={error} />
  </section>;
}

export function ActiveShiftCard({ attendee }) {
  const load = useLoad(attendee ? '/shifts/active' : null, { pollMs: 2500 });
  const pass = attendee && load.data?.pass;
  return pass ? <ServeShift key={pass.id} pass={pass} refresh={load.refresh} /> : null;
}
