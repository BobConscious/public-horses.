import { useRef, useState } from 'react';
import { photosPerContributor } from '../shared/garden-photos.js';
import { listingImageAltLimit, listingImageLimit, listingImageTypes } from '../shared/listing-image.js';
import { Button, Field } from './components/controls.jsx';
import { useApi } from './http.js';
import { ErrorNotice, LoadState, useLoad } from './ui.jsx';
import './garden-photos.css';

const uploadLimit = 20 * 1024 * 1024;

function photoPath(seedId, organizer = false) {
  const prefix = organizer ? '/mine/service-confirmations/' : '/garden/';
  return prefix + encodeURIComponent(seedId) + '/photos';
}

async function preparePhoto(file) {
  if (!file?.size || file.size > uploadLimit || !listingImageTypes.includes(file.type)) {
    throw new Error('Choose a JPEG, PNG, or WebP photo up to 20 MB.');
  }
  let photo = file;
  if (file.size > listingImageLimit) {
    const bitmap = await createImageBitmap(file).catch(() => {
      throw new Error('The photo could not open. Choose another file.');
    });
    try {
      const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      photo = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
    } finally {
      bitmap.close();
    }
  }
  if (!photo || photo.size > listingImageLimit) throw new Error('Choose a smaller photo.');
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The photo could not open. Choose another file.'));
    reader.readAsDataURL(photo);
  });
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

function SeedPhoto({ path, photo, organizer }) {
  const state = useLoad(path + '/' + encodeURIComponent(photo.id));
  const credit = organizer ? 'Shared with the volunteer' : photo.source === 'organizer' ? 'From the organizer' : 'Photo you added';
  if (!state.data) return <LoadState state={state} />;
  return (
    <figure className="seed-photo">
      <img src={state.data.dataUrl} alt={photo.alt} />
      <figcaption>{credit}</figcaption>
    </figure>
  );
}

function SeedPhotoGallery({ path, photos, organizer, onRemove, busy }) {
  const [selectedId, setSelectedId] = useState(null);
  if (!photos.length) return null;
  const index = Math.max(0, photos.findIndex(({ id }) => id === selectedId));
  const photo = photos[index];
  return (
    <div className="seed-photo-gallery" role="group" aria-label="Seed photos">
      <SeedPhoto key={photo.id} path={path} photo={photo} organizer={organizer} />
      {(photos.length > 1 || onRemove) && (
        <div className="seed-photo-actions">
          {photos.length > 1 && (
            <div className="seed-photo-pages">
              <Button variant="plain" disabled={busy || index === 0}
                onClick={() => setSelectedId(photos[index - 1].id)}>Previous photo</Button>
              <span aria-live="polite">{index + 1} of {photos.length}</span>
              <Button variant="plain" disabled={busy || index === photos.length - 1}
                onClick={() => setSelectedId(photos[index + 1].id)}>Next photo</Button>
            </div>
          )}
          {onRemove && <Button variant="plain" disabled={busy} onClick={() => onRemove(photo.id)}>Remove photo</Button>}
        </div>
      )}
    </div>
  );
}

function SeedPhotoManager({ seedId, organizer }) {
  const api = useApi();
  const path = photoPath(seedId, organizer);
  const state = useLoad(path);
  const [updated, setUpdated] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');
  const active = useRef(false);
  const photos = updated ?? state.data?.photos;
  if (!photos) return <LoadState state={state} />;
  const source = organizer ? 'organizer' : 'volunteer';
  const remaining = photosPerContributor - photos.filter((photo) => photo.source === source).length;

  async function changePhoto(action, success) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      const result = await action();
      setUpdated(result.photos);
      setMessage(success);
    } catch (failure) {
      setError(failure);
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  function upload(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    return changePhoto(async () => {
      const data = await preparePhoto(fields.get('photo'));
      const result = await api(path, { method: 'POST', body: { image: { data, alt: fields.get('description') } } });
      form.reset();
      return result;
    }, organizer ? 'Photo shared.' : 'Photo added.');
  }

  function removePhoto(id) {
    return changePhoto(() => api(path + '/' + encodeURIComponent(id), { method: 'DELETE' }), 'Photo removed.');
  }

  return (
    <div className="seed-photo-manager">
      <SeedPhotoGallery path={path} photos={photos} organizer={organizer} onRemove={removePhoto} busy={busy} />
      <p className="field-hint">{organizer
        ? 'Share a photo of this service with the volunteer. Use a photo you have permission to share.'
        : 'Add a photo of what you did. You can see it when you water this seed.'}</p>
      {remaining > 0 ? (
        <form className="stack-form" onSubmit={upload}>
          <Field label="Choose a photo" name="photo" type="file" accept={listingImageTypes.join(',')} required
            hint="JPEG, PNG, or WebP. Up to 20 MB." disabled={busy} />
          <Field label="Photo description" name="description" required maxLength={listingImageAltLimit}
            hint="Describe what the photo shows." disabled={busy} />
          <div className="form-actions">
            <Button type="submit" disabled={busy}>{busy ? 'Saving…' : organizer ? 'Share photo' : 'Add photo'}</Button>
          </div>
        </form>
      ) : <p className="field-hint">You can add up to {photosPerContributor} photos to this seed.</p>}
      <ErrorNotice error={error} />
      <p className="field-hint" role="status">{message}</p>
    </div>
  );
}

export function SeedPhotoEditor({ seedId, organizer = false }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="seed-photo-editor" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{organizer ? 'Share photos' : 'Seed photos'}</summary>
      {open && <SeedPhotoManager key={seedId} seedId={seedId} organizer={organizer} />}
    </details>
  );
}

export function WateringPhotos({ seedId }) {
  const path = photoPath(seedId);
  const state = useLoad(path);
  if (state.error) return <LoadState state={state} />;
  if (!state.data) return null;
  return <SeedPhotoGallery path={path} photos={state.data.photos} />;
}
