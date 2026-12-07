import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { listingImageLimit, listingImageTypes } from '../shared/listing-image.js';
import { greetingDurationMs, greetingVideoLimit } from '../shared/venues.js';
import { Button, Field } from './components/controls.jsx';
import { GreeterMedia } from './components/venue-media.jsx';
import { ErrorNotice } from './ui.jsx';
import { useMediaUrl } from './venue-editor.jsx';

function stopCamera(session) {
  clearTimeout(session.timer);
  if (session.recorder?.state === 'recording') session.recorder.stop();
  session.stream?.getTracks().forEach((track) => track.stop());
  if (session.preview) session.preview.srcObject = null;
}

export function GreetingCapture({ saved, greeting, hostName, onChange, onBusy }) {
  const capture = useRef(null);
  const liveVideo = useRef(null);
  const [stage, setStage] = useState('');
  const [error, setError] = useState(null);
  const previewUrl = useMediaUrl(greeting?.blob);
  const preview = greeting && previewUrl
    ? { url: previewUrl, kind: greeting.kind, alt: `Photo of ${hostName}` } : saved;

  function changeStage(next) {
    setStage(next);
    onBusy(Boolean(next));
  }

  useEffect(() => () => {
    const session = capture.current;
    if (session) {
      capture.current = null;
      stopCamera(session);
    }
  }, []);

  function cancel() {
    if (!capture.current) return;
    const session = capture.current;
    capture.current = null;
    stopCamera(session);
    changeStage('');
  }

  async function record() {
    if (capture.current) return;
    setError(null);
    const session = { parts: [] };
    capture.current = session;
    changeStage('permission');
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error('This browser cannot record a greeting. Add a greeter photo.');
      }
      session.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 640 }, frameRate: { ideal: 20, max: 30 } },
        audio: true,
      });
      if (capture.current !== session) {
        stopCamera(session);
        return;
      }
      const detected = ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm']
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(session.stream, {
        ...(detected && { mimeType: detected }), videoBitsPerSecond: 440000, audioBitsPerSecond: 64000,
      });
      session.recorder = recorder;
      session.preview = liveVideo.current;
      session.preview.srcObject = session.stream;
      recorder.ondataavailable = (event) => { if (event.data.size) session.parts.push(event.data); };
      recorder.onerror = () => {
        if (capture.current !== session) return;
        cancel();
        setError('The recording failed. Try again or add a greeter photo.');
      };
      recorder.onstop = () => {
        stopCamera(session);
        if (capture.current !== session) return;
        capture.current = null;
        changeStage('');
        const contentType = (recorder.mimeType || session.parts[0]?.type || '').split(';')[0];
        const blob = new Blob(session.parts, { type: contentType });
        if (!blob.size || blob.size > greetingVideoLimit || !['video/mp4', 'video/webm'].includes(contentType)) {
          setError('The recording could not be saved. Try a shorter clip or use a photo.');
        } else onChange({ kind: 'video', blob });
      };
      recorder.start();
      changeStage('recording');
      session.timer = setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, greetingDurationMs);
    } catch (failure) {
      if (capture.current !== session) return;
      cancel();
      setError(failure.name === 'NotAllowedError' ? 'Camera or microphone access was denied. Add a greeter photo.'
        : failure.message || 'Camera access failed. Add a greeter photo.');
    }
  }

  function choosePhoto(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!file) return;
    if (!listingImageTypes.includes(file.type) || !file.size || file.size > listingImageLimit) {
      input.value = '';
      setError('Choose a JPEG, PNG, or WebP photo up to 2 MB.');
      return;
    }
    setError(null);
    onChange({ kind: 'photo', blob: file });
  }

  return <div className="quick-face">
    {preview && <GreeterMedia media={preview} hostName={greeting ? hostName : saved.hostName} />}
    <video className="greeter-clip" ref={liveVideo} hidden={stage !== 'recording'} muted autoPlay playsInline aria-label="Camera preview" />
    {stage && <p role="status">{stage === 'permission' ? 'Waiting for camera access…' : 'Recording. Stops after 10 seconds.'}</p>}
    <div className="form-actions">
      {!stage && <Button variant="outline" onClick={record}><Camera size={17} aria-hidden="true" /> Record greeting</Button>}
      {stage === 'recording' && <Button variant="outline" onClick={() => {
        const recorder = capture.current?.recorder;
        if (recorder?.state === 'recording') recorder.stop();
      }}>Stop recording</Button>}
      {stage && <Button variant="plain" onClick={cancel}>Cancel recording</Button>}
      {!stage && saved && <Button variant="outline" aria-pressed={!greeting} onClick={() => {
        onChange(null);
        setError(null);
      }}>Use saved greeting</Button>}
    </div>
    {!stage && <Field label="Greeter photo" type="file" accept={listingImageTypes.join(',')} capture="user" onChange={choosePhoto} />}
    <ErrorNotice error={error} />
  </div>;
}
