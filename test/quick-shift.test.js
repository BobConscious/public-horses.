import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import sharp from 'sharp';
import { createApp } from '../server/index.js';
import { createStore } from '../server/store.js';
import { parseQuickShift, quickShiftWindow } from '../shared/quick-shift.js';

const clock = () => Date.parse('2027-01-07T12:00:00Z');
const voiceOptions = { timeZone: 'America/New_York', now: new Date('2027-01-07T01:00:00Z') };
const clip = (name, contentType = 'video/webm') => ({
  kind: 'video', contentType,
  data: readFileSync(new URL(`./fixtures/greeting-${name}.webm`, import.meta.url), 'base64'),
});

test('the composer extracts a future date in the venue zone and grounds spoken times', () => {
  assert.deepEqual(parseQuickShift(
    'Need four people Saturday from 9 to 10 AM to mulch the elderberry rows. Bring work gloves if you have them.',
    voiceOptions,
  ), { title: 'Mulch the elderberry rows', date: '2027-01-09', startTime: '09:00', endTime: '10:00',
    capacity: '4', gear: 'work gloves if you have them' });
  const tomorrow = parseQuickShift('Sort books tomorrow from noon to 1 PM. Bring a bag.', voiceOptions);
  assert.deepEqual(tomorrow, { title: 'Sort books', date: '2027-01-07', startTime: '12:00', endTime: '13:00', gear: 'a bag' });
  assert.deepEqual(parseQuickShift(
    'We need two volunteers on Friday to move benches, starting at 9 AM and finishing by 10 AM.',
    voiceOptions,
  ), { title: 'Move benches', date: '2027-01-08', startTime: '09:00', endTime: '10:00', capacity: '2' });
  const ambiguous = parseQuickShift('Need two people tomorrow from nine to ten to move benches.', voiceOptions);
  assert.equal(ambiguous.title, 'Move benches');
  assert.equal(ambiguous.startTime, '');
  assert.equal(parseQuickShift('Set up January 32 from 9am to 10am.', voiceOptions).date, '');
  assert.equal(quickShiftWindow({ date: '2027-02-30', startTime: '09:00', endTime: '10:00' }), null);
  assert.deepEqual(quickShiftWindow({ date: '2027-01-31', startTime: '23:30', endTime: '00:15' }),
    { startLocal: '2027-01-31T23:30', endLocal: '2027-02-01T00:15' });
});

async function picture(alt, background) {
  const png = await sharp({ create: { width: 24, height: 24, channels: 3, background } }).png().toBuffer();
  return { data: png.toString('base64'), alt };
}

