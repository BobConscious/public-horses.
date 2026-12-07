import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import sharp from 'sharp';
import { createApp } from '../server/index.js';
import { createStore } from '../server/store.js';

const fixtureShiftImage = { alt: 'Synthetic greeter photo',
  bytes: await sharp({ create: { width: 24, height: 24, channels: 3, background: '#405947' } }).webp().toBuffer() };
const listing = {
  title: 'Work in the community garden', summary: 'Prepare the beds together.', story: 'Help get the soil ready.',
  field: 'nourishment', location: 'York, PA', serviceMode: 'local', endsAt: '2027-01-24',
  proofUrl: 'https://example.org/about',
  needs: [{ type: 'time', detail: 'Prepare the beds.', url: 'https://example.org/help' }],
};
const update = (body, status = 200) => ({ method: 'PUT', body, status });
const post = (body, status = 200) => ({ method: 'POST', body, status });

async function rehearsal(t) {
  let time = Date.parse('2027-01-05T12:00:00Z');
  const store = createStore(':memory:', { clock: () => time });
  const server = createApp({ store }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  function browser() {
    const cookies = new Map();
    return async (path, { method = 'GET', body, status = 200 } = {}) => {
      const result = await fetch(base + path, {
        method, headers: {
          ...(cookies.size > 0 && { Cookie: [...cookies.values()].join('; ') }),
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
      for (const header of result.headers.getSetCookie()) {
        const pair = header.split(';', 1)[0];
        cookies.set(pair.split('=', 1)[0], pair);
      }
      const response = await result.json();
      assert.equal(result.status, status, JSON.stringify(response));
      return response;
    };
  }
  const [organizer, outsider, volunteer, stranger] = Array.from({ length: 4 }, browser);
  const register = (client, name) => client('/accounts', post({
    name, email: name.toLowerCase() + '@example.org', password: 'synthetic-test-password',
  }, 201)).then(({ user }) => user.id);
  const owner = await register(organizer, 'Maya');
  await register(outsider, 'Ari');
  const reviewer = store.createAccount('Reviewer', 'reviewer@example.org', 'disabled').id;
  const profile = store.createProfile(owner, { name: 'Example Garden', kind: 'organization', location: 'York, PA' });
  const publish = (input, image) => {
    const draft = store.createProject(owner, { ...input, profileId: profile.id }, image);
    const submitted = store.submitProject(owner, draft.id, draft.version);
    return store.reviewProject(reviewer, draft.id, { version: submitted.version, decision: 'publish' });
  };

  return { store, organizer, outsider, volunteer, stranger, owner, profile, publish,
    setTime: (stamp) => { time = Date.parse(stamp); } };
}

test('the shift practices respect confirmation, timing, dismissal, and privacy', async (t) => {
  const { organizer, outsider, volunteer, stranger, publish, setTime } = await rehearsal(t);
  const projects = [8, 9].map((day) => {
    const date = `2027-01-${String(day).padStart(2, '0')}`;
    return publish({ ...listing, title: 'Prepare garden beds on ' + date, socialEnergy: 'quiet', shift: {
      startLocal: date + 'T10:00', endLocal: date + 'T11:00', timeZone: 'America/New_York',
      welcome: { hostName: 'Maya', entrance: 'Meet at the red gate.', wear: 'Closed-toe shoes', experience: 'beginner', capacity: 3 },
    } }, fixtureShiftImage);
  });
  await volunteer('/shifts/pass', post());
  const passes = [];
  for (const project of projects) {
    const { pass } = await volunteer('/projects/' + project.slug + '/shift/join', post({ name: 'Sam', phone: '717-555-0101' }, 201));
    passes.push(pass);
  }
  const [first, second] = passes;
  const privatePass = (pass) => '/shifts/' + pass.id;
  const ownerShift = (index) => '/mine/projects/' + projects[index].id + '/shift';
  const roster = (index) => ownerShift(index) + '/places/' + passes[index].id;
  const passView = async (pass) => (await volunteer('/shifts?project=' + pass.projectSlug)).passes[0];
  const eligibility = (client = volunteer) => client('/community/practice-invitation');
  await stranger('/shifts/active', { status: 401 });
  await stranger('/community/practice-invitation', { status: 401 });
  assert.deepEqual(await eligibility(outsider), { eligible: false });

  setTime('2027-01-08T14:49:59Z');
  await organizer(roster(0), update());
  assert.equal((await passView(first)).bookends.arrival, false);
  setTime('2027-01-08T14:50:00Z');
  assert.equal((await volunteer('/shifts/active')).pass.bookends.arrival, true);
  await volunteer(privatePass(first) + '/arrival', update());
  assert.equal((await passView(first)).bookends.arrival, true);
  setTime('2027-01-08T15:00:00Z');
  assert.equal((await passView(first)).bookends.arrival, false);
  assert.equal((await passView(first)).bookends.release, false);
  await volunteer(privatePass(first) + '/release', update(undefined, 409));
  setTime('2027-01-08T16:00:00Z');
  await organizer(roster(0) + '/checkout', update());
  const releasedFirst = (await volunteer('/shifts/active')).pass;
  assert.equal(releasedFirst.id, first.id);
  assert.equal(releasedFirst.bookends.release, true);
  assert.equal(releasedFirst.minutes, 60);
  assert.ok(releasedFirst.seedId);
  await outsider(privatePass(first) + '/release', update(undefined, 404));
  await volunteer(privatePass(first) + '/release', update());
  assert.equal((await volunteer(privatePass(first) + '/release', update())).pass.bookends.release, false);
  assert.equal((await passView(first)).bookends.release, false);

  setTime('2027-01-09T14:50:00Z');
  assert.equal((await passView(second)).bookends.arrival, false);
  await organizer(roster(1), update());
  await volunteer(privatePass(second) + '/arrival', update());
  setTime('2027-01-09T16:00:00Z');
  const { checkout } = await organizer(roster(1) + '/checkout', post());
  await organizer(roster(1) + '/checkout/tap', post({ checkoutId: checkout.id }));
  assert.equal((await passView(second)).bookends.release, false);
  await volunteer(privatePass(second) + '/checkout/tap', post({ checkoutId: checkout.id }));
  assert.equal((await passView(second)).bookends.release, true);

  setTime('2027-01-10T15:59:59Z');
  assert.equal((await passView(second)).bookends.release, true);
  setTime('2027-01-10T16:00:00Z');
  assert.equal((await passView(second)).bookends.release, false);
  await volunteer(privatePass(second) + '/release', update(undefined, 409));
  assert.deepEqual(await eligibility(), { eligible: false });
});

test('private seed qualities and community milestones persist without exposing activity', async (t) => {
  const { store, organizer, outsider, volunteer, stranger, owner, profile, publish, setTime } = await rehearsal(t);
  const legacy = publish(listing);
  store.organizationGarden.publish(owner, legacy.id, {
    eventDate: '2027-01-04', outcome: 'Prepared three beds.', volunteerCount: 4, metGoal: true,
  });
  const privateOrganization = store.createProfile(owner, { name: 'A private organization', kind: 'organization' });
  const person = store.createProfile(owner, { name: 'Maya', kind: 'person' });
  const invite = { kind: 'circle', title: 'Sit together in York', location: 'York, PA', date: '2027-01-12',
    timeZone: 'America/New_York', url: 'https://example.org/york-practice', note: 'Starts at 6 PM.', version: 0 };
  const setting = (id) => `/mine/profiles/${id}/practice-invitation`;
  await outsider(setting(profile.id), update(invite, 404));
  await organizer(setting(privateOrganization.id), update(invite, 409));
  await organizer(setting(person.id), update(invite, 404));
  await organizer(setting(profile.id), update({ ...invite, date: '2027-02-30' }, 400));
  await organizer(setting(profile.id), update({ ...invite, url: 'http://example.org' }, 400));
  const { invitation } = await organizer(setting(profile.id), update(invite));
  assert.equal(invitation.visible, true);
  const result = await stranger('/community');
  assert.equal(result.gardens[0].slug, profile.slug);
  assert.equal(result.gardens[0].plotCount, 1);
  assert.equal(result.invitations[0].url, invite.url);
  assert.equal(result.invitations[0].date, invite.date);

  const makeShift = (day) => publish({
    ...listing, title: 'Harvest on January ' + day, socialEnergy: 'parallel',
    shift: { startLocal: `2027-01-${day}T10:00`, endLocal: `2027-01-${day}T11:00`, timeZone: 'America/New_York',
      welcome: { hostName: 'Maya', entrance: 'Red gate', wear: 'Closed-toe shoes', experience: 'beginner', capacity: 3 } },
  }, fixtureShiftImage);
  const shifts = [10, 11, 12].map(makeShift);
  await volunteer('/shifts/pass', post());
  const places = [];
  for (const shift of shifts) {
    const { pass } = await volunteer('/projects/' + shift.slug + '/shift/join', post({ name: 'Sam', phone: '717-555-0101' }, 201));
    places.push(pass.id);
    await organizer(`/mine/projects/${shift.id}/shift/places/${pass.id}`, update());
  }

  const { shiftGuest } = await volunteer('/session');
  const seed = store.recordSupport(shiftGuest.id, { requestId: randomUUID(), projectId: legacy.id, type: 'time', intention: 'nourishment' });
  const seedPath = '/garden/' + seed.id;
  await volunteer(seedPath + '/plant', post({ plot: 1 }));
  await outsider(seedPath + '/water', post({ quality: 'generosity' }, 404));
  for (const date of ['05', '06', '07']) {
    setTime(`2027-01-${date}T16:00:00Z`);
    await volunteer(seedPath + '/water', post({ quality: 'patience' }));
  }
  const harvested = (await volunteer(seedPath + '/harvest', post({}))).seed;
  assert.equal(harvested.quality, 'patience');
  const checkIn = (index) => organizer(`/mine/projects/${shifts[index].id}/shift/places/${places[index]}/checkout`, update());
  setTime('2027-01-10T16:00:00Z');
  await checkIn(0);
  setTime('2027-01-11T16:00:00Z');
  await checkIn(1);
  assert.deepEqual(await volunteer('/community/practice-invitation'), { eligible: false });
  setTime('2027-01-12T16:00:00Z');
  await checkIn(2);
  assert.deepEqual(await volunteer('/community/practice-invitation'), { eligible: false });
  const current = (await volunteer('/shifts?project=' + shifts[2].slug)).passes[0];
  const newestSeed = '/garden/' + current.seedId;
  await volunteer(newestSeed + '/plant', post({ plot: 2, quality: 'generosity' }));
  assert.equal((await volunteer('/garden')).seeds.find(({ id }) => id === current.seedId).quality, 'generosity');
  await volunteer(newestSeed + '/water', post({ quality: 'steadiness' }));
  const retry = (await volunteer(newestSeed + '/water', post({ quality: 'non-harm' }))).seed;
  assert.equal(retry.quality, 'steadiness');
  assert.equal(retry.waters, 1);
  assert.deepEqual(await volunteer('/community/practice-invitation'), { eligible: true });
  assert.deepEqual(await volunteer('/community'), result);
  assert.deepEqual(await outsider('/community/practice-invitation'), { eligible: false });
  assert.doesNotMatch(JSON.stringify(await organizer('/mine/projects/' + shifts[2].id + '/shift')), /eligible|steadiness/u);

  await volunteer(newestSeed + '/reflection', { method: 'PATCH', body: { reflection: 'I noticed how quietly we worked.' } });
  await organizer('/mine/projects/' + shifts[2].id + '/shift/report', update({
    version: 0, outcome: 'Corrected the attendance record.', visible: false, attendance: [{ id: places[2], minutes: 0 }],
  }));
  assert.deepEqual(await volunteer('/community/practice-invitation'), { eligible: false });
  assert.equal((await volunteer('/shifts?project=' + shifts[2].slug)).passes[0].bookends.release, false);
  const journal = (await volunteer('/garden')).seeds.find(({ id }) => id === current.seedId);
  assert.equal(journal.reflection, 'I noticed how quietly we worked.');
  assert.equal(journal.waters, 1);

  const hidden = await organizer(setting(profile.id), { method: 'DELETE', body: { version: invitation.version } });
  assert.equal(hidden.invitation.visible, false);
  assert.deepEqual((await stranger('/community')).invitations, []);
  await organizer(setting(profile.id), update({ ...invite, version: hidden.invitation.version }));
  setTime('2027-01-13T04:59:59Z');
  assert.equal((await stranger('/community')).invitations.length, 1);
  setTime('2027-01-13T05:00:00Z');
  assert.equal((await stranger('/community')).invitations.length, 0);
});

test('older seeds and attendance keep their history when they gain practice fields', () => {
  const folder = mkdtempSync(join(tmpdir(), 'public-horses-practice-'));
  const path = join(folder, 'marketplace.sqlite');
  let time = Date.parse('2027-01-05T12:00:00Z');
  const clock = () => time;
  let store;
  try {
    store = createStore(path, { clock });
    const organizer = store.createAccount('Maya', 'maya@example.org', 'disabled').id;
    const reviewer = store.createAccount('Ari', 'ari@example.org', 'disabled').id;
    const volunteer = store.createAccount('Sam', 'sam@example.org', 'disabled').id;
    const profile = store.createProfile(organizer, { name: 'Example Garden', kind: 'organization' });
    const publish = (input, image) => {
      const draft = store.createProject(organizer, { ...input, profileId: profile.id }, image);
      const submitted = store.submitProject(organizer, draft.id, draft.version);
      return store.reviewProject(reviewer, draft.id, { version: submitted.version, decision: 'publish' });
    };
    const project = publish(listing);
    const olderShift = publish({ ...listing, title: 'Earlier garden shift', socialEnergy: 'parallel', shift: {
      startLocal: '2027-01-08T10:00', endLocal: '2027-01-08T11:00', timeZone: 'America/New_York',
      welcome: { hostName: 'Maya', entrance: 'Red gate', wear: 'Boots', experience: 'beginner', capacity: 2 },
    } }, fixtureShiftImage);
    const pass = store.shifts.passes.join(volunteer, null, olderShift.slug, { name: 'Sam', phone: '717-555-0101' });
    store.shifts.confirmPlace(organizer, olderShift.id, pass.id);
    const seed = store.recordSupport(volunteer, { requestId: randomUUID(), projectId: project.id, type: 'time', intention: 'health' });
    store.updateSeedReflection(volunteer, seed.id, 'We shared the work.');
    store.close();
    store = null;
    const before = new DatabaseSync(path);
    try {
      before.exec('ALTER TABLE seeds DROP COLUMN quality; DROP TABLE shift_release_dismissals; DROP TABLE practice_invitations;');
      before.prepare('DELETE FROM shift_welcomes WHERE project_id = ?').run(olderShift.id);
      before.prepare('DELETE FROM shift_checkins WHERE offer_id = ?').run(pass.id);
      before.prepare('UPDATE volunteer_offers SET served_minutes = 60 WHERE id = ?').run(pass.id);
      before.prepare(`INSERT INTO shift_reports(project_id, outcome, visible, version, recorded_at)
        VALUES (?, 'Prepared the soil.', 0, 1, '2027-01-08T16:00:00.000Z')`).run(olderShift.id);
    } finally {
      before.close();
    }
    store = createStore(path, { clock });
    assert.equal(store.listSeeds(volunteer)[0].quality, '');
    store.plantSeed(volunteer, seed.id, 1, 'non-harm');
    store.close();
    store = createStore(path, { clock });
    const after = store.listSeeds(volunteer)[0];
    assert.equal(after.intention, 'health');
    assert.equal(after.quality, 'non-harm');
    assert.equal(after.reflection, 'We shared the work.');
    time = Date.parse('2027-01-10T17:00:00Z');
    assert.equal(store.shifts.passes.list(volunteer, olderShift.slug)[0].bookends.release, false);
    store.shifts.saveReport(organizer, olderShift.id, {
      version: 1, outcome: 'Prepared three beds.', visible: false, attendance: [{ id: pass.id, minutes: 60 }],
    });
    assert.equal(store.shifts.passes.list(volunteer, olderShift.slug)[0].bookends.release, false);
    assert.equal(store.shifts.passes.list(volunteer, olderShift.slug)[0].minutes, 60);
  } finally {
    store?.close();
    for (const suffix of ['', '-shm', '-wal']) rmSync(path + suffix, { force: true });
    rmdirSync(folder);
  }
});
