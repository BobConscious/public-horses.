import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { Button, Field } from './components/controls.jsx';
import { ErrorNotice } from './ui.jsx';

export function ShiftDictation({ text, onText, onApply }) {
  const active = useRef(null);
  const press = useRef(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(null);
  const Recognizer = window.SpeechRecognition ?? window.webkitSpeechRecognition;

  useEffect(() => () => {
    const session = active.current;
    if (session) {
      active.current = null;
      clearTimeout(session.timer);
      session.recognizer.abort();
    }
  }, []);

  function start() {
    if (!Recognizer || active.current) return;
    setError(null);
    const recognizer = new Recognizer();
    const session = { recognizer, transcript: '', failed: false };
    active.current = session;
    recognizer.lang = 'en-US';
    recognizer.interimResults = true;
    recognizer.continuous = false;
    recognizer.onresult = (event) => {
      if (active.current !== session) return;
      session.transcript = Array.from(event.results, (result) => result[0].transcript.trim()).join(' ').slice(0, 600);
      onText(session.transcript);
    };
    recognizer.onerror = (event) => {
      if (active.current !== session || event.error === 'aborted') return;
      session.failed = true;
      setError(event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Microphone access was denied. Type the shift below.'
        : 'Speech recognition stopped. Type the shift or try again.');
    };
    recognizer.onend = () => {
      if (active.current !== session) return;
      active.current = null;
      clearTimeout(session.timer);
      setListening(false);
      if (!session.failed && session.transcript) onApply(session.transcript);
    };
    try {
      recognizer.start();
      setListening(true);
      session.timer = setTimeout(() => recognizer.stop(), 30000);
      return true;
    } catch {
      active.current = null;
      setError('Speech recognition is unavailable. Type the shift below.');
      return false;
    }
  }

  function stop() {
    active.current?.recognizer.stop();
  }

  function pointerDown(event) {
    if (!event.isPrimary || event.button !== 0) return;
    const wasListening = Boolean(active.current);
    press.current = { time: performance.now(), wasListening, started: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (!wasListening) press.current.started = start();
  }

  function pointerUp() {
    const held = press.current;
    if (!held) return;
    if (held.wasListening || performance.now() - held.time >= 255) stop();
  }

  function pointerCancel() {
    press.current = null;
    stop();
  }

  function keyboardClick(event) {
    if (event.detail === 0 || (press.current && !press.current.started && !press.current.wasListening)) {
      if (active.current && event.detail === 0) stop();
      else if (!active.current) start();
    }
    press.current = null;
  }

  return <div className="shift-dictation">
    {Recognizer && <>
      <p className="field-hint">Your browser may send audio to its speech service.</p>
      <Button className="quick-mic" onPointerDown={pointerDown} onPointerUp={pointerUp}
        onPointerCancel={pointerCancel} onClick={keyboardClick} aria-pressed={listening}>
        {listening ? <Square size={18} aria-hidden="true" /> : <Mic size={19} aria-hidden="true" />}
        {listening ? 'Stop listening' : 'Speak shift'}
      </Button>
      <p className="field-hint" role="status">{listening ? 'Listening…' : 'Hold to speak, or tap to start and stop.'}</p>
    </>}
    <Field label="Describe the shift" as="textarea" rows={2} maxLength={600} value={text}
      onChange={(event) => onText(event.target.value)} readOnly={listening}
      hint="Include the task, date, times, places, and gear."
      placeholder="Need four people Saturday from 9 to 10 AM to mulch the elderberry rows. Bring work gloves." />
    <Button variant="outline" disabled={!text.trim() || listening} onClick={() => onApply(text)}>Fill shift card</Button>
    <ErrorNotice error={error} />
  </div>;
}
