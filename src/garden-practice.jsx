import { useEffect, useId, useRef, useState } from 'react';
import { practiceQualities } from '../shared/practice.js';
import { Button } from './components/controls.jsx';
import { WateringPhotos } from './garden-photos.jsx';
import { ErrorNotice } from './ui.jsx';

function QualityChoices({ quality, onChoose, disabled }) {
  const name = useId();
  return <fieldset className="garden-quality" disabled={disabled}>
    <legend>Quality to cultivate</legend>
    <div className="garden-quality-choices">
      {Object.entries(practiceQualities).map(([id, { label }]) => <label key={id} data-selected={quality === id}>
        <input name={name} type="radio" checked={quality === id} onChange={() => onChoose(id)} /> {label}
      </label>)}
    </div>
  </fieldset>;
}

function PracticeDialog({ title, busy, onClose, children }) {
  const dialog = useRef(null);
  const heading = useRef(null);
  const id = useId();
  useEffect(() => {
    const panel = dialog.current;
    panel.showModal();
    heading.current?.focus();
    return () => panel.close();
  }, []);

  return <dialog ref={dialog} className="garden-watering" aria-labelledby={id} onCancel={(event) => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <h2 id={id} ref={heading} tabIndex={-1}>{title}</h2>
    {children}
  </dialog>;
}

export function PlantQuality({ title, busy, onClose, onPlant }) {
  const [quality, setQuality] = useState('');
  const [error, setError] = useState('');
  return <PracticeDialog title="What do you want to cultivate?" busy={busy} onClose={onClose}>
    <p>{title}</p>
    <QualityChoices quality={quality} onChoose={setQuality} disabled={busy} />
    <ErrorNotice error={error} />
    <div className="form-actions garden-watering__actions">
      <Button disabled={busy || !quality} onClick={async () => {
        setError('');
        if (!await onPlant(quality)) setError('This seed could not be planted. Try another plot or try again.');
      }}>{busy ? 'Planting…' : 'Plant seed'}</Button>
      <Button variant="plain" onClick={onClose} disabled={busy}>Cancel</Button>
    </div>
  </PracticeDialog>;
}

export function WateringPractice({ seed, busy, photosEnabled, onClose, onWater, onWatered }) {
  const [quality, setQuality] = useState(seed.quality ?? '');
  const [choosing, setChoosing] = useState(!seed.quality);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const choice = practiceQualities[quality];

  async function water() {
    if (saving.current || !choice) return;
    saving.current = true;
    setError('');
    try {
      const result = await onWater(quality);
      if (!result) {
        setError('This watering could not save. Try again.');
        return;
      }
      onClose();
      if (result.waters > seed.waters) onWatered(result.plot);
    } finally {
      saving.current = false;
    }
  }

  return <PracticeDialog title="Water this seed" busy={busy} onClose={onClose}>
    <div className="garden-watering__act">
      <strong>{seed.projectTitle}</strong>
      {seed.note && <p>{seed.note}</p>}
      {photosEnabled && <WateringPhotos seedId={seed.id} />}
    </div>
    {choosing ? <QualityChoices quality={quality} onChoose={setQuality} disabled={busy} />
      : <div className="garden-quality-heading">
        <strong>{choice?.label}</strong>
        <Button variant="plain" onClick={() => setChoosing(true)} disabled={busy}>Change quality</Button>
      </div>}
    {choice && <p className="garden-quality-reflection">{choice.reflection}</p>}
    <ErrorNotice error={error} />
    <div className="form-actions garden-watering__actions">
      <Button onClick={water} disabled={busy || !choice}>{busy ? 'Watering…' : 'Water this seed'}</Button>
      <Button variant="plain" onClick={onClose} disabled={busy}>Cancel</Button>
    </div>
    {choice && <a className="garden-quality-source" href={choice.url} target="_blank" rel="noopener noreferrer"
      aria-label={`Where this idea comes from, ${choice.source}`}>Where this idea comes from</a>}
  </PracticeDialog>;
}
