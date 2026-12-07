import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { seedDemo } from '../server/demo.js';
import { createApp } from '../server/index.js';
import { createStore } from '../server/store.js';

const clock = () => Date.parse('2027-01-07T12:00:00Z');
const request = {
  title: 'Sort boxes at the pantry',
  location: 'York, PA',
  summary: 'Sort groceries before the Saturday pickup.',
  story: 'Our team packs grocery bags for neighbors each week.',
  field: 'nourishment',
  endsAt: '2027-02-20',
  proofUrl: 'https://pantry.example.org/saturday',
  needs: [{ type: 'time', detail: 'Help for one hour on Saturday.', url: 'https://pantry.example.org/help' }],
};

async function running(t) {
  const store = createStore(':memory:', { clock });
  const server = createApp({ store }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => {
    store.close();
    if (error) reject(error);
    else resolve();
  })));
  const api = `http://127.0.0.1:${server.address().port}/api`;

  function client(member) {
    const token = member && randomBytes(32).toString('hex');
    if (token) store.startSession(member.id, createHash('sha256').update(token).digest('hex'), 60_000);
    return async (path, { method = 'GET', body, status = 200 } = {}) => {
      const response = await fetch(api + path, {
        method,
        headers: {
          ...(token ? { Cookie: `ph_session=${token}` } : {}),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = await response.json();
      assert.equal(response.status, status, JSON.stringify(data));
      return data;
    };
  }

  function account(name, reviewer = false) {
    const email = `${name.toLowerCase()}@accounts.example.org`;
    const user = store.createAccount(name, email, 'disabled');
    return client(reviewer ? store.setReviewer(email) : user);
  }

  return { account, guest: client() };
}

test('only the owner can edit a profile or use it on a project', async (t) => {
  const { account, guest } = await running(t);
  const owner = account('Organizer');
  const stranger = account('Stranger');
  await guest('/mine/profiles', { status: 401 });
  const create = { method: 'POST', body: { kind: 'person', name: 'Mira Ortiz' } };
  const { profile } = await owner('/mine/profiles', { ...create, status: 201 });
  await owner('/mine/profiles', { ...create, status: 409 });
  await owner('/mine/profiles', {
    method: 'POST', body: { kind: 'organization', name: 'Unusable link', websiteUrl: 'http://example.org' },
    status: 400,
  });
  assert.deepEqual((await stranger('/mine/profiles')).profiles, []);
  await guest(`/profiles/${profile.slug}`, { status: 404 });
  const path = `/mine/profiles/${profile.id}`;
  const update = { method: 'PATCH', body: { version: profile.version, bio: 'I organize pantry shifts.' } };
  await stranger(path, { ...update, status: 404 });
  await stranger('/projects', { method: 'POST', body: { ...request, profileId: profile.id }, status: 404 });
  await owner(path, { ...update, body: { ...update.body, kind: 'organization' }, status: 400 });
  const { profile: revised } = await owner(path, update);
  assert.equal(revised.name, profile.name);
  assert.equal(revised.slug, profile.slug);
  assert.equal(revised.version, 2);
  assert.equal(revised.bio, update.body.bio);
  await owner(path, { ...update, status: 409 });

  const { project: draft } = await owner('/projects', {
    method: 'POST', body: { ...request, profileId: profile.id }, status: 201,
  });
  await owner(path, { method: 'PATCH', body: { name: 'Mira Reyes', version: 2 } });
  const { projects: [current] } = await owner('/mine/projects');
  assert.equal(current.organization, 'Mira Reyes');
  const { project: saved } = await owner(`/mine/projects/${draft.id}`, {
    method: 'PATCH', body: { ...request, organization: current.organization, version: draft.version },
  });
  assert.equal(saved.profile.id, profile.id);
  assert.equal(saved.profile.kind, 'person');
});

test('the account alone can save and replace its volunteer preferences', async (t) => {
  const { account, guest } = await running(t);
  const volunteer = account('Volunteer');
  const another = account('Another');
  await guest('/mine/volunteer', { status: 401 });
  await guest('/mine/volunteer', { method: 'PUT', body: {}, status: 401 });
  assert.equal((await volunteer('/mine/volunteer')).profile, null);
  await volunteer('/mine/volunteer', { method: 'PUT', body: { mode: 'local' }, status: 400 });
  await volunteer('/mine/volunteer', { method: 'PUT', body: { types: ['unknown'] }, status: 400 });
  const input = { mode: 'local', types: ['time'], fields: ['health'], placeId: 'ne-1159150487' };
  const { profile } = await volunteer('/mine/volunteer', { method: 'PUT', body: input });
  assert.equal(profile.place.id, input.placeId);
  assert.deepEqual((await volunteer('/mine/volunteer')).profile, profile);
  assert.equal((await another('/mine/volunteer')).profile, null);
  const updated = await volunteer('/mine/volunteer', {
    method: 'PUT', body: { mode: 'online', types: ['skills', 'supplies'], placeId: input.placeId },
  });
  assert.deepEqual(updated.profile, {
    mode: 'online', types: ['skills', 'supplies'], fields: [], placeId: null, place: null,
    maxMinutes: null, availability: '', skills: '',
  });
  assert.deepEqual((await volunteer('/mine/volunteer')).profile, updated.profile);
  const expanded = await volunteer('/mine/volunteer', { method: 'PUT', body: {
    mode: 'online', types: ['skills', 'supplies'], maxMinutes: 45, availability: 'Saturday mornings', skills: 'Editing',
  } });
  assert.equal(expanded.profile.maxMinutes, 45);
  const fromGuide = await volunteer('/mine/volunteer', { method: 'PUT', body: {
    mode: '', types: ['funding', 'time'], fields: ['health'],
  } });
  assert.deepEqual(fromGuide.profile, {
    mode: '', types: ['funding', 'time'], fields: ['health'], placeId: null, place: null,
    maxMinutes: 45, availability: 'Saturday mornings', skills: 'Editing',
  });
  assert.deepEqual((await volunteer('/mine/volunteer')).offers, []);
});

test('retrying a guided profile save returns the existing profile for that account', async (t) => {
  const { account } = await running(t);
  const owner = account('Organizer');
  const other = account('Another');
  const body = { kind: 'organization', name: 'Example Organization', requestId: randomUUID() };
  const { profile } = await owner('/mine/profiles', { method: 'POST', body, status: 201 });
  const replay = await owner('/mine/profiles', { method: 'POST', body, status: 201 });
  assert.equal(replay.profile.id, profile.id);
  assert.deepEqual((await owner('/mine/profiles')).profiles.map(({ id }) => id), [profile.id]);
  await owner('/mine/profiles', { method: 'POST', body: { ...body, name: 'Different name' }, status: 409 });
  const second = await other('/mine/profiles', { method: 'POST', body, status: 201 });
  assert.notEqual(second.profile.id, profile.id);
});

test('publication exposes the profile revision reviewed with each project', async (t) => {
  const { account, guest } = await running(t);
  const owner = account('Organizer');
  const reviewer = account('Reviewer', true);
  const { profile } = await owner('/mine/profiles', {
    method: 'POST', status: 201, body: {
      kind: 'organization', name: 'Sample Food Pantry', bio: 'We serve our neighbors.',
      location: 'York, PA', websiteUrl: 'https://pantry.example.org',
    },
  });
  const profilePath = `/profiles/${profile.slug}`;
  const firstProject = { ...request, profileId: profile.id, listingType: 'volunteer', schedule: 'Saturdays' };
  const { project: draft } = await owner('/projects', { method: 'POST', status: 201, body: firstProject });
  const ownProject = `/mine/projects/${draft.id}`;
  const { project: submitted } = await owner(ownProject + '/submit', {
    method: 'POST', body: { version: draft.version },
  });
  await guest(profilePath, { status: 404 });
  const { profile: revised } = await owner(`/mine/profiles/${profile.id}`, {
    method: 'PATCH', body: { version: 1, name: 'Sample Community Pantry', websiteUrl: 'https://community.example.org' },
  });
  assert.equal(revised.version, 2);
  const queue = await reviewer('/review');
  assert.deepEqual(queue.projects[0].profile, profile);
  assert.equal(queue.projects[0].schedule, firstProject.schedule);

  const { project: approved } = await reviewer(`/review/${draft.id}`, {
    method: 'POST', body: { version: submitted.version, decision: 'publish' },
  });
  const page = await guest(profilePath);
  assert.deepEqual(page.profile, profile);
  assert.equal(page.profile.websiteUrl, 'https://pantry.example.org/');
  assert.equal(page.projects[0].listingType, 'volunteer');
  assert.equal(page.projects[0].proofUrl, undefined);
  assert.equal(JSON.stringify(page).includes('@accounts.example.org'), false);

  const { project: event } = await owner('/projects', {
    method: 'POST', status: 201, body: {
      ...request, title: 'Monthly pantry orientation', profileId: profile.id, listingType: 'event',
      schedule: 'First Friday of every month',
    },
  });
  const { project: eventSubmitted } = await owner(`/mine/projects/${event.id}/submit`, {
    method: 'POST', body: { version: event.version },
  });
  await reviewer(`/review/${event.id}`, {
    method: 'POST', body: { version: eventSubmitted.version, decision: 'publish' },
  });
  const updatedPage = await guest(profilePath);
  assert.deepEqual(updatedPage.profile, revised);
  assert.equal(updatedPage.projects.find((item) => item.id === event.id).listingType, 'event');
  await owner(ownProject + '/close', { method: 'POST', body: { version: approved.version } });
  const { project: closed } = await guest(`/projects/${draft.slug}`);
  assert.deepEqual(closed.profile, profile);
  assert.deepEqual((await guest(profilePath)).projects.map(({ id }) => id), [event.id]);
});

test('an organizer publishes a plot per completed session and exposes only the event report', async (t) => {
  const { account, guest } = await running(t);
  const owner = account('Organizer');
  const reviewer = account('Reviewer', true);
  const volunteer = account('Volunteer');
  const { profile } = await owner('/mine/profiles', {
    method: 'POST', status: 201, body: { kind: 'organization', name: 'Sample Yoga Circle' },
  });
  const { profile: unrelated } = await owner('/mine/profiles', {
    method: 'POST', status: 201, body: { kind: 'organization', name: 'Another Organization' },
  });
  const { profile: person } = await owner('/mine/profiles', {
    method: 'POST', status: 201, body: { kind: 'person', name: 'Sample Organizer' },
  });

  async function draftFor(profileId, title) {
    const { project } = await owner('/projects', {
      method: 'POST', status: 201, body: { ...request, profileId, title, listingType: 'event', schedule: 'Thursday evenings' },
    });
    return project;
  }

  async function publish(draft) {
    const { project: submitted } = await owner('/mine/projects/' + draft.id + '/submit', {
      method: 'POST', body: { version: draft.version },
    });
    const { project } = await reviewer('/review/' + draft.id, {
      method: 'POST', body: { version: submitted.version, decision: 'publish' },
    });
    return project;
  }

  const event = await draftFor(profile.id, 'Help set out chairs for yoga');
  const plots = '/mine/projects/' + event.id + '/garden-plots';
  const profilePath = '/profiles/' + profile.slug;
  const body = {
    eventDate: '2027-01-06', startTime: '17:00', outcome: 'Twelve neighbors attended a free chair yoga class.',
    volunteerCount: 4, nextProjectId: '', metGoal: true,
  };
  await guest(plots, { status: 401 });
  await owner(plots, { method: 'POST', body, status: 404 });
  const approved = await publish(event);
  const next = await publish(await draftFor(profile.id, 'Help at the next chair yoga class'));
  const otherListing = await publish(await draftFor(unrelated.id, 'Welcome guests at another event'));
  const personalListing = await publish(await draftFor(person.id, 'A personal event'));
  await owner('/mine/projects/' + personalListing.id + '/garden-plots', { method: 'POST', body, status: 404 });
  assert.equal((await guest('/profiles/' + person.slug)).garden, undefined);
  assert.deepEqual((await guest(profilePath)).garden, []);
  await reviewer(plots, { status: 404 });
  await volunteer(plots, { method: 'POST', body, status: 404 });
  for (const invalid of [
    { metGoal: false }, { eventDate: '2027-01-08' }, { eventDate: '2026-02-30' },
    { startTime: '27:10' }, { volunteerCount: -1 }, { volunteerCount: 1.5 }, { nextProjectId: otherListing.id },
  ]) await owner(plots, { method: 'POST', body: { ...body, ...invalid }, status: 400 });

  const { seed } = await volunteer('/support', { method: 'POST', status: 201, body: {
    projectId: event.id, requestId: randomUUID(), type: 'time', intention: 'health', note: 'Private journal example.',
  } });
  await volunteer('/garden/' + seed.id + '/confirmation', { method: 'POST', body: { note: 'Private confirmation request.' } });
  await owner('/mine/service-confirmations/' + seed.id, { method: 'POST', body: { status: 'confirmed' } });
  await volunteer('/projects/' + event.slug + '/feedback', {
    method: 'POST', body: { experience: 'helped', note: 'Private feedback example.' },
  });

  const report = { ...body, nextProjectId: next.id };
  const { plot } = await owner(plots, { method: 'POST', body: report, status: 201 });
  const repeat = await owner(plots, { method: 'POST', body: report, status: 201 });
  assert.deepEqual(repeat.plot, plot);
  await owner(plots, { method: 'POST', body: { ...report, volunteerCount: 2 }, status: 409 });
  const second = await owner(plots, {
    method: 'POST', status: 201, body: { ...body, startTime: '19:00', volunteerCount: 2, outcome: 'The evening class also went ahead.' },
  });
  assert.notEqual(second.plot.id, plot.id);
  assert.equal((await guest(profilePath)).garden.length, 2);

  const page = await guest(profilePath);
  assert.deepEqual(page.garden.find(({ id }) => id === plot.id), {
    id: plot.id, title: event.title, field: event.field, eventDate: report.eventDate, startTime: report.startTime,
    volunteerCount: 4, outcome: report.outcome, nextProjectSlug: next.slug,
  });
  assert.doesNotMatch(JSON.stringify(page), /Private (journal|confirmation|feedback)|@accounts\.example\.org/u);
  assert.deepEqual((await guest('/profiles/' + unrelated.slug)).garden, []);

  const path = plots + '/' + plot.id;
  const edit = { ...report, version: plot.version, volunteerCount: 5, visible: true };
  await volunteer(path, { method: 'PATCH', body: edit, status: 404 });
  await owner('/mine/projects/' + next.id + '/garden-plots/' + plot.id, { method: 'PATCH', body: edit, status: 404 });
  const { plot: changed } = await owner(path, { method: 'PATCH', body: edit });
  assert.equal(changed.version, plot.version + 1);
  assert.equal((await guest(profilePath)).garden.find(({ id }) => id === plot.id).volunteerCount, 5);
  await owner(path, { method: 'PATCH', body: { ...edit, volunteerCount: 6 }, status: 409 });
  await owner('/mine/projects/' + approved.id + '/close', { method: 'POST', body: { version: approved.version, fulfilled: true } });
  await owner('/mine/projects/' + next.id + '/close', { method: 'POST', body: { version: next.version } });
  assert.equal((await guest(profilePath)).garden.find(({ id }) => id === plot.id).nextProjectSlug, null);
  const hide = { ...edit, version: changed.version, visible: false };
  const { plot: hidden } = await owner(path, { method: 'PATCH', body: hide });
  assert.equal((await owner(plots)).plots.find(({ id }) => id === plot.id).visible, false);
  assert.deepEqual((await guest(profilePath)).garden.map(({ id }) => id), [second.plot.id]);
  const retry = await owner(plots, { method: 'POST', status: 201, body: { ...report, volunteerCount: 5 } });
  assert.deepEqual(retry.plot, hidden);
  const { plot: restored } = await owner(path, { method: 'PATCH', body: { ...edit, version: hidden.version } });
  assert.equal(restored.visible, true);
  assert.equal((await guest(profilePath)).garden.length, 2);
});

test('demo profiles stay private outside demo mode and keep their URLs across instances', () => {
  let stamp = clock();
  const store = createStore(':memory:', { clock: () => stamp });
  const otherInstance = createStore(':memory:', { clock });
  try {
    seedDemo(store);
    seedDemo(otherInstance);
    const projects = store.listPublic(true);
    assert.ok(projects.length > 0);
    for (const project of projects) {
      const { profile } = project;
      assert.equal(profile.demo, true);
      assert.throws(() => store.getPublicProfile(profile.slug), { status: 404 });
      const page = otherInstance.getPublicProfile(profile.slug, true);
      assert.deepEqual(page.profile, profile);
      assert.ok(page.projects.some(({ id }) => id === project.id));
    }
    const chairYoga = projects.find(({ slug }) => slug === 'help-set-up-chair-yoga');
    assert.equal(chairYoga.shift.crew, 'Welcome crew');
    assert.equal(chairYoga.shift.bring, 'A water bottle');
    assert.equal(chairYoga.effortMinutes, 45);
    assert.equal(chairYoga.acceptsOffers, false);
    assert.deepEqual(otherInstance.getPublic(chairYoga.slug, true).shift, chairYoga.shift);
    const { garden } = store.getPublicProfile(chairYoga.profile.slug, true);
    assert.deepEqual(garden.map(({ volunteerCount }) => volunteerCount), [13, 8, 4]);
    assert.ok(garden.every(({ nextProjectSlug, outcome }) => nextProjectSlug === chairYoga.slug && outcome));
    assert.deepEqual(otherInstance.getPublicProfile(chairYoga.profile.slug, true).garden, garden);
    stamp += 8 * 86_400_000;
    assert.equal(store.getPublic(chairYoga.slug, true).open, false);
    seedDemo(store);
    const renewed = store.getPublic(chairYoga.slug, true);
    assert.equal(renewed.open, true);
    assert.ok(renewed.shift.startsAt > chairYoga.shift.startsAt);
    assert.deepEqual(store.getPublicProfile(chairYoga.profile.slug, true).garden, garden);
    assert.throws(() => store.organizationGarden.forListing('demo-organizer', chairYoga.id), { status: 404 });
    assert.deepEqual(store.listPublic(), []);
  } finally {
    store.close();
    otherInstance.close();
  }
});

test('an existing database gains shared legacy profiles and keeps its review and garden records', () => {
  const folder = mkdtempSync(join(tmpdir(), 'public-horses-profiles-'));
  const path = join(folder, 'marketplace.sqlite');
  try {
    const setup = createStore(path, { clock });
    let owner, approved, seed;
    try {
      owner = setup.createAccount('Organizer', 'organizer@example.org', 'disabled');
      const reviewer = setup.createAccount('Reviewer', 'reviewer@example.org', 'disabled');
      const legacy = { ...request, organization: 'Neighborhood Pantry' };
      const first = setup.createProject(owner.id, legacy);
      setup.createProject(owner.id, { ...legacy, title: 'Pack a second delivery' });
      const submitted = setup.submitProject(owner.id, first.id, first.version);
      approved = setup.reviewProject(reviewer.id, first.id, {
        version: submitted.version, decision: 'publish', note: 'Confirmed pantry information.',
      });
      seed = setup.recordSupport(reviewer.id, {
        projectId: first.id, requestId: randomUUID(), type: 'time', intention: 'nourishment', note: 'Packed groceries.',
      });
    } finally {
      setup.close();
    }

    // Remove only the schema additions to reproduce the earlier on-disk layout.
    const legacy = new DatabaseSync(path);
    try {
      legacy.exec(`PRAGMA foreign_keys = ON; DROP TABLE project_profiles; DROP TABLE profile_revisions;
        DROP TABLE profiles; DROP INDEX projects_owner_identity;`);
    } finally {
      legacy.close();
    }

    let migratedProfile;
    for (let iteration = 0; iteration < 2; iteration += 1) {
      const store = createStore(path, { clock });
      try {
        const projects = store.listOwned(owner.id);
        const profiles = store.listOwnedProfiles(owner.id);
        assert.equal(projects.length, 2);
        assert.equal(profiles.length, 1);
        const [profile] = profiles;
        assert.equal(profile.name, 'Neighborhood Pantry');
        assert.equal(profile.kind, 'organization');
        assert.ok(projects.every((project) => project.profile.id === profile.id));
        const previous = projects.find(({ id }) => id === approved.id);
        assert.equal(previous.reviewNote, approved.reviewNote);
        assert.equal(previous.version, approved.version);
        assert.deepEqual(store.getPublicProfile(profile.slug).projects.map(({ id }) => id), [approved.id]);
        const reviewer = store.accountCredentials('reviewer@example.org');
        assert.deepEqual(store.listSeeds(reviewer.id), [seed]);
        if (migratedProfile) assert.deepEqual(profile, migratedProfile);
        migratedProfile = profile;
      } finally {
        store.close();
      }
    }
  } finally {
    for (const file of ['marketplace.sqlite', 'marketplace.sqlite-shm', 'marketplace.sqlite-wal']) {
      rmSync(join(folder, file), { force: true });
    }
    rmdirSync(folder);
  }
});
