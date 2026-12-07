import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin } from 'lucide-react';
import { fields } from '../shared/catalog.js';
import { listingImageLimit, listingImageTypes } from '../shared/listing-image.js';
import { validArrivalPin, wearPresets } from '../shared/venues.js';
import { Button, Field } from './components/controls.jsx';
import { PlacePicker } from './components/place-picker.jsx';
import { useApi } from './http.js';
import { ErrorNotice } from './ui.jsx';

export function readMedia(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
    reader.onerror = () => reject(new Error('The file could not load. Choose it again.'));
    reader.readAsDataURL(file);
  });
}

export function useMediaUrl(file) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    const preview = file ? URL.createObjectURL(file) : null;
    setUrl(preview);
    return () => { if (preview) URL.revokeObjectURL(preview); };
  }, [file]);
  return url;
}

function ArrivalMap({ value, city, onChange }) {
  const surface = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const [error, setError] = useState(null);
  const [locating, setLocating] = useState(false);
  const locatingRequest = useRef(0);

  useEffect(() => {
    const instance = L.map(surface.current, { minZoom: 2, maxZoom: 20, scrollWheelZoom: false, attributionControl: true });
    instance.setView([18, 0], 3);
    instance.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxNativeZoom: 19, maxZoom: 20,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(instance);
    const point = L.circleMarker([0, 0], { interactive: false, radius: 8, fillColor: '#9a4838',
      color: '#fffdf4', weight: 3, fillOpacity: 1 });
    instance.on('click', ({ latlng }) => onChange({
      lat: Number(latlng.lat.toFixed(6)), lng: Number(latlng.wrap().lng.toFixed(6)),
    }));
    map.current = instance;
    marker.current = point;
    return () => {
      locatingRequest.current += 1;
      instance.remove();
      map.current = null;
    };
  }, [onChange]);

  const cityLat = city?.lat;
  const cityLng = city?.lng;
  useEffect(() => {
    if (Number.isFinite(cityLat)) map.current?.setView([cityLat, cityLng], 13);
  }, [cityLat, cityLng]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !marker.current) return;
    if (!validArrivalPin(value)) {
      marker.current.remove();
      return;
    }
    const point = [value.lat, value.lng];
    marker.current.setLatLng(point).addTo(instance);
    if (instance.getZoom() < 13 || !instance.getBounds().contains(point)) instance.setView(point, 18);
  }, [value]);

  function locate() {
    setError(null);
    if (!navigator.geolocation) {
      setError('Location is unavailable. Use the map or enter coordinates.');
      return;
    }
    const request = ++locatingRequest.current;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (request !== locatingRequest.current) return;
      const pin = { lat: Number(coords.latitude.toFixed(6)), lng: Number(coords.longitude.toFixed(6)) };
      onChange(pin);
      map.current?.setView([pin.lat, pin.lng], 19);
      setLocating(false);
    }, () => {
      if (request !== locatingRequest.current) return;
      setLocating(false);
      setError('Location was unavailable. Use the map or enter coordinates.');
    }, { enableHighAccuracy: true, timeout: 8000 });
  }

  return <div className="venue-pin">
    <h3>Exact arrival pin</h3>
    <p className="field-hint">Zoom in and tap the parking lot or entrance. The pin will appear on published shifts.</p>
    <Button variant="outline" onClick={locate} disabled={locating}>
      <LocateFixed size={17} aria-hidden="true" /> {locating ? 'Finding location…' : 'Use my location'}
    </Button>
    <ErrorNotice error={error} />
    <div className="venue-pin-map" ref={surface} role="region" aria-label="Choose the exact arrival point on the map" />
    <p role="status" className="field-hint">{validArrivalPin(value) ? `Pin set at ${value.lat}, ${value.lng}.` : 'Choose an arrival point.'}</p>
    <details>
      <summary>Enter coordinates</summary>
      <div className="form-columns">
        <Field label="Latitude" type="number" step="any" min={-85} max={85} value={value?.lat ?? ''}
          onChange={(event) => {
            const lat = event.target.valueAsNumber;
            onChange({ lat: Number.isFinite(lat) ? lat : null, lng: value?.lng ?? null });
          }} />
        <Field label="Longitude" type="number" step="any" min={-180} max={180} value={value?.lng ?? ''}
          onChange={(event) => {
            const lng = event.target.valueAsNumber;
            onChange({ lat: value?.lat ?? null, lng: Number.isFinite(lng) ? lng : null });
          }} />
      </div>
    </details>
  </div>;
}

