import { createHash, randomUUID } from 'node:crypto';
import { BlobSource, Input, MP4, WEBM } from 'mediabunny';
import { fields } from '../shared/catalog.js';
import { socialEnergyLabels } from '../shared/shifts.js';
import { greetingVideoLimit, validArrivalPin } from '../shared/venues.js';
import { listingImageInput } from './listing-image.js';
import { findPlace } from './places.js';
import { expectVersion, projectInput, requireThat, text } from './validation.js';

function requestKey(value) {
  requireThat(typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u.test(value),
    400, 'Refresh to start a new request.');
  return value;
}

function publishFingerprint(payload) {
  const ordered = JSON.stringify(payload, (_key, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
  });
  return createHash('sha256').update(ordered).digest('hex');
}

function venueInput(input) {
  const timeZone = text(input.timeZone, 'Time zone', 80);
  let namedZone;
  try {
    namedZone = new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone;
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  requireThat(namedZone && /^[a-z]/iu.test(timeZone), 400, 'Choose a named time zone.');
  requireThat(validArrivalPin(input.pin), 400, 'Choose an exact arrival pin.');
  requireThat(fields.some(({ id }) => id === input.field), 400, 'Choose a seed to plant.');
  const place = input.placeId == null ? null : findPlace(input.placeId);
  requireThat(input.placeId == null || place, 400, 'Choose a city from the list.');
  return {
    name: text(input.name, 'Venue name', 80),
    location: text(input.location, 'Venue address or location', 96),
    entrance: text(input.entrance, 'Parking and entrance directions', 240),
    wear: text(input.wear, 'What to wear', 160),
    hostName: text(input.hostName, 'Greeter name', 80),
    hostNote: text(input.hostNote, 'Greeter note', 180, { optional: true }),
    field: input.field, timeZone: namedZone, placeId: place?.id ?? null,
    pin: { lat: Number(input.pin.lat.toFixed(6)), lng: Number(input.pin.lng.toFixed(6)) },
  };
}

export async function greetingInput(input) {
  if (input === undefined) return null;
  if (input?.kind === 'photo') {
    const photo = await listingImageInput(input.image);
    requireThat(photo?.bytes?.length, 400, 'Choose a greeter photo.');
    return { ...photo, contentType: 'image/webp' };
  }
  requireThat(input?.kind === 'video' && ['video/mp4', 'video/webm'].includes(input.contentType),
    400, 'Record a WebM or MP4 greeting.');
  const data = input.data;
  requireThat(typeof data === 'string' && data.length <= 4 * Math.ceil(greetingVideoLimit / 3),
    413, 'The greeting is too large. Try a shorter clip.');
  const bytes = Buffer.from(data, 'base64');
  requireThat(bytes.length > 0 && bytes.length <= greetingVideoLimit && bytes.toString('base64') === data,
    400, 'Record a valid video greeting.');
  const format = input.contentType === 'video/mp4' ? MP4 : WEBM;
  const video = new Input({ formats: [format], source: new BlobSource(new Blob([bytes])) });
  let duration;
  try {
    if (await video.getPrimaryVideoTrack()) duration = await video.computeDuration(undefined, { skipLiveWait: true });
  } catch {
    requireThat(false, 400, 'Record a valid video greeting.');
  } finally {
    video.dispose();
  }
  requireThat(Number.isFinite(duration) && duration > 0, 400, 'Record a valid video greeting.');
  requireThat(duration <= 10.5, 400, 'Record a greeting of about 10 seconds or less.');
  return { bytes, alt: 'Greeter video', contentType: input.contentType };
}

export function createVenues({ get, all, run, now, transaction, ownedProfile, publicProject, insertProject, projectView, byId }) {
  function owned(owner, id) {
    const row = get('SELECT * FROM venues WHERE id = ? AND owner_id = ?', id, owner);
    requireThat(row, 404, 'Venue not found.');
    return row;
  }

  function addMedia(owner, media) {
    const id = randomUUID();
    const contentType = media.contentType ?? 'image/webp';
    run('INSERT INTO venue_media(id, owner_id, content_type, alt, bytes) VALUES(?, ?, ?, ?, ?)',
      id, owner, contentType, media.alt, media.bytes);
    return { id, alt: media.alt, kind: contentType.startsWith('video/') ? 'video' : 'photo' };
  }

  function mediaFor(owner, details, role) {
    requireThat(role === 'doorway' || role === 'greeting', 404, 'Venue media not found.');
    const ref = JSON.parse(details)[role];
    const media = ref && get('SELECT content_type, bytes FROM venue_media WHERE id = ? AND owner_id = ?', ref.id, owner);
    requireThat(media, 404, 'Venue media not found.');
    return { contentType: media.content_type, bytes: Buffer.from(media.bytes) };
  }

  function mediaView(ref, url) {
    return ref ? { url, alt: ref.alt, kind: ref.kind, ...(ref.hostName && { hostName: ref.hostName }) } : null;
  }

  function venueView(row) {
    const data = JSON.parse(row.details);
    const url = `/api/mine/venues/${encodeURIComponent(row.id)}/media`;
    return {
      ...data, id: row.id, profileId: row.profile_id, version: row.version, city: findPlace(data.placeId),
      doorway: mediaView(data.doorway, url + '/doorway'), greeting: mediaView(data.greeting, url + '/greeting'),
    };
  }

  function forProject(projectId, slug) {
    const row = get('SELECT venue_id, details FROM shift_venues WHERE project_id = ?', projectId);
    if (!row) return null;
    const { name, pin, doorway, greeting } = JSON.parse(row.details);
    const url = `/api/projects/${encodeURIComponent(slug)}/venue-media`;
    return { id: row.venue_id, name, pin, doorway: mediaView(doorway, url + '/doorway'),
      greeting: mediaView(greeting, url + '/greeting') };
  }

  return {
    list(owner) {
      return all('SELECT * FROM venues WHERE owner_id = ? ORDER BY id', owner).map(venueView)
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    save(owner, input, doorway, id) {
      const data = venueInput(input);
      return transaction(() => {
        if (id) {
          const row = owned(owner, id);
          expectVersion(input.version, row, 'venue');
          requireThat(input.profileId === row.profile_id, 409, 'Create a new venue for a different organizer.');
          const previous = JSON.parse(row.details);
          data.doorway = doorway?.bytes ? addMedia(owner, doorway) : previous.doorway;
          data.greeting = data.hostName === previous.hostName && data.hostNote === previous.hostNote ? previous.greeting : null;
          run('UPDATE venues SET details = ?, version = version + 1 WHERE id = ?', JSON.stringify(data), id);
        } else {
          id = requestKey(input.requestId);
          const prior = get('SELECT * FROM venues WHERE id = ? AND owner_id = ?', id, owner);
          if (prior) return venueView(prior);
          const profile = ownedProfile(text(input.profileId, 'organizer', 128), owner);
          requireThat(doorway?.bytes?.length, 400, 'Add a photo of the entrance.');
          requireThat(!get('SELECT 1 FROM venues WHERE id = ?', id), 409, 'Start a new venue request.');
          data.doorway = addMedia(owner, doorway);
          data.greeting = null;
          run('INSERT INTO venues(id, owner_id, profile_id, version, details) VALUES (?, ?, ?, 1, ?)',
            id, owner, profile.id, JSON.stringify(data));
        }
        return venueView(owned(owner, id));
      });
    },
    forProject,
    readPrivate(owner, id, role) {
      return mediaFor(owner, owned(owner, id).details, role);
    },
    readPublic(slug, role, includeDemo) {
      const project = publicProject(slug, includeDemo);
      const row = get('SELECT details FROM shift_venues WHERE project_id = ?', project.id);
      requireThat(row, 404, 'Venue media not found.');
      return mediaFor(project.owner_id, row.details, role);
    },
    publish(owner, input, media) {
      const requestId = requestKey(input.requestId);
      const hash = publishFingerprint(input);
      return transaction(() => {
        const prior = get('SELECT project_id, request_hash FROM shift_venues WHERE owner_id = ? AND request_id = ?', owner, requestId);
        if (prior) {
          requireThat(prior.request_hash === hash, 409, 'This request already published a different shift.');
          return projectView(byId(prior.project_id), now(), true);
        }
        const venue = owned(owner, text(input.venueId, 'a venue', 128));
        expectVersion(input.venueVersion, venue, 'venue');
        requireThat(input.profileId === venue.profile_id, 404, 'Venue not found for this organizer.');
        const profile = ownedProfile(venue.profile_id, owner);
        const details = JSON.parse(venue.details);
        requireThat(typeof input.saveGreeting === 'boolean', 400, 'Choose whether to save the greeting.');
        if (media) {
          const hostName = text(input.hostName, 'Greeter name', 80);
          const hostNote = text(input.hostNote, 'Greeter note', 180, { optional: true });
          details.greeting = { ...addMedia(owner, media), hostName };
          details.hostNote = hostNote;
          if (input.saveGreeting) {
            details.hostName = hostName;
            run('UPDATE venues SET details = ?, version = version + 1 WHERE id = ?', JSON.stringify(details), venue.id);
          }
        }
        requireThat(details.greeting, 400, 'Record a greeting or add a greeter photo.');
        requireThat(typeof input.socialEnergy === 'string' && Object.hasOwn(socialEnergyLabels, input.socialEnergy),
          400, 'Choose a social setting.');
        requireThat(typeof input.beginner === 'boolean', 400, 'Choose whether experience is needed.');
        const title = text(input.title, 'Shift task', 96);
        const summary = text(input.summary, 'Shift summary', 200, { optional: true }) || title;
        const data = projectInput({
          title, summary, story: summary, needs: [{ type: 'time', detail: summary }],
          listingType: 'event', serviceMode: 'local', field: input.field ?? details.field,
          location: details.location, placeId: details.placeId, socialEnergy: input.socialEnergy,
          shift: {
            startLocal: input.startLocal, endLocal: input.endLocal, timeZone: details.timeZone, bring: input.gear,
            crew: input.crew, welcome: {
              capacity: input.capacity, entrance: details.entrance, wear: details.wear,
              experience: input.beginner ? 'beginner' : 'experience',
              hostName: details.greeting.hostName, hostNote: details.hostNote,
            },
          },
        }, now().slice(0, 10), { quickShift: true });
        const project = insertProject(data, owner, profile, { status: 'published' });
        run(`INSERT INTO shift_venues(project_id, owner_id, venue_id, request_id, request_hash, details)
          VALUES (?, ?, ?, ?, ?, ?)`, project.id, owner, venue.id, requestId, hash, JSON.stringify(details));
        return projectView(byId(project.id), now(), true);
      });
    },
  };
}