test('quick shifts reuse private venue media, publish atomically, and snapshot the arrival details', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'public-horses-venue-'));
  const path = join(folder, 'marketplace.sqlite');
  let store = createStore(path, { clock });
  const server = createApp({ store, production: true }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    store?.close();
    for (const suffix of ['', '-shm', '-wal']) rmSync(path + suffix, { force: true });
    rmdirSync(folder);
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  function browser() {
    const cookies = new Map();
    return async (route, { method = 'GET', body, status = 200, range } = {}) => {
      const response = await fetch(base + route, {
        method, headers: {
          ...(cookies.size > 0 && { Cookie: [...cookies.values()].join('; ') }),
          ...(range && { Range: range }),
          ...(body && { 'Content-Type': 'application/json' }),
        },
        ...(body && { body: JSON.stringify(body) }),
      });
      for (const line of response.headers.getSetCookie()) {
        const pair = line.split(';', 1)[0];
        cookies.set(pair.split('=', 1)[0], pair);
      }
      const json = response.headers.get('content-type')?.includes('application/json');
      const data = json ? await response.json() : Buffer.from(await response.arrayBuffer());
      assert.equal(response.status, status, json ? JSON.stringify(data) : route);
      return { data, response };
    };
  }

  async function register(actor, name) {
    const email = name.toLowerCase() + '@example.org';
    const { data } = await actor('/accounts', { method: 'POST', status: 201,
      body: { name, email, password: 'synthetic-account-password' },
    });
    return data.user;
  }

  const [owner, outsider, guest, reviewer] = Array.from({ length: 4 }, browser);
  const account = await register(owner, 'Maya');
  await register(outsider, 'Lee');
  store.setReviewer((await register(reviewer, 'Reviewer')).email);
  const makeProfile = (name) => owner('/mine/profiles', { method: 'POST', status: 201,
    body: { name, kind: 'organization' } }).then(({ data }) => data.profile);
  const farm = await makeProfile('Example Farm');
  const studio = await makeProfile('Example Yoga Hall');
  const firstDoor = await picture('The original red barn door', '#806e45');
  const venueBody = {
    requestId: randomUUID(), profileId: farm.id, name: 'Red Barn', location: 'Example Farm, York',
    entrance: 'Park by the fence. Use the red door.', wear: 'Closed-toe shoes', hostName: 'Maya',
    hostNote: 'Look for my green vest.', timeZone: 'America/New_York', field: 'nourishment', pin: { lat: 39.94932, lng: -76.72822 },
    doorway: firstDoor,
  };
  await owner('/mine/venues', { method: 'POST', status: 400, body: { ...venueBody, pin: { lat: 300, lng: 2 } } });
  const { data: { venue } } = await owner('/mine/venues', { method: 'POST', status: 201, body: venueBody });
  const privateMedia = `/mine/venues/${venue.id}/media`;
  assert.equal((await owner('/mine/venues')).data.venues.length, 1);
  assert.equal((await outsider('/mine/venues')).data.venues.length, 0);
  await outsider(privateMedia + '/doorway', { status: 404 });
  await guest(privateMedia + '/doorway', { status: 401 });
  await guest(`/projects/${venue.id}/venue-media/doorway`, { status: 404 });
  assert.equal((await owner(privateMedia + '/doorway')).response.headers.get('content-type'), 'image/webp');

  const publishBody = {
    requestId: randomUUID(), venueId: venue.id, venueVersion: venue.version, profileId: farm.id,
    title: 'Mulch the elderberry rows', startLocal: '2027-01-09T09:00', endLocal: '2027-01-09T10:00', capacity: 4,
    socialEnergy: 'parallel', beginner: true, gear: 'Work gloves', saveGreeting: true,
    hostName: 'Maya', hostNote: venueBody.hostNote, greeting: clip('short'),
  };
  const publish = (actor, body, status = 201) => actor('/mine/shifts/quick', { method: 'POST', body, status });
  await publish(outsider, publishBody, 404);
  await publish(owner, { ...publishBody, profileId: studio.id }, 404);
  await publish(owner, { ...publishBody, greeting: clip('short', 'video/mp4') }, 400);
  await publish(owner, { ...publishBody, greeting: clip('long') }, 400);
  await publish(owner, { ...publishBody, endLocal: publishBody.startLocal }, 400);
  await owner(privateMedia + '/greeting', { status: 404 });
  assert.deepEqual((await guest('/projects')).data.projects, []);
  const contents = new DatabaseSync(path, { readOnly: true });
  try {
    assert.equal(contents.prepare('SELECT COUNT(*) AS count FROM venue_media').get().count, 1);
  } finally {
    contents.close();
  }
  const [received, retry] = await Promise.all([
    publish(owner, publishBody),
    publish(owner, Object.fromEntries(Object.entries(publishBody).reverse())),
  ]);
  const published = received.data.project;
  assert.equal(retry.data.project.id, published.id);
  assert.equal(published.status, 'published');
  assert.equal(published.profile.id, farm.id);
  assert.equal(published.shift.welcome.capacity, 4);
  assert.equal(published.shift.endsAt, '2027-01-09T15:00:00.000Z');
  assert.equal(published.venue.greeting.kind, 'video');
  await publish(owner, { ...publishBody, capacity: 5 }, 409);
  const publicPath = '/projects/' + published.slug;
  const { data: { project: volunteerView } } = await guest(publicPath);
  assert.deepEqual(volunteerView.venue.pin, venueBody.pin);
  assert.equal(volunteerView.venue.doorway.alt, firstDoor.alt);
  assert.doesNotMatch(JSON.stringify(volunteerView), /request_hash|requestId|owner_id/u);
  const mediaPath = publicPath + '/venue-media/greeting';
  const { response: partial, data: bytes } = await guest(mediaPath, { status: 206, range: 'bytes=0-7' });
  assert.equal(partial.headers.get('content-type'), 'video/webm');
  assert.match(partial.headers.get('content-range'), /^bytes 0-7\//u);
  assert.equal(bytes.length, 8);
  await guest(mediaPath, { status: 416, range: 'bytes=10000000-' });
  await guest('/shifts/pass', { method: 'POST' });
  const { data: { pass } } = await guest(publicPath + '/shift/join', { method: 'POST', status: 201,
    body: { name: 'Sam', phone: '717-555-0101' } });
  assert.equal(pass.venue.doorway.alt, firstDoor.alt);
  assert.deepEqual(pass.venue.pin, venueBody.pin);

  const { data: { venues: [afterFirst] } } = await owner('/mine/venues');
  const updatedVenueBody = { ...venueBody, version: afterFirst.version, entrance: 'Use the blue side door.',
    doorway: await picture('Blue side door', '#385e7e'), pin: { lat: 39.9498, lng: -76.72862 } };
  const editVenue = (body) => owner(`/mine/venues/${venue.id}`, { method: 'PATCH', body }).then(({ data }) => data.venue);
  const current = await editVenue(updatedVenueBody);
  const secondBody = { ...publishBody, requestId: randomUUID(), venueVersion: current.version,
    startLocal: '2027-01-16T09:00', endLocal: '2027-01-16T10:00', greeting: undefined, saveGreeting: false };
  const { data: { project: repeated } } = await publish(owner, secondBody);
  assert.equal(repeated.shift.welcome.entrance, updatedVenueBody.entrance);
  assert.equal(repeated.venue.doorway.alt, updatedVenueBody.doorway.alt);
  assert.deepEqual(repeated.venue.pin, updatedVenueBody.pin);
  assert.deepEqual((await owner(`/mine/projects/${repeated.id}/shift`)).data.roster, []);
  assert.equal((await guest(publicPath)).data.project.venue.doorway.alt, firstDoor.alt);
  assert.deepEqual((await guest('/shifts')).data.passes[0].venue.pin, venueBody.pin);
  const newGreeter = await editVenue({ ...updatedVenueBody, doorway: undefined, version: current.version, hostName: 'Tara' });
  assert.equal(newGreeter.greeting, null);
  await publish(owner, { ...secondBody, requestId: randomUUID(), venueVersion: newGreeter.version }, 400);
  const portrait = await picture('Photo of Tara', '#795842');
  const { data: { project: photoShift } } = await publish(owner, { ...secondBody, requestId: randomUUID(),
    venueVersion: newGreeter.version, hostName: 'Tara', greeting: { kind: 'photo', image: portrait } });
  assert.equal(photoShift.venue.greeting.kind, 'photo');
  assert.equal(photoShift.shift.welcome.hostName, 'Tara');
  assert.notEqual(photoShift.venue.greeting.alt, photoShift.venue.doorway.alt);
  assert.equal((await guest(publicPath)).data.project.shift.welcome.hostName, 'Maya');

  const { data: { project: draft } } = await owner('/projects', { method: 'POST', status: 201, body: {
    title: 'Plan the harvest', profileId: farm.id, location: 'Example Farm, York', summary: 'Plan Saturday work.', story: 'We need help planning.',
    field: 'nourishment', endsAt: '2027-01-26', proofUrl: 'https://example.org/harvest',
    needs: [{ type: 'time', detail: 'Plan the harvest.', url: 'https://example.org/help' }],
  } });
  await owner(`/mine/projects/${draft.id}/submit`, { method: 'POST', body: { version: draft.version } });
  await guest('/projects/' + draft.slug, { status: 404 });
  assert.equal((await reviewer('/review')).data.projects[0].id, draft.id);

  const reopened = createStore(path, { clock });
  try {
    assert.equal(reopened.venues.list(account.id)[0].id, venue.id);
    assert.deepEqual(reopened.getPublic(published.slug).venue.pin, venueBody.pin);
    assert.equal(reopened.getPublic(repeated.slug).venue.doorway.alt, updatedVenueBody.doorway.alt);
  } finally {
    reopened.close();
  }
});