export function VenueEditor({ venue, profiles, preferredProfile, onSaved, onCancel }) {
  const api = useApi();
  const [city, setCity] = useState(venue?.city ?? null);
  const [pin, setPin] = useState(venue?.pin ?? null);
  const [wear, setWear] = useState(() => (venue?.wear ?? '').split(', ').filter((item) => wearPresets.includes(item)));
  const [door, setDoor] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const request = useRef(null);
  const saving = useRef(false);
  const preview = useMediaUrl(door);
  const customWear = (venue?.wear ?? '').split(', ').filter((item) => !wearPresets.includes(item)).join(', ');

  async function save(event) {
    event.preventDefault();
    if (saving.current) return;
    const form = Object.fromEntries(new FormData(event.currentTarget));
    if (!validArrivalPin(pin)) return setError('Choose an exact arrival pin.');
    if (!door && !venue?.doorway) return setError('Add a photo of the entrance.');
    const clothing = [...wear, form.otherWear.trim()].filter(Boolean).join(', ');
    if (!clothing) return setError('Choose at least one clothing option.');
    try {
      saving.current = true;
      setPending(true);
      setError(null);
      request.current ??= crypto.randomUUID();
      const { venue: saved } = await api(venue ? `/mine/venues/${venue.id}` : '/mine/venues', {
        method: venue ? 'PATCH' : 'POST',
        body: {
          name: form.name, location: form.location, profileId: venue?.profileId ?? form.profileId, timeZone: form.timeZone,
          entrance: form.entrance, hostName: form.hostName, hostNote: form.hostNote, field: form.field, wear: clothing,
          placeId: city?.id ?? null, pin, ...(venue ? { version: venue.version } : { requestId: request.current }),
          ...(door && { doorway: { data: await readMedia(door), alt: 'Entrance to ' + form.name.trim() } }),
        },
      });
      onSaved(saved);
    } catch (failure) {
      setError(failure);
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  function chooseDoor(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!file) return;
    if (!listingImageTypes.includes(file.type) || file.size > listingImageLimit) {
      input.value = '';
      setError('Choose a JPEG, PNG, or WebP photo up to 2 MB.');
      return;
    }
    setError(null);
    setDoor(file);
  }

  return <section className="workspace-panel quick-venue" aria-labelledby="venue-editor-title">
    <h2 id="venue-editor-title">{venue ? 'Edit venue' : 'Set up a venue'}</h2>
    <p className="field-hint">Future shifts reuse these details. Existing shifts keep the details you published.</p>
    <form className="stack-form" onSubmit={save}>
      <div className="form-columns">
        <Field label="Venue name" name="name" required maxLength={80} defaultValue={venue?.name} placeholder="Horn Farm, Red Barn" />
        <Field label="Organizer" name="profileId" as="select" required disabled={Boolean(venue)}
          defaultValue={venue?.profileId ?? preferredProfile ?? profiles[0]?.id}>
          {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
        </Field>
      </div>
      <div className="form-columns">
        <Field label="Venue address or location" name="location" required maxLength={96} defaultValue={venue?.location} />
        <Field label="Time zone" name="timeZone" required maxLength={80}
          defaultValue={venue?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone} />
      </div>
      <PlacePicker value={city} onChange={setCity} disabled={pending} label="City for directory search" />
      <ArrivalMap value={pin} city={city} onChange={setPin} />
      <Field label="Parking and entrance directions" name="entrance" required maxLength={240}
        defaultValue={venue?.entrance} placeholder="Park by the red barn. Meet at the door to the left." />
      <div className="venue-doorway">
        <Field label="Doorway photo" type="file" accept={listingImageTypes.join(',')} capture="environment"
          onChange={chooseDoor} hint="Show the entrance volunteers should walk toward." />
        {(preview || venue?.doorway) && <img src={preview ?? venue.doorway.url} alt={venue?.doorway?.alt ?? 'Selected entrance'} />}
      </div>
      <fieldset className="quick-options">
        <legend>What to wear</legend>
        <div className="form-actions">
          {wearPresets.map((item) => <Button key={item} variant="outline" aria-pressed={wear.includes(item)}
            onClick={() => setWear((current) => current.includes(item) ? current.filter((entry) => entry !== item) : [...current, item])}>{item}</Button>)}
        </div>
        <Field label="Other clothing" name="otherWear" maxLength={80} optional defaultValue={customWear} />
      </fieldset>
      <div className="form-columns">
        <Field label="Greeter name" name="hostName" required maxLength={80} defaultValue={venue?.hostName} />
        <Field label="Seed to plant" name="field" as="select" required defaultValue={venue?.field ?? 'relationships'}>
          {fields.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </Field>
      </div>
      <Field label="Greeter note" name="hostNote" maxLength={180} optional defaultValue={venue?.hostNote}
        placeholder="I’ll wear a green vest near the door." />
      {venue?.greeting && <p className="field-hint">Changing the greeter or note clears the saved greeting for future shifts.</p>}
      <ErrorNotice error={error} />
      <div className="form-actions">
        <Button type="submit" disabled={pending}><MapPin size={17} aria-hidden="true" /> {pending ? 'Saving…' : 'Save venue'}</Button>
        <Button variant="plain" disabled={pending} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  </section>;
}
