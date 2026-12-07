import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createApp } from '../server/index.js';
import { seedDemo } from '../server/demo.js';
import { createStore } from '../server/store.js';
import { matchOpportunities } from '../shared/volunteering.js';

const fullDay = 86_400_000;
const password = 'synthetic-long-password';
const request = {
  title: 'Pantry needs a winter delivery',
  organization: 'Example Neighborhood Pantry',
  location: 'York, PA',
  summary: 'Help our weekend crew pack groceries.',
  story: 'We pack and distribute grocery bags every Saturday.',
  field: 'nourishment',
  endsAt: '2027-01-25',
  proofUrl: 'https://pantry.example.org/about',
  needs: [
    { type: 'funding', detail: 'Give directly for grocery staples.', url: 'https://pantry.example.org/give' },
    { type: 'time', detail: 'Help sort groceries on Saturday.', url: 'https://pantry.example.org/help' },
  ],
};

async function running(t, { demo = false } = {}) {
  let now = Date.parse('2027-01-07T12:00:00Z');
  const store = createStore(':memory:', { clock: () => now });
  if (demo) seedDemo(store);
  const server = createApp({ store, demo }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => {
    store.close();
    if (error) reject(error);
    else resolve();
  })));
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  function client() {
    let cookie;
    return async (path, { method = 'GET', body, expect = 200, origin, cookieOverride } = {}) => {
      const requestCookie = cookieOverride ?? cookie;
      const response = await fetch(base + path, {
        method,
        headers: {
          ...(requestCookie ? { Cookie: requestCookie } : {}),
          ...(origin ? { Origin: origin } : {}),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = response.headers.get('content-type')?.startsWith('image/')
        ? Buffer.from(await response.arrayBuffer())
        : await response.json();
      if (expect) assert.equal(response.status, expect, JSON.stringify(data));
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';', 1)[0];
      return { data, response };
    };
  }
  return { client, store, nextDay: () => { now += fullDay; }, setTime: (value) => { now = Date.parse(value); } };
}

async function signup(client, name, email = name.toLowerCase() + '@example.org') {
  await client('/accounts', { method: 'POST', body: { name, email, password }, expect: 0 })
    .then(({ response }) => assert.ok(response.ok));
  return email;
}

async function publishListing(owner, reviewer, input = request) {
  const { data: { project: draft } } = await owner('/projects', { method: 'POST', body: input, expect: 201 });
  const { data: { project: submitted } } = await owner('/mine/projects/' + draft.id + '/submit', {
    method: 'POST', body: { version: draft.version },
  });
  const { data: { project } } = await reviewer('/review/' + draft.id, {
    method: 'POST', body: { version: submitted.version, decision: 'publish' },
  });
  return project;
}

test('an organizer submits, gets feedback, and a different reviewer publishes the current version', async (t) => {
  const { client, store } = await running(t);
  const guest = client();
  const owner = client();
  const reviewer = client();
  const ownerEmail = await signup(owner, 'Organizer');
  const reviewerEmail = await signup(reviewer, 'Reviewer');
  store.setReviewer(ownerEmail);
  store.setReviewer(reviewerEmail);
  await owner('/projects', { method: 'POST', body: { ...request, volunteerFit: 'x'.repeat(401) }, expect: 400 });
  const volunteerFit = 'If you like working with a small crew, we’d love to have you. First-timers are welcome.';
  const { data: { project: draft } } = await owner('/projects', {
    method: 'POST', body: { ...request, volunteerFit: `  ${volunteerFit}  ` }, expect: 201,
  });
  assert.equal(draft.status, 'draft');
  assert.equal(draft.completion, '');
  assert.equal(draft.volunteerFit, volunteerFit);
  assert.deepEqual((await guest('/projects')).data.projects, []);
  await guest('/projects/' + draft.slug, { expect: 404 });
  const mine = '/mine/projects/' + draft.id;
  const review = '/review/' + draft.id;
  assert.ok(!(await reviewer(mine, { method: 'PATCH', body: { ...request, version: draft.version }, expect: 0 })).response.ok);
  const { data: { project: submitted } } = await owner(mine + '/submit', { method: 'POST', body: { version: draft.version } });
  assert.deepEqual((await owner('/review')).data.projects, []);
  assert.ok(!(await owner(review, { method: 'POST', body: { version: submitted.version, decision: 'publish', note: 'Tried self-review.' }, expect: 0 })).response.ok);
  const { data: { project: held } } = await reviewer(review, {
    method: 'POST', body: { version: submitted.version, decision: 'changes_requested', note: 'Add the confirmed day.' },
  });
  assert.equal(held.status, 'changes_requested');
  const { data: { project: edited } } = await owner(mine, { method: 'PATCH', body: { ...request, version: held.version } });
  assert.equal(edited.volunteerFit, volunteerFit);
  const { data: { project: cleared } } = await owner(mine, {
    method: 'PATCH', body: { ...request, version: edited.version, volunteerFit: '  ' },
  });
  assert.equal(cleared.volunteerFit, '');
  const { data: { project: restored } } = await owner(mine, {
    method: 'PATCH', body: { ...request, version: cleared.version, volunteerFit },
  });
  const { data: { project: current } } = await owner(mine + '/submit', { method: 'POST', body: { version: restored.version } });
  assert.equal((await reviewer('/review')).data.projects[0].volunteerFit, volunteerFit);
  await guest('/projects/' + draft.slug, { expect: 404 });
  await reviewer(review, { method: 'POST', body: { version: submitted.version, decision: 'publish', note: 'Outdated.' }, expect: 409 });
  const { data: { project: published } } = await reviewer(review, {
    method: 'POST', body: { version: current.version, decision: 'publish', note: 'Verified the official ask.' },
  });
  const publicCard = (await guest('/projects/' + draft.slug)).data.project;
  assert.equal(publicCard.title, request.title);
  assert.equal(publicCard.volunteerFit, volunteerFit);
  assert.equal(publicCard.open, true);
  assert.equal('proofUrl' in publicCard, false);
  assert.equal('reviewNote' in publicCard, false);
  const { data: { project: closed } } = await owner(mine + '/close', { method: 'POST', body: { version: published.version } });
  assert.equal(closed.status, 'closed');
  assert.equal(closed.fulfilledAt, null);
  assert.equal(closed.closedAt, '2027-01-07T12:00:00.000Z');
  const { data: { projects: owned } } = await owner('/mine/projects');
  assert.equal(owned.find(({ id }) => id === draft.id).closedAt, closed.closedAt);
  assert.deepEqual((await guest('/projects')).data.projects, []);
  const { data: { project: publicClosed } } = await guest('/projects/' + draft.slug);
  assert.equal(publicClosed.open, false);
  assert.equal('closedAt' in publicClosed, false);
});

test('only the organizer can confirm fulfillment and a supporter can record help afterward', async (t) => {
  const { client, store } = await running(t);
  const guest = client();
  const owner = client();
  const reviewer = client();
  const supporter = client();
  await signup(owner, 'Organizer');
  store.setReviewer(await signup(reviewer, 'Reviewer'));
  await signup(supporter, 'Supporter');

  await owner('/projects', { method: 'POST', body: { ...request, completion: 'x'.repeat(281) }, expect: 400 });
  const completion = 'The crew sorts all boxes and clears the table.';
  const { data: { project: draft } } = await owner('/projects', {
    method: 'POST', body: { ...request, completion }, expect: 201,
  });
  const mine = '/mine/projects/' + draft.id;
  const publicPath = '/projects/' + draft.slug;
  const service = {
    projectId: draft.id, type: 'time', intention: 'nourishment', note: 'I sorted the donations.', requestId: randomUUID(),
  };
  await supporter('/support', { method: 'POST', body: service, expect: 404 });
  await owner(mine + '/close', { method: 'POST', body: { version: draft.version, fulfilled: true }, expect: 409 });

  const { data: { project: edited } } = await owner(mine, {
    method: 'PATCH', body: { ...request, version: draft.version, summary: 'Sort the Saturday donations.' },
  });
  assert.equal(edited.completion, completion);
  const { data: { project: submitted } } = await owner(mine + '/submit', {
    method: 'POST', body: { version: edited.version },
  });
  const { data: { projects: queue } } = await reviewer('/review');
  assert.equal(queue[0].completion, completion);
  const { data: { project: published } } = await reviewer('/review/' + draft.id, {
    method: 'POST', body: { version: submitted.version, decision: 'publish' },
  });
  const { data: { project: publicProject } } = await guest(publicPath);
  assert.equal(publicProject.completion, completion);
  assert.equal(publicProject.fulfilledAt, null);
  assert.deepEqual(publicProject.needs, request.needs);

  const closure = { version: published.version, fulfilled: true };
  await reviewer(mine + '/close', { method: 'POST', body: closure, expect: 404 });
  await owner(mine + '/close', { method: 'POST', body: { ...closure, version: submitted.version }, expect: 409 });
  await owner(mine + '/close', { method: 'POST', body: { ...closure, fulfilled: 'true' }, expect: 400 });
  const { data: { project: fulfilled } } = await owner(mine + '/close', { method: 'POST', body: closure });
  assert.equal(fulfilled.status, 'closed');
  assert.equal(fulfilled.fulfilledAt, '2027-01-07T12:00:00.000Z');
  assert.deepEqual((await guest('/projects')).data.projects, []);
  const { data: { project: closed } } = await guest(publicPath);
  assert.equal(closed.open, false);
  assert.equal(closed.fulfilledAt, fulfilled.fulfilledAt);
  assert.ok(closed.needs.every(({ url }) => url === null));

  const { data: { seed } } = await supporter('/support', { method: 'POST', body: service, expect: 201 });
  assert.equal(seed.note, service.note);
  assert.equal(seed.reflection, '');
  const replay = await supporter('/support', { method: 'POST', body: service, expect: 201 });
  assert.equal(replay.data.seed.id, seed.id);
  assert.deepEqual((await supporter('/garden')).data.seeds.map(({ id }) => id), [seed.id]);
});

test('the listing owner can verify a shared act of service on the volunteer’s existing seed', async (t) => {
  const { client, store, nextDay } = await running(t);
  const guest = client();
  const owner = client();
  const reviewer = client();
  const volunteer = client();
  await signup(owner, 'Organizer');
  store.setReviewer(await signup(reviewer, 'Reviewer'));
  await signup(volunteer, 'Volunteer');

  const { data: { project: draft } } = await owner('/projects', { method: 'POST', body: request, expect: 201 });
  const mine = '/mine/projects/' + draft.id;
  const { data: { project: submitted } } = await owner(mine + '/submit', {
    method: 'POST', body: { version: draft.version },
  });
  const { data: { project: published } } = await reviewer('/review/' + draft.id, {
    method: 'POST', body: { version: submitted.version, decision: 'publish' },
  });
  const service = {
    projectId: draft.id, type: 'time', intention: 'nourishment', note: 'My private service note', requestId: randomUUID(),
  };
  const { data: { seed } } = await volunteer('/support', { method: 'POST', body: service, expect: 201 });
  const gardenSeed = '/garden/' + seed.id;
  const requestPath = gardenSeed + '/confirmation';
  const queuePath = '/mine/service-confirmations';
  const decisionPath = queuePath + '/' + seed.id;
  const share = { note: 'I sorted boxes on Saturday.' };
  const observation = 'My private observation';

  assert.equal(seed.canRequestConfirmation, true);
  assert.equal(seed.confirmation, null);
  await guest(queuePath, { expect: 401 });
  assert.deepEqual((await owner(queuePath)).data.requests, []);
  await volunteer(gardenSeed + '/plant', { method: 'POST', body: { plot: 1 } });
  await volunteer(gardenSeed + '/water', { method: 'POST', body: {} });
  await volunteer(gardenSeed + '/reflection', { method: 'PATCH', body: { reflection: observation } });

  await guest(requestPath, { method: 'POST', body: share, expect: 401 });
  await owner(requestPath, { method: 'POST', body: share, expect: 404 });
  await volunteer(requestPath, { method: 'POST', body: { note: 'x'.repeat(301) }, expect: 400 });
  const { data: { seed: pending } } = await volunteer(requestPath, { method: 'POST', body: share });
  assert.equal(pending.confirmation.status, 'pending');
  assert.equal(pending.canRequestConfirmation, false);
  assert.deepEqual((await volunteer(requestPath, { method: 'POST', body: share })).data.seed, pending);
  await volunteer(requestPath, { method: 'POST', body: { note: 'Changed note' }, expect: 409 });
  assert.deepEqual((await owner(queuePath)).data.requests, [{
    id: seed.id, note: share.note, requestedAt: pending.confirmation.requestedAt,
    projectTitle: draft.title, type: 'time', volunteerName: 'Volunteer',
  }]);
  assert.deepEqual((await reviewer(queuePath)).data.requests, []);
  assert.deepEqual((await volunteer(queuePath)).data.requests, []);
  assert.deepEqual((await owner('/garden')).data.seeds, []);

  const decision = { status: 'confirmed', note: 'Your help let us prepare ten deliveries.' };
  await guest(decisionPath, { method: 'POST', body: decision, expect: 401 });
  await reviewer(decisionPath, { method: 'POST', body: decision, expect: 404 });
  await volunteer(decisionPath, { method: 'POST', body: decision, expect: 404 });
  await owner(decisionPath, { method: 'POST', body: { status: 'pending' }, expect: 400 });
  await owner(mine + '/close', { method: 'POST', body: { version: published.version } });
  nextDay();
  const { data: { confirmation } } = await owner(decisionPath, { method: 'POST', body: decision });
  assert.deepEqual(confirmation, { id: seed.id, status: 'confirmed' });
  assert.deepEqual((await owner(decisionPath, { method: 'POST', body: decision })).data.confirmation, confirmation);
  await owner(decisionPath, { method: 'POST', body: { status: 'unable' }, expect: 409 });
  assert.deepEqual((await owner(queuePath)).data.requests, []);
  const { data: { seeds } } = await volunteer('/garden');
  assert.deepEqual(seeds, [{
    ...pending,
    confirmation: {
      ...pending.confirmation, status: 'confirmed', decidedAt: '2027-01-08T12:00:00.000Z', organizerNote: decision.note,
    },
  }]);
  assert.equal(seeds[0].note, service.note);
  assert.equal(seeds[0].intention, service.intention);
  assert.equal(seeds[0].reflection, observation);
  assert.equal(seeds[0].plot, 1);
  assert.equal(seeds[0].waters, 1);

  const { data: { seed: ownSeed } } = await owner('/support', { method: 'POST', body: service, expect: 201 });
  assert.equal(ownSeed.canRequestConfirmation, false);
  await owner('/garden/' + ownSeed.id + '/confirmation', { method: 'POST', body: share, expect: 403 });

  const { data: { seed: another } } = await volunteer('/support', {
    method: 'POST', body: { ...service, requestId: randomUUID() }, expect: 201,
  });
  await volunteer('/garden/' + another.id + '/confirmation', { method: 'POST', body: share });
  await owner(queuePath + '/' + another.id, { method: 'POST', body: { status: 'unable' } });
  const unavailable = (await volunteer('/garden')).data.seeds.find(({ id }) => id === another.id);
  assert.equal(unavailable.confirmation.status, 'unable');
  assert.equal(unavailable.confirmation.organizerNote, '');
  assert.deepEqual((await owner(queuePath)).data.requests, []);
});

test('seed photos stay with the volunteer and the exact confirmed service', async (t) => {
  const { client, store } = await running(t);
  const owner = client();
  const reviewer = client();
  const volunteer = client();
  const guest = client();
  await signup(owner, 'Organizer');
  store.setReviewer(await signup(reviewer, 'Reviewer'));
  await signup(volunteer, 'Volunteer');
  const project = await publishListing(owner, reviewer);
  const service = { projectId: project.id, type: 'time', intention: 'happiness', note: 'Private memory' };
  const { data: { seed } } = await volunteer('/support', {
    method: 'POST', body: { ...service, requestId: randomUUID() }, expect: 201,
  });
  const { data: { seed: other } } = await volunteer('/support', {
    method: 'POST', body: { ...service, requestId: randomUUID() }, expect: 201,
  });
  const garden = '/garden/' + seed.id;
  const photos = garden + '/photos';
  const organizer = '/mine/service-confirmations/' + seed.id;
  const shares = organizer + '/photos';
  const jpeg = await sharp({ create: { width: 1450, height: 1100, channels: 3, background: '#ad9371' } })
    .withMetadata({ density: 140 }).jpeg().toBuffer();
  const data = jpeg.toString('base64');
  const add = (alt, expect = 201) => ({ method: 'POST', body: { image: { alt, data } }, expect });

  await guest(photos, { expect: 401 });
  await reviewer(photos, add('Wrong member', 404));
  await owner(photos, { expect: 404 });
  await owner(shares, add('Before the request', 404));
  await volunteer(photos, { method: 'POST', body: { image: { alt: 'Missing file' } }, expect: 400 });
  const { data: { photos: [own] } } = await volunteer(photos, add('A photo I took'));
  assert.equal(own.source, 'volunteer');
  assert.deepEqual((await volunteer(photos, add(own.alt))).data.photos, [own]);
  await volunteer(garden + '/confirmation', { method: 'POST', body: { note: 'I helped on Saturday.' } });
  await owner(shares, add('Before confirmation', 404));
  await owner(organizer, { method: 'POST', body: { status: 'confirmed' } });
  assert.equal((await owner('/mine/service-confirmations')).data.confirmed[0].id, seed.id);
  await owner('/mine/service-confirmations/' + other.id + '/photos', add('Other seed', 404));
  await reviewer(shares, add('Wrong organizer', 404));
  const { data: { photos: [shared] } } = await owner(shares, add('A photo from the organizer'));
  assert.equal(shared.source, 'organizer');
  assert.deepEqual((await owner(shares)).data.photos, [shared]);
  assert.deepEqual(new Set((await volunteer(photos)).data.photos), new Set([own, shared]));
  await owner(shares + '/' + own.id, { expect: 404 });
  await guest(photos + '/' + shared.id, { expect: 401 });
  await reviewer(photos + '/' + shared.id, { expect: 404 });
  await volunteer('/garden/' + other.id + '/photos/' + shared.id, { expect: 404 });

  const { data: image, response } = await volunteer(photos + '/' + shared.id);
  assert.match(image.dataUrl, /^data:image\/webp;base64,/);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const meta = await sharp(Buffer.from(image.dataUrl.split(',')[1], 'base64')).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.width, 1280);
  assert.equal(meta.exif, undefined);
  assert.ok(!JSON.stringify((await guest('/projects/' + project.slug)).data).includes(shared.alt));
  assert.ok(!JSON.stringify((await guest('/profiles/' + project.profile.slug)).data).includes(shared.alt));

  await owner(shares + '/' + own.id, { method: 'DELETE' });
  assert.equal((await volunteer(photos + '/' + own.id)).data.dataUrl, image.dataUrl);
  await volunteer(photos + '/' + shared.id, { method: 'DELETE' });
  assert.deepEqual((await owner(shares)).data.photos, []);
  await volunteer(photos, add('Second photo'));
  await volunteer(photos, add('Third photo'));
  await volunteer(photos, add('Fourth photo', 409));
  assert.equal((await volunteer(photos, add(own.alt))).data.photos.length, 3);
  await owner(shares, add('The organizer can still share'));
  assert.equal((await volunteer(photos)).data.photos.length, 4);
});

test('volunteers and listing owners share private feedback independently of service confirmation', async (t) => {
  const { client, store } = await running(t);
  const owner = client();
  const reviewer = client();
  const volunteer = client();
  const otherVolunteer = client();
  const steward = client();
  const guest = client();
  await signup(owner, 'Organizer');
  store.setReviewer(await signup(reviewer, 'Reviewer'));
  await signup(volunteer, 'Volunteer');
  await signup(otherVolunteer, 'Returning Volunteer', 'returning@example.org');
  store.setReviewer(await signup(steward, 'Steward'), { steward: true });
  const project = await publishListing(owner, reviewer);
  const listing = '/projects/' + project.slug;
  const feedback = listing + '/feedback';
  const inbox = '/mine/service-feedback';
  const planned = { experience: 'planned', note: 'I arrived on time. The shift had been canceled.' };
  const reply = 'We should have sent a message before you traveled.';

  await owner('/mine/projects/' + project.id + '/close', { method: 'POST', body: { version: project.version } });
  await guest(feedback, { expect: 401 });
  await guest(feedback, { method: 'POST', body: planned, expect: 401 });
  assert.equal((await owner(feedback)).data.canLeaveFeedback, false);
  await owner(feedback, { method: 'POST', body: planned, expect: 403 });
  await volunteer(feedback, { method: 'POST', body: { ...planned, experience: 'unknown' }, expect: 400 });
  const shared = (await volunteer(feedback, { method: 'POST', body: planned })).data.feedback;
  assert.deepEqual(shared, {
    volunteer: { ...planned, sentAt: '2027-01-07T12:00:00.000Z' }, organizer: null,
  });
  assert.deepEqual((await volunteer(feedback, { method: 'POST', body: planned })).data.feedback, shared);
  await volunteer(feedback, { method: 'POST', body: { ...planned, note: 'Changed note' }, expect: 409 });
  assert.deepEqual((await volunteer('/garden')).data.seeds, []);
  assert.deepEqual((await owner('/mine/service-confirmations')).data.requests, []);

  const [exchange] = (await owner(inbox)).data.exchanges;
  assert.deepEqual(exchange, {
    id: exchange.id, projectTitle: project.title, projectSlug: project.slug, volunteerName: 'Volunteer', ...shared,
  });
  for (const unrelated of [reviewer, otherVolunteer, steward, volunteer]) {
    assert.deepEqual((await unrelated(inbox)).data.exchanges, []);
    await unrelated(inbox + '/' + exchange.id, { method: 'POST', body: { note: reply }, expect: 404 });
  }
  await owner(inbox + '/' + exchange.id, { method: 'POST', body: { note: reply } });
  assert.equal((await volunteer(feedback)).data.feedback.organizer.note, reply);
  assert.equal((await steward(feedback)).data.feedback, null);

  const { data: { seed } } = await otherVolunteer('/support', {
    method: 'POST', expect: 201, body: {
      projectId: project.id, type: 'time', intention: 'happiness', note: 'A private garden note', requestId: randomUUID(),
    },
  });
  assert.equal((await owner(inbox)).data.exchanges.length, 1);
  await otherVolunteer('/garden/' + seed.id + '/confirmation', {
    method: 'POST', body: { note: 'I helped at a previous shift.' },
  });
  const [known] = (await owner(inbox)).data.exchanges;
  assert.deepEqual(known, {
    id: known.id, projectTitle: project.title, projectSlug: project.slug, volunteerName: 'Returning Volunteer',
    volunteer: null, organizer: null,
  });
  await owner(inbox + '/' + known.id, { method: 'POST', body: { note: 'The labels you made will help at the next shift.' } });
  const [pending] = (await otherVolunteer('/garden')).data.seeds;
  assert.equal(pending.id, seed.id);
  assert.equal(pending.note, seed.note);
  assert.equal(pending.confirmation.status, 'pending');
  assert.equal((await otherVolunteer(feedback)).data.feedback.volunteer, null);
  assert.match((await otherVolunteer(feedback)).data.feedback.organizer.note, /^The labels/u);
  await owner('/mine/service-confirmations/' + seed.id, { method: 'POST', body: { status: 'confirmed' } });
  assert.equal((await otherVolunteer('/garden')).data.seeds[0].confirmation.status, 'confirmed');
  assert.equal((await owner(inbox)).data.exchanges.length, 2);

  const publicData = [
    (await guest(listing)).data,
    (await guest('/profiles/' + project.profile.slug)).data,
  ];
  for (const entry of publicData) {
    assert.equal(JSON.stringify(entry).includes(planned.note), false);
    assert.equal(JSON.stringify(entry).includes(reply), false);
  }
});

test('concerns reach only independent stewards and their replies reach only the reporter', async (t) => {
  const { client, store } = await running(t);
  const owner = client();
  const reviewer = client();
  const participant = client();
  const volunteer = client();
  const steward = client();
  const guest = client();
  const ownerEmail = await signup(owner, 'Organizer');
  const reporterEmail = await signup(volunteer, 'Volunteer');
  const participantEmail = await signup(participant, 'Participant');
  const stewardEmail = await signup(steward, 'Steward');
  store.setReviewer(await signup(reviewer, 'Reviewer'));
  store.setReviewer(ownerEmail, { steward: true });
  const project = await publishListing(owner, reviewer);
  const feedback = '/projects/' + project.slug + '/feedback';
  const submit = '/projects/' + project.slug + '/concerns';
  const report = { note: 'I arrived for the agreed shift, but the organizer turned me away.', requestId: randomUUID() };
  const ownerReport = { note: 'Please help me respond to an issue from the shift.', requestId: randomUUID() };

  assert.deepEqual((await volunteer(feedback)).data, { canLeaveFeedback: true, feedback: null, concerns: [] });
  await guest(submit, { method: 'POST', body: report, expect: 401 });
  await guest('/concerns', { expect: 401 });
  await volunteer(submit, { method: 'POST', body: { note: report.note }, expect: 400 });
  const saved = (await volunteer(submit, { method: 'POST', body: report })).data.concern;
  assert.deepEqual(saved, { id: saved.id, note: report.note, sentAt: '2027-01-07T12:00:00.000Z', reviewedAt: null, reply: '' });
  assert.deepEqual((await volunteer(submit, { method: 'POST', body: report })).data.concern, saved);
  await volunteer(submit, { method: 'POST', body: { ...report, note: 'Changed report' }, expect: 409 });
  assert.deepEqual((await volunteer('/garden')).data.seeds, []);
  assert.deepEqual((await owner('/mine/service-feedback')).data.exchanges, []);
  assert.deepEqual((await owner(feedback)).data.concerns, []);
  assert.deepEqual((await owner('/concerns')).data.concerns, []);
  assert.deepEqual((await volunteer(feedback)).data.concerns, [saved]);
  await reviewer('/concerns', { expect: 403 });
  await reviewer('/concerns/' + saved.id + '/review', { method: 'POST', body: {}, expect: 403 });

  store.setReviewer(reporterEmail, { steward: true });
  assert.deepEqual((await volunteer('/concerns')).data.concerns, []);
  store.setReviewer(participantEmail, { steward: true });
  assert.equal((await participant('/concerns')).data.concerns.length, 1);
  await participant('/support', {
    method: 'POST', expect: 201, body: {
      projectId: project.id, type: 'time', intention: 'health', note: 'My private service record', requestId: randomUUID(),
    },
  });
  assert.deepEqual((await participant('/concerns')).data.concerns, []);
  assert.deepEqual((await owner('/mine/service-feedback')).data.exchanges, []);
  await participant('/concerns/' + saved.id + '/review', { method: 'POST', body: {}, expect: 404 });
  store.setReviewer(reporterEmail, { steward: true, enabled: false });
  store.setReviewer(stewardEmail, { steward: true });
  const session = (await steward('/session')).data.user;
  assert.equal(session.concernSteward, true);
  assert.equal(session.reviewer, false);
  await steward('/review', { expect: 403 });
  await owner(submit, { method: 'POST', body: ownerReport });
  const reports = (await steward('/concerns')).data.concerns;
  assert.equal(reports.length, 2);
  assert.deepEqual(reports.find(({ id }) => id === saved.id), { ...saved, projectTitle: project.title, reporterName: 'Volunteer' });
  assert.deepEqual((await owner(feedback)).data.concerns.map(({ note }) => note), [ownerReport.note]);

  const decisionPath = '/concerns/' + saved.id + '/review';
  const reply = { reply: 'We contacted the coordinator to check how the shift change was shared.' };
  await owner(decisionPath, { method: 'POST', body: reply, expect: 404 });
  const reviewed = (await steward(decisionPath, { method: 'POST', body: reply })).data.concern;
  assert.ok(reviewed.reviewedAt);
  assert.deepEqual((await steward(decisionPath, { method: 'POST', body: reply })).data.concern, reviewed);
  await steward(decisionPath, { method: 'POST', body: { reply: 'Different reply' }, expect: 409 });
  assert.deepEqual((await volunteer(feedback)).data.concerns, [{ ...saved, ...reply, reviewedAt: reviewed.reviewedAt }]);
  assert.deepEqual((await participant(feedback)).data.concerns, []);
  await steward(feedback, { method: 'POST', body: { experience: 'planned', note: 'The class was full when I arrived.' } });
  assert.deepEqual((await steward('/concerns')).data.concerns, []);
  await steward(decisionPath, { method: 'POST', body: reply, expect: 404 });
  store.setReviewer(stewardEmail, { steward: true, enabled: false });
  await steward('/concerns', { expect: 403 });
  await steward(decisionPath, { method: 'POST', body: reply, expect: 403 });
});

test('volunteer options explain fit and a listing owner receives only the shared offer', async (t) => {
  const { client, store } = await running(t);
  const [organizer, volunteer, reviewer, other, guest] = Array.from({ length: 5 }, client);
  await signup(organizer, 'Organizer');
  await signup(volunteer, 'Volunteer');
  await signup(other, 'Another');
  store.setReviewer(await signup(reviewer, 'Reviewer'));

  const listing = {
    ...request, title: 'Edit the free yoga class guide', location: 'Online', serviceMode: 'online', effortMinutes: 45,
    field: 'health', acceptsOffers: true, needs: [{ type: 'skills', detail: 'Edit a two-page guide.', url: 'https://example.org/guide' }],
  };
  const { data: { project: draft } } = await organizer('/projects', { method: 'POST', body: listing, expect: 201 });
  const path = `/projects/${draft.slug}`;
  const ownerPath = `/mine/projects/${draft.id}`;
  const offerPath = `${path}/offers/skills`;
  const reply = { name: 'Val', email: 'reply@example.org', availability: 'Thursday at 6 p.m. ET', note: 'I can edit the guide.' };
  await volunteer(offerPath, { method: 'POST', body: reply, expect: 404 });
  const { data: { project: submitted } } = await organizer(`${ownerPath}/submit`, { method: 'POST', body: { version: draft.version } });
  const { data: { project: published } } = await reviewer('/review/' + draft.id, {
    method: 'POST', body: { decision: 'publish', version: submitted.version },
  });
  await guest('/mine/volunteer', { expect: 401 });
  await volunteer('/mine/volunteer', { method: 'PUT', body: { mode: 'local', types: ['skills'] }, expect: 400 });
  const { data: { profile } } = await volunteer('/mine/volunteer', { method: 'PUT', body: {
    mode: 'online', types: ['skills'], fields: ['health'], maxMinutes: 45, skills: 'Private draft skills', availability: 'Private notes for Tuesday',
  } });
  const { data: { projects } } = await guest('/projects');
  const match = matchOpportunities(projects, profile);
  assert.deepEqual(match.map(({ project, reasons }) => [project.id, reasons]), [[draft.id, ['Skills', 'Online', 'About 45 min', 'Health']]]);
  assert.deepEqual(matchOpportunities([
    { ...projects[0], open: false }, { ...projects[0], effortMinutes: 90 }, { ...projects[0], effortMinutes: null },
    { ...projects[0], serviceMode: 'local' }, { ...projects[0], needs: [{ type: 'time' }] },
  ], profile), []);

  await guest(offerPath, { method: 'POST', body: reply, expect: 401 });
  await organizer(offerPath, { method: 'POST', body: reply, expect: 409 });
  await volunteer(`${path}/offers/time`, { method: 'POST', body: reply, expect: 409 });
  const first = volunteer(offerPath, { method: 'POST', body: reply, expect: 201 });
  const second = volunteer(offerPath, { method: 'POST', body: reply, expect: 201 });
  const [sent, retried] = (await Promise.all([first, second])).map(({ data }) => data.offer);
  assert.equal(sent.id, retried.id);
  assert.deepEqual((await organizer(`${ownerPath}/offers`)).data.offers, [sent]);
  assert.equal((await organizer('/mine/projects')).data.projects[0].offerCount, 1);
  for (const key of Object.keys(reply)) assert.equal(sent[key], reply[key]);
  assert.equal('skills' in sent, false);
  assert.equal('fields' in sent, false);
  await other(`${ownerPath}/offers`, { expect: 404 });
  await reviewer(`${ownerPath}/offers`, { expect: 404 });
  assert.deepEqual((await other('/mine/volunteer')).data, { profile: null, offers: [] });
  const publicView = (await guest(path)).data.project;
  assert.equal('offerCount' in publicView, false);
  assert.equal(JSON.stringify(publicView).includes(reply.email), false);
  assert.equal(publicView.fulfilledAt, null);

  await organizer(`${ownerPath}/close`, { method: 'POST', body: { version: published.version } });
  await other(offerPath, { method: 'POST', body: reply, expect: 409 });
  await other(`/mine/volunteer/offers/${sent.id}`, { method: 'DELETE', expect: 404 });
  await volunteer(`/mine/volunteer/offers/${sent.id}`, { method: 'DELETE' });
  assert.deepEqual((await organizer(`${ownerPath}/offers`)).data.offers, []);
  assert.deepEqual((await volunteer('/mine/volunteer')).data, { profile, offers: [] });
});

const crewShift = {
  startLocal: '2027-01-08T10:00', endLocal: '2027-01-08T11:00',
  timeZone: 'America/New_York', bring: 'A water bottle', crew: 'Welcome crew',
  welcome: {
    entrance: 'Park on Oak Street and meet at the green side gate.',
    wear: 'Closed shoes', experience: 'beginner', hostName: 'Maya', hostNote: 'I’ll have a green vest.',
    capacity: 4,
  },
};
const shiftPhoto = await sharp({ create: { width: 48, height: 48, channels: 3, background: '#234533' } }).webp().toBuffer();
const shiftRequest = {
  ...request, title: 'Set up the practice room', listingType: 'event', shift: crewShift,
  socialEnergy: 'parallel', image: { data: shiftPhoto.toString('base64'), alt: 'Greeter photo test fixture' },
  needs: [request.needs[1], { type: 'skills', detail: 'Help new guests find their seats.', url: 'https://example.org/service' }],
};
const shiftReply = (name) => ({ name, email: name.toLowerCase() + '@example.org' });
const shiftJoin = (name, buddy) => ({ method: 'POST', body: { name, phone: '717-555-0101', ...(buddy && { buddy }) }, expect: 201 });

test('one shift signup feeds private receipts, a versioned report, and one public plot', async (t) => {
  const { client, store, setTime } = await running(t);
  const [owner, foreign, reviewer, volunteer, noShow, waiting, guest] = Array.from({ length: 7 }, client);
  await signup(owner, 'Organizer');
  await signup(foreign, 'Other');
  store.setReviewer(await signup(reviewer, 'Reviewer'));
  await signup(volunteer, 'Mira');
  store.setReviewer(await signup(noShow, 'Sam'), { steward: true });
  await signup(waiting, 'Ari');
  const { data: { profile } } = await owner('/mine/profiles', {
    method: 'POST', body: { kind: 'organization', name: 'Example Yoga Circle' }, expect: 201,
  });
  const { data: { profile: outside } } = await foreign('/mine/profiles', {
    method: 'POST', body: { kind: 'organization', name: 'Other Yoga Circle' }, expect: 201,
  });
  const first = await publishListing(owner, reviewer, { ...shiftRequest, profileId: profile.id });
  const next = await publishListing(owner, reviewer, { ...shiftRequest, profileId: profile.id, title: 'Welcome the next class',
    shift: { ...crewShift, startLocal: '2027-01-09T10:00', endLocal: '2027-01-09T11:00' } });
  await publishListing(foreign, reviewer, { ...shiftRequest, profileId: outside.id, title: 'Another organization’s shift',
    shift: { ...crewShift, startLocal: '2027-01-08T12:00', endLocal: '2027-01-08T13:00' } });
  const listing = '/projects/' + first.slug;
  const privatePath = '/mine/projects/' + first.id + '/shift';
  const garden = '/profiles/' + profile.slug;
  const publiclyListed = (await guest(listing)).data.project;
  assert.equal(publiclyListed.shift.startsAt, '2027-01-08T15:00:00.000Z');
  assert.equal(publiclyListed.shift.endsAt, '2027-01-08T16:00:00.000Z');
  assert.equal(publiclyListed.shift.bring, crewShift.bring);
  assert.equal(publiclyListed.effortMinutes, 60);
  assert.equal(publiclyListed.nextCrewShift, null);

  const [sent, retry] = await Promise.all([volunteer(listing + '/shift/join', shiftJoin('Mira')),
    volunteer(listing + '/shift/join', shiftJoin('Mira'))]);
  const offer = sent.data.pass;
  assert.equal(retry.data.pass.id, offer.id);
  assert.equal(offer.status, 'pending');
  assert.equal(offer.minutes, null);
  const missing = (await noShow(listing + '/shift/join', shiftJoin('Sam'))).data.pass;
  const pending = (await waiting(listing + '/shift/join', shiftJoin('Ari'))).data.pass;
  const unrelated = (await volunteer('/projects/' + next.slug + '/shift/join', shiftJoin('Mira'))).data.pass;
  const place = privatePath + '/places/' + offer.id;
  const roster = (await owner(privatePath)).data;
  assert.equal(roster.roster.length, 3);
  assert.ok(roster.roster.every(({ confirmed }) => !confirmed));
  await foreign(privatePath, { expect: 404 });
  await guest(privatePath, { expect: 401 });
  await volunteer(place, { method: 'PUT', expect: 404 });
  await owner(privatePath + '/places/' + unrelated.id, { method: 'PUT', expect: 404 });
  await owner(place, { method: 'PUT' });
  await owner(place, { method: 'PUT' });
  await owner(privatePath + '/places/' + missing.id, { method: 'PUT' });
  assert.equal((await volunteer('/mine/volunteer')).data.offers.find(({ id }) => id === offer.id).shift.status, 'confirmed');
  assert.deepEqual((await foreign('/mine/volunteer')).data.offers, []);
  await guest('/mine/volunteer', { expect: 401 });
  const { data: { concern } } = await waiting(listing + '/concerns', {
    method: 'POST', body: { requestId: randomUUID(), note: 'Please help with a concern from the shift.' },
  });
  assert.deepEqual((await noShow('/concerns')).data.concerns, []);
  await noShow('/concerns/' + concern.id + '/review', { method: 'POST', body: { reply: 'Conflict' }, expect: 404 });

  const reportPath = privatePath + '/report';
  const input = { version: 0, outcome: 'Set up 24 mats and welcomed the class.', visible: false,
    attendance: [{ id: offer.id, minutes: 41 }, { id: missing.id, minutes: 0 }] };
  const saveReport = (actor, body, expect = 200) => actor(reportPath, { method: 'PUT', body, expect });
  await saveReport(owner, input, 409);
  setTime('2027-01-08T15:00:00Z');
  assert.equal((await guest(listing)).data.project.open, false);
  assert.ok(!(await guest('/projects')).data.projects.some(({ id }) => id === first.id));
  await foreign(listing + '/shift/join', { ...shiftJoin('Other'), expect: 409 });
  await volunteer('/mine/volunteer/offers/' + offer.id, { method: 'DELETE', expect: 409 });
  await saveReport(owner, input, 409);
  setTime('2027-01-08T16:00:00Z');
  assert.deepEqual((await guest(listing)).data.project.nextCrewShift, { slug: next.slug, title: next.title });
  await owner(privatePath + '/places/' + pending.id, { method: 'PUT', expect: 409 });
  await saveReport(foreign, input, 404);
  await saveReport(owner, { ...input, attendance: [input.attendance[0], { id: unrelated.id, minutes: 15 }] }, 409);
  await saveReport(owner, { ...input, attendance: [input.attendance[0], { id: pending.id, minutes: 15 }] }, 409);
  await saveReport(owner, { ...input, attendance: Array(2).fill(input.attendance[0]) }, 400);
  assert.equal((await owner(privatePath)).data.report, null);
  assert.equal((await volunteer('/mine/volunteer')).data.offers.find(({ id }) => id === offer.id).shift.status, 'awaiting');

  const { data: { report } } = await saveReport(owner, input);
  assert.equal(report.volunteerCount, 1);
  assert.equal(report.verifiedMinutes, 41);
  assert.deepEqual((await saveReport(owner, input)).data.report, report);
  assert.deepEqual((await guest(garden)).data.garden, []);
  const receipt = (await volunteer('/mine/volunteer')).data.offers.find(({ id }) => id === offer.id).shift;
  assert.equal(receipt.status, 'attended');
  assert.equal(receipt.verifiedMinutes, 41);
  assert.equal(receipt.organizer, profile.name);
  assert.equal((await noShow('/mine/volunteer')).data.offers[0].shift.status, 'absent');
  assert.equal((await waiting('/mine/volunteer')).data.offers[0].shift.status, 'unconfirmed');
  await owner('/mine/projects/' + first.id + '/garden-plots', { method: 'POST', body: {
    eventDate: '2027-01-08', startTime: '10:00', volunteerCount: 99, outcome: 'Duplicate result', metGoal: true,
  }, expect: 404 });

  const visible = { ...input, version: report.version, visible: true };
  const { data: { report: shared } } = await saveReport(owner, visible);
  assert.deepEqual((await saveReport(owner, visible)).data.report, shared);
  await saveReport(owner, { ...visible, outcome: 'A stale edit' }, 409);
  const { data, response } = await guest(garden);
  assert.match(response.headers.get('cache-control'), /no-store/u);
  assert.deepEqual(data.garden, [{
    id: first.id, title: first.title, field: first.field, eventDate: '2027-01-08', startTime: '10:00',
    outcome: input.outcome, volunteerCount: 1, verifiedMinutes: 41, nextProjectSlug: next.slug,
  }]);
  assert.doesNotMatch(JSON.stringify(data), /mira@example\.org|sam@example\.org|ari@example\.org|served_minutes/u);
  const corrected = { ...visible, version: shared.version, visible: false,
    attendance: [{ id: offer.id, minutes: 39 }, input.attendance[1]] };
  assert.equal((await saveReport(owner, corrected)).data.report.verifiedMinutes, 39);
  assert.deepEqual((await guest(garden)).data.garden, []);
  assert.equal((await volunteer('/mine/volunteer')).data.offers.find(({ id }) => id === offer.id).shift.verifiedMinutes, 39);
});

test('scheduled shifts enforce local time and preserve the exact approved window', async (t) => {
  const { client, store, setTime } = await running(t);
  const [owner, reviewer, guest] = Array.from({ length: 3 }, client);
  await signup(owner, 'Organizer');
  store.setReviewer(await signup(reviewer, 'Reviewer'));
  const create = (shift, expect = 400) => owner('/projects', {
    method: 'POST', body: { ...shiftRequest, shift }, expect,
  });
  await create({ ...crewShift, timeZone: 'Unknown/City' });
  await create({ ...crewShift, endLocal: crewShift.startLocal });
  await create({ ...crewShift, startLocal: '2027-02-30T10:00', endLocal: '2027-02-30T12:00' });
  await create({ ...crewShift, startLocal: '2027-03-14T02:30', endLocal: '2027-03-14T04:00' });
  await create({ ...crewShift, startLocal: '2027-11-07T01:30', endLocal: '2027-11-07T03:00' });
  await owner('/projects', { method: 'POST', body: { ...shiftRequest, needs: [request.needs[0]] }, expect: 400 });
  const overnight = { ...crewShift, timeZone: 'America/Los_Angeles',
    startLocal: '2027-01-07T23:15', endLocal: '2027-01-08T01:00' };
  const { data: { project: draft } } = await create(overnight, 201);
  await guest('/projects/' + draft.slug, { expect: 404 });
  const path = '/mine/projects/' + draft.id;
  const { data: { project: edited } } = await owner(path, {
    method: 'PATCH', body: { ...shiftRequest, shift: { ...overnight, bring: 'Work gloves' }, version: draft.version },
  });
  setTime('2027-01-08T06:30:00Z');
  const { data: { project: submitted } } = await owner(path + '/submit', { method: 'POST', body: { version: edited.version } });
  assert.deepEqual((await reviewer('/review')).data.projects[0].shift, submitted.shift);
  await reviewer('/review/' + draft.id, { method: 'POST', body: { version: submitted.version, decision: 'publish' } });
  const { data: { projects } } = await guest('/projects');
  assert.equal(projects[0].shift.bring, 'Work gloves');
  assert.equal(projects[0].shift.startsAt, '2027-01-08T07:15:00.000Z');
  assert.equal(projects[0].shift.endsAt, '2027-01-08T09:00:00.000Z');
  const { data: { project: late } } = await create({ ...overnight, startLocal: '2027-01-07T23:45' }, 201);
  const { data: { project: queued } } = await owner('/mine/projects/' + late.id + '/submit', {
    method: 'POST', body: { version: late.version },
  });
  setTime('2027-01-08T07:45:00Z');
  await reviewer('/review/' + late.id, { method: 'POST', body: { version: queued.version, decision: 'publish' }, expect: 409 });
});

test('guest signup is private and a buddy link holds one place on the exact shift', async (t) => {
  const { client, store, setTime } = await running(t);
  const [owner, reviewer, guest, friend, other, visitor] = Array.from({ length: 6 }, client);
  await signup(owner, 'Organizer');
  store.setReviewer(await signup(reviewer, 'Reviewer'));
  const draftOnly = { ...shiftRequest, image: undefined };
  const { data: { project: draft } } = await owner('/projects', { method: 'POST', body: draftOnly, expect: 201 });
  await owner('/mine/projects/' + draft.id + '/submit', {
    method: 'POST', body: { version: draft.version }, expect: 409,
  });
  const shift = await publishListing(owner, reviewer, {
    ...shiftRequest, shift: { ...crewShift, welcome: { ...crewShift.welcome, capacity: 2 } },
  });
  const next = await publishListing(owner, reviewer, { ...shiftRequest, title: 'Set up the next class',
    shift: { ...crewShift, startLocal: '2027-01-09T10:00', endLocal: '2027-01-09T11:00' },
  });
  const joinPath = '/projects/' + shift.slug + '/shift/join';
  const init = { method: 'POST' };
  await visitor(joinPath, { ...shiftJoin('Unknown'), cookieOverride: 'ph_shift_pass=' + 'a'.repeat(64), expect: 401 });
  const { response } = await guest('/shifts/pass', init);
  assert.match(response.headers.get('set-cookie'), /^ph_shift_pass=\w{64};.*HttpOnly; SameSite=Lax/u);
  await guest('/projects/' + draft.slug + '/shift/join', { ...shiftJoin('Sam'), expect: 404 });
  const [joined, retry] = await Promise.all([guest(joinPath, shiftJoin('Sam')), guest(joinPath, shiftJoin('Sam'))]);
  const pass = joined.data.pass;
  assert.equal(retry.data.pass.id, pass.id);
  await guest('/shifts/pass', init);
  assert.equal((await guest('/session')).data.user, null);
  assert.equal((await guest('/shifts')).data.passes[0].status, 'pending');
  await guest('/mine/projects', { expect: 401 });
  await guest('/review', { expect: 401 });
  assert.deepEqual((await guest('/garden')).data.seeds, []);
  await visitor('/garden', { expect: 401 });
  const shiftPath = '/mine/projects/' + shift.id + '/shift';
  const { data: { roster } } = await owner(shiftPath);
  assert.equal(roster.length, 1);
  assert.equal(roster[0].phone, shiftJoin('Sam').body.phone);
  const publicResponse = (await visitor('/projects/' + shift.slug)).data.project;
  assert.equal(publicResponse.shift.welcome.hostName, 'Maya');
  assert.equal(publicResponse.socialEnergy, 'parallel');
  assert.doesNotMatch(JSON.stringify(publicResponse), /717-555-0101|"name":"Sam"/u);
  assert.doesNotMatch(JSON.stringify(pass), /717-555-0101/u);
  const buddyPath = '/shifts/' + pass.id + '/buddy';
  const reserve = (value) => ({ method: 'PUT', body: { reserve: value } });
  const hold = (await guest(buddyPath, reserve(true))).data.pass.buddy;
  assert.equal((await guest(buddyPath, reserve(true))).data.pass.buddy.token, hold.token);
  await Promise.all([friend('/shifts/pass', init), other('/shifts/pass', init)]);
  await friend(joinPath, { ...shiftJoin('Lee'), expect: 409 });
  await friend('/projects/' + next.slug + '/shift/join', { ...shiftJoin('Lee', hold.token), expect: 409 });
  await friend('/shifts/' + pass.id + '/arrival', { method: 'PUT', expect: 401 });
  await guest(buddyPath, reserve(false));
  await friend(joinPath, { ...shiftJoin('Lee', hold.token), expect: 409 });
  const newHold = (await guest(buddyPath, reserve(true))).data.pass.buddy;
  const claims = await Promise.all([friend(joinPath, { ...shiftJoin('Lee', newHold.token), expect: 0 }),
    other(joinPath, { ...shiftJoin('Ari', newHold.token), expect: 0 })]);
  assert.deepEqual(claims.map(({ response: claim }) => claim.status).sort(), [201, 409]);
  assert.equal((await owner(shiftPath)).data.roster.length, 2);
  assert.equal((await guest('/shifts')).data.passes[0].buddy.claimed, true);
  const winner = claims.findIndex(({ response: claim }) => claim.ok);
  const winningPass = claims[winner].data.pass;
  await [friend, other][winner]('/shifts/' + winningPass.id, { method: 'DELETE' });
  await [other, friend][winner](joinPath, { ...shiftJoin('Other', newHold.token), expect: 409 });
  assert.equal((await owner(shiftPath)).data.roster.length, 1);
  await owner(shiftPath + '/places/' + pass.id, { method: 'PUT' });
  assert.equal((await guest('/shifts')).data.passes[0].status, 'confirmed');
  const nextPass = (await guest('/projects/' + next.slug + '/shift/join', shiftJoin('Sam'))).data.pass;
  const expiring = (await guest('/shifts/' + nextPass.id + '/buddy', reserve(true))).data.pass.buddy;
  setTime('2027-01-09T15:00:00Z');
  await friend('/shifts/pass', init);
  await friend('/projects/' + next.slug + '/shift/join', { ...shiftJoin('Lee', expiring.token), expect: 409 });
});

test('check-in, pairing, two-phone checkout and the host fallback lead to private verified seeds', async (t) => {
  const { client, store, setTime } = await running(t);
  const [owner, otherOwner, reviewer, regular, newcomer, friend] = Array.from({ length: 6 }, client);
  await signup(owner, 'Organizer');
  await signup(otherOwner, 'OtherOrganizer');
  store.setReviewer(await signup(reviewer, 'Reviewer'));
  await signup(regular, 'Returning');
  const prior = await publishListing(owner, reviewer, { ...shiftRequest, title: 'Early practice shift',
    shift: { ...crewShift, startLocal: '2027-01-08T08:00', endLocal: '2027-01-08T09:00' },
  });
  const main = await publishListing(owner, reviewer, { ...shiftRequest, title: 'Morning practice shift' });
  const pathFor = (project) => '/mine/projects/' + project.id + '/shift';
  const placeFor = (project, pass) => pathFor(project) + '/places/' + pass.id;
  const join = (actor, project, name) => actor('/projects/' + project.slug + '/shift/join', shiftJoin(name))
    .then(({ data }) => data.pass);
  const confirm = { method: 'PUT' };
  const priorPass = await join(regular, prior, 'Returning');
  await owner(placeFor(prior, priorPass), confirm);
  setTime('2027-01-08T14:00:00Z');
  await owner(placeFor(prior, priorPass) + '/checkout', confirm);
  await Promise.all([newcomer('/shifts/pass', { method: 'POST' }), friend('/shifts/pass', { method: 'POST' })]);
  const [regularPass, pass, friendPass] = await Promise.all([
    join(regular, main, 'Returning'), join(newcomer, main, 'Sam'), join(friend, main, 'Lee'),
  ]);
  const shiftPath = pathFor(main);
  const place = placeFor(main, pass);
  const self = '/shifts/' + pass.id;
  await newcomer(self + '/arrival', { ...confirm, expect: 409 });
  await newcomer(self + '/pair', { ...confirm, body: { preference: 'welcome' }, expect: 409 });
  await newcomer(self + '/pair', { ...confirm, body: { preference: 'pair' } });
  await regular('/shifts/' + regularPass.id + '/pair', { ...confirm, body: { preference: 'welcome' } });
  await owner(place, confirm);
  await owner(placeFor(main, friendPass), confirm);
  await owner(placeFor(main, regularPass), confirm);
  assert.equal((await newcomer('/shifts')).data.passes[0].buddyName, 'Returning');
  assert.equal((await regular('/shifts')).data.passes[0].buddyName, 'Sam');
  setTime('2027-01-08T14:50:00Z');
  await newcomer(self + '/arrival', confirm);
  setTime('2027-01-08T15:05:00Z');
  await newcomer(self + '/arrival', confirm);
  await friend('/shifts/' + friendPass.id + '/arrival', confirm);
  assert.equal((await owner(shiftPath)).data.roster.find(({ id }) => id === pass.id).arrivedAt, '2027-01-08T14:50:00.000Z');
  await otherOwner(place + '/checkout', { ...confirm, expect: 404 });
  await newcomer(place + '/checkout', { ...confirm, expect: 401 });
  const prepare = { method: 'POST' };
  const sendTap = (checkoutId) => ({ method: 'POST', body: { checkoutId } });
  setTime('2027-01-08T15:59:40Z');
  const expired = (await owner(place + '/checkout', prepare)).data.checkout.id;
  await owner(place + '/checkout/tap', sendTap(expired));
  setTime('2027-01-08T15:59:49Z');
  await newcomer(self + '/checkout/tap', { ...sendTap(expired), expect: 409 });
  const fresh = (await owner(place + '/checkout', prepare)).data.checkout.id;
  assert.notEqual(fresh, expired);
  await friend(self + '/checkout/tap', { ...sendTap(fresh), expect: 404 });
  await newcomer(self + '/checkout/tap', { ...sendTap(expired), expect: 409 });
  await newcomer(self + '/checkout/tap', sendTap(fresh));
  await newcomer(self + '/checkout/tap', sendTap(fresh));
  assert.equal((await newcomer('/shifts')).data.passes[0].minutes, null);
  assert.deepEqual((await newcomer('/garden')).data.seeds, []);
  setTime('2027-01-08T15:59:56Z');
  assert.equal((await owner(place + '/checkout/tap', sendTap(fresh))).data.checkout.verified, true);
  await owner(place + '/checkout/tap', sendTap(fresh));
  await owner(place + '/checkout', confirm);
  const done = (await newcomer('/shifts')).data.passes[0];
  assert.equal(done.minutes, 59);
  assert.ok(done.recordedAt);
  const seed = (await newcomer('/garden')).data.seeds[0];
  assert.equal(seed.id, done.seedId);
  assert.equal(seed.confirmation.status, 'confirmed');
  assert.equal(seed.waterReminder, false);
  const friendPlace = placeFor(main, friendPass);
  const friendAttempt = (await owner(friendPlace + '/checkout', prepare)).data.checkout.id;
  setTime('2027-01-08T16:02:10Z');
  await owner(friendPlace + '/checkout/tap', { ...sendTap(friendAttempt), expect: 409 });
  await owner(friendPlace + '/checkout', confirm);
  assert.equal((await friend('/shifts')).data.passes[0].minutes, 55);
  assert.equal((await friend('/garden')).data.seeds.length, 1);
  await friend('/garden/' + seed.id + '/water', { method: 'POST', body: {}, expect: 404 });

  setTime('2027-01-11T15:59:55Z');
  assert.equal((await newcomer('/garden')).data.seeds[0].waterReminder, false);
  setTime('2027-01-11T15:59:56Z');
  assert.equal((await newcomer('/garden')).data.seeds[0].waterReminder, true);
  assert.equal((await newcomer('/shifts')).data.passes[0].waterReminder, true);
  await newcomer('/garden/' + seed.id + '/plant', { method: 'POST', body: { plot: 1 } });
  await newcomer('/garden/' + seed.id + '/water', { method: 'POST', body: {} });
  await newcomer('/garden/' + seed.id + '/reflection', { method: 'PATCH', body: { reflection: 'I helped Maya.' } });
  assert.equal((await newcomer('/shifts')).data.passes[0].waterReminder, false);
  const report = { version: 0, visible: false, outcome: 'Set out mats.',
    attendance: [{ id: pass.id, minutes: 0, previousMinutes: 59 },
      { id: friendPass.id, minutes: 55, previousMinutes: 55 },
      { id: regularPass.id, minutes: 0, previousMinutes: null }],
  };
  await owner(shiftPath + '/report', { method: 'PUT', body: { ...report, attendance: [
    { ...report.attendance[0], previousMinutes: null }, ...report.attendance.slice(1),
  ] }, expect: 409 });
  await owner(shiftPath + '/report', { method: 'PUT', body: report });
  const corrected = (await newcomer('/shifts')).data.passes[0];
  assert.equal(corrected.status, 'absent');
  const { seeds } = (await newcomer('/garden')).data;
  assert.equal(seeds.length, 1);
  assert.equal(seeds[0].confirmation, null);
  assert.equal(seeds[0].reflection, 'I helped Maya.');
});

test('expired requests allow past service without confirming fulfillment or exposing help links', async (t) => {
  const { client, store, nextDay } = await running(t);
  seedDemo(store);
  const guest = client();
  const owner = client();
  const reviewer = client();
  await signup(owner, 'Organizer');
  store.setReviewer(await signup(reviewer, 'Reviewer'));

  const { data: { project: draft } } = await owner('/projects', {
    method: 'POST', body: { ...request, endsAt: '2027-01-07' }, expect: 201,
  });
  const mine = '/mine/projects/' + draft.id;
  const { data: { project: submitted } } = await owner(mine + '/submit', {
    method: 'POST', body: { version: draft.version },
  });
  await reviewer('/review/' + draft.id, { method: 'POST', body: { version: submitted.version, decision: 'publish' } });
  nextDay();
  assert.deepEqual((await guest('/projects')).data.projects, []);
  const { data: { project: expired } } = await guest('/projects/' + draft.slug);
  assert.equal(expired.open, false);
  assert.equal(expired.fulfilledAt, null);
  assert.ok(expired.needs.every(({ url }) => url === null));

  const service = { projectId: draft.id, type: 'time', intention: 'nourishment', requestId: randomUUID() };
  await reviewer('/support', { method: 'POST', body: service, expect: 201 });
  await reviewer('/support', {
    method: 'POST', body: { ...service, projectId: 'demo-pantry', type: 'supplies', requestId: randomUUID() }, expect: 404,
  });
});

test('listing images remain private through review and publish as sanitized WebP', async (t) => {
  const { client, store } = await running(t);
  const guest = client();
  const owner = client();
  const reviewer = client();
  const stranger = client();
  await signup(owner, 'Organizer');
  store.setReviewer(await signup(reviewer, 'Reviewer'));
  await signup(stranger, 'Stranger');

  const jpeg = await sharp({
    create: { width: 1600, height: 900, channels: 3, background: '#386147' },
  }).withExif({ IFD0: { Artist: 'Synthetic test' } }).jpeg().toBuffer();
  const image = { data: jpeg.toString('base64'), alt: 'A green test image' };
  await owner('/projects', { method: 'POST', body: { ...request, image: { alt: image.alt } }, expect: 400 });
  await owner('/projects', { method: 'POST', body: { ...request, image: { ...image, alt: '' } }, expect: 400 });
  await owner('/projects', {
    method: 'POST', body: { ...request, image: { ...image, data: Buffer.from('Not an image').toString('base64') } }, expect: 400,
  });
  assert.deepEqual((await owner('/mine/projects')).data.projects, []);
  const { data: { project: draft } } = await owner('/projects', {
    method: 'POST', body: { ...request, image }, expect: 201,
  });
  const mine = '/mine/projects/' + draft.id;
  const publicPath = '/projects/' + draft.slug + '/image';
  const privatePath = '/project-images/' + draft.id + '/preview';
  assert.deepEqual(draft.image, { url: '/api' + privatePath, alt: image.alt });
  await guest(publicPath, { expect: 404 });
  await guest(privatePath, { expect: 401 });
  await reviewer(privatePath, { expect: 404 });
  await stranger(privatePath, { expect: 404 });
  const original = (await owner(privatePath)).data.dataUrl;
  assert.match(original, /^data:image\/webp;base64,/u);

  const { data: { project: cleared } } = await owner(mine, {
    method: 'PATCH', body: { ...request, version: draft.version, image: null },
  });
  assert.equal(cleared.image, null);
  await owner(privatePath, { expect: 404 });
  const { data: { project: restored } } = await owner(mine, {
    method: 'PATCH', body: { ...request, version: cleared.version, image },
  });
  const { data: { project: edited } } = await owner(mine, {
    method: 'PATCH', body: { ...request, version: restored.version, summary: 'Pack groceries next Saturday.' },
  });
  assert.deepEqual(edited.image, draft.image);
  const newAlt = 'Green landscape illustration for the test listing';
  const { data: { project: described } } = await owner(mine, {
    method: 'PATCH', body: { ...request, version: edited.version, image: { alt: newAlt } },
  });
  assert.equal(described.image.alt, newAlt);
  assert.equal((await owner(privatePath)).data.dataUrl, original);
  const { data: { project: submitted } } = await owner(mine + '/submit', {
    method: 'POST', body: { version: described.version },
  });
  await owner(mine, { method: 'PATCH', body: { ...request, version: submitted.version, image: null }, expect: 409 });
  await guest(publicPath, { expect: 404 });
  assert.equal((await reviewer(privatePath)).data.dataUrl, original);
  await reviewer('/review/' + draft.id, {
    method: 'POST', body: { version: submitted.version, decision: 'publish', note: 'Checked the submitted image.' },
  });
  assert.deepEqual((await guest('/projects')).data.projects[0].image, { url: '/api' + publicPath, alt: newAlt });
  const { data: publishedImage, response } = await guest(publicPath);
  assert.equal(response.headers.get('content-type'), 'image/webp');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(publishedImage, Buffer.from(original.split(',')[1], 'base64'));
  const { format, width, exif } = await sharp(publishedImage).metadata();
  assert.equal(format, 'webp');
  assert.equal(width, 1280);
  assert.equal(exif, undefined);
});

test('the demo has a sample image and keeps images optional', async (t) => {
  const { client } = await running(t, { demo: true });
  const guest = client();
  const { data: { projects } } = await guest('/projects');
  const event = projects.find(({ id }) => id === 'demo-fast-for-hunger');
  assert.equal(projects.filter(({ image }) => image).length, 1);
  assert.match(event.image.alt, /city skyline/u);
  const { data } = await guest(event.image.url.slice('/api'.length));
  assert.equal((await sharp(data).metadata()).format, 'webp');
});

test('support retries add one private seed, and plants grow across separate days', async (t) => {
  const { client, nextDay } = await running(t, { demo: true });
  const supporter = client();
  const stranger = client();
  const guest = client();
  await signup(supporter, 'Supporter');
  await signup(stranger, 'Stranger');
  assert.equal((await guest('/session')).data.demo, true);
  const project = (await guest('/projects')).data.projects[0];
  assert.equal(project.demo, true);
  const body = { projectId: project.id, type: project.needs[0].type, intention: 'partnership', note: 'My private reflection', requestId: randomUUID() };
  await guest('/support', { method: 'POST', body, expect: 401 });
  const { data: { seed } } = await supporter('/support', { method: 'POST', body, expect: 0 });
  assert.equal(seed.canRequestConfirmation, false);
  const replay = await supporter('/support', { method: 'POST', body, expect: 0 });
  assert.equal(replay.data.seed.id, seed.id);
  await supporter('/support', { method: 'POST', body: { ...body, note: 'Changed' }, expect: 409 });
  assert.equal((await supporter('/garden')).data.seeds.length, 1);
  assert.deepEqual((await stranger('/garden')).data.seeds, []);
  const plant = '/garden/' + seed.id;
  assert.ok(!(await stranger(plant + '/plant', { method: 'POST', body: { plot: 1 }, expect: 0 })).response.ok);
  assert.equal((await supporter(plant + '/plant', { method: 'POST', body: { plot: 1 } })).data.seed.plot, 1);
  const water = () => supporter(plant + '/water', { method: 'POST', body: {} });
  assert.equal((await water()).data.seed.waters, 1);
  const sameDay = await supporter(plant + '/water', { method: 'POST', body: {}, expect: 0 });
  assert.ok(!sameDay.response.ok || sameDay.data.seed.waters === 1);
  nextDay();
  assert.equal((await water()).data.seed.waters, 2);
  nextDay();
  assert.equal((await water()).data.seed.waters, 3);
  const harvested = (await supporter(plant + '/harvest', { method: 'POST', body: {} })).data.seed;
  assert.ok(harvested.harvestedAt);
  assert.equal(harvested.note, body.note);

  const reflectionPath = plant + '/reflection';
  const observation = 'Several neighbors returned to help again.';
  await guest(reflectionPath, { method: 'PATCH', body: { reflection: observation }, expect: 401 });
  await stranger(reflectionPath, { method: 'PATCH', body: { reflection: observation }, expect: 404 });
  await supporter(reflectionPath, { method: 'PATCH', body: {}, expect: 400 });
  await supporter(reflectionPath, { method: 'PATCH', body: { reflection: 'x'.repeat(501) }, expect: 400 });
  const { data: { seed: reflected } } = await supporter(reflectionPath, { method: 'PATCH', body: { reflection: observation } });
  assert.equal(reflected.reflection, observation);
  assert.equal(reflected.note, body.note);
  assert.equal(reflected.intention, body.intention);
  const updated = 'We planned another shift together.';
  await supporter(reflectionPath, { method: 'PATCH', body: { reflection: updated } });
  assert.equal((await supporter('/garden')).data.seeds[0].reflection, updated);
  assert.deepEqual((await stranger('/garden')).data.seeds, []);
  const publicData = JSON.stringify((await guest('/projects/' + project.slug)).data);
  assert.equal(publicData.includes(body.note), false);
  assert.equal(publicData.includes(updated), false);
  const { data: { seed: cleared } } = await supporter(reflectionPath, { method: 'PATCH', body: { reflection: '' } });
  assert.equal(cleared.reflection, '');
  assert.equal(cleared.note, body.note);
});

test('only same-origin requests can act from a browser session', async (t) => {
  const { client } = await running(t);
  const user = client();
  await user('/accounts', { method: 'POST', body: { name: 'Test', email: 'test@example.org', password }, origin: 'https://unrelated.example', expect: 403 });
  await signup(user, 'Test');
  const session = await user('/session');
  assert.equal(session.response.headers.get('cache-control'), 'private, no-store');
  assert.equal(session.data.user.email, 'test@example.org');
});

test('a file-backed store retains fixtures across restarts', () => {
  const folder = mkdtempSync(join(tmpdir(), 'public-horses-test-'));
  const database = join(folder, 'marketplace.sqlite');
  try {
    const first = createStore(database);
    try {
      seedDemo(first);
    } finally {
      first.close();
    }
    const second = createStore(database);
    try {
      assert.equal(second.listPublic(true).length, 6);
      assert.equal(second.listPublic(false).length, 0);
    } finally {
      second.close();
    }
  } finally {
    for (const name of ['marketplace.sqlite', 'marketplace.sqlite-wal', 'marketplace.sqlite-shm']) {
      rmSync(join(folder, name), { force: true });
    }
    rmdirSync(folder);
  }
});

test('legacy offers survive the shift migration and shift reports survive a restart', () => {
  const folder = mkdtempSync(join(tmpdir(), 'public-horses-shifts-'));
  const path = join(folder, 'marketplace.sqlite');
  let time = Date.parse('2027-01-07T12:00:00Z');
  const clock = () => time;
  let store;
  try {
    store = createStore(path, { clock });
    const owner = store.createAccount('Organizer', 'organizer@example.org', 'disabled').id;
    const reviewer = store.createAccount('Reviewer', 'reviewer@example.org', 'disabled').id;
    const volunteer = store.createAccount('Mira', 'mira@example.org', 'disabled').id;
    const profile = store.createProfile(owner, { kind: 'organization', name: 'Example Yoga Circle' });
    const publish = (input) => {
      const draft = store.createProject(owner, { ...input, profileId: profile.id },
        input.shift ? { alt: shiftRequest.image.alt, bytes: shiftPhoto } : undefined);
      const submitted = store.submitProject(owner, draft.id, draft.version);
      return store.reviewProject(reviewer, draft.id, { version: submitted.version, decision: 'publish' });
    };
    const old = publish({ ...request, acceptsOffers: true });
    const oldOffer = store.sendVolunteerOffer(volunteer, old.slug, 'time',
      { ...shiftReply('Mira'), availability: 'Saturday' });
    store.close();
    store = null;
    const older = new DatabaseSync(path);
    try {
      older.exec(`DROP TABLE shift_pairs; DROP TABLE shift_buddy_links; DROP TABLE shift_checkins;
        DROP TABLE shift_guests; DROP TABLE shift_welcomes; DROP TABLE shift_reports; DROP TABLE project_shifts;
        ALTER TABLE projects DROP COLUMN social_energy;
        ALTER TABLE volunteer_offers DROP COLUMN served_minutes; ALTER TABLE volunteer_offers DROP COLUMN confirmed_at;`);
    } finally {
      older.close();
    }
    store = createStore(path, { clock });
    assert.deepEqual(store.listVolunteerOffers(volunteer), [oldOffer]);
    const current = publish(shiftRequest);
    const offer = store.shifts.passes.join(volunteer, null, current.slug, shiftJoin('Mira').body);
    const guestHash = 'test-guest-pass-hash';
    store.shifts.passes.issue(guestHash);
    const guestPass = store.shifts.passes.join(null, guestHash, current.slug, shiftJoin('Sam').body);
    store.shifts.confirmPlace(owner, current.id, offer.id);
    time = Date.parse('2027-01-08T16:00:00Z');
    const report = store.shifts.saveReport(owner, current.id, {
      version: 0, outcome: 'Set up the room', visible: true, attendance: [{ id: offer.id, minutes: 52 }],
    });
    store.close();
    store = null;
    store = createStore(path, { clock });
    assert.deepEqual(store.shifts.forListing(owner, current.id).report, report);
    const guest = store.shifts.passes.activePass(guestHash);
    assert.equal(store.shifts.passes.list(guest.id, current.slug)[0].id, guestPass.id);
    const offers = store.listVolunteerOffers(volunteer);
    assert.deepEqual(offers.find(({ id }) => id === oldOffer.id), oldOffer);
    assert.equal(offers.find(({ id }) => id === offer.id).shift.verifiedMinutes, 52);
    assert.equal(store.getPublicProfile(profile.slug).garden.length, 1);
  } finally {
    store?.close();
    for (const suffix of ['', '-wal', '-shm']) rmSync(path + suffix, { force: true });
    rmdirSync(folder);
  }
});

test('backup and restore keep a fulfilled request and private service records', () => {
  const folder = mkdtempSync(join(tmpdir(), 'public-horses-backup-'));
  const database = join(folder, 'marketplace.sqlite');
  const snapshot = join(folder, 'snapshot.sqlite');
  const restoredFile = join(folder, 'restored.sqlite');
  const backupScript = fileURLToPath(new URL('../scripts/backup-database.mjs', import.meta.url));
  const fulfilledAt = '2027-01-07T12:00:00.000Z';
  const clock = () => Date.parse(fulfilledAt);
  const completion = 'Sort and label one cart of donations.';
  const note = 'I sorted one cart.';
  const reflection = 'The labels helped the next crew.';
  let source, restored;
  try {
    source = createStore(database, { clock });
    const owner = source.createAccount('Organizer', 'organizer@example.org', 'disabled').id;
    const reviewer = source.createAccount('Reviewer', 'reviewer@example.org', 'disabled').id;
    const supporter = source.createAccount('Supporter', 'supporter@example.org', 'disabled').id;
    const draft = source.createProject(owner, { ...request, completion });
    const submitted = source.submitProject(owner, draft.id, draft.version);
    const published = source.reviewProject(reviewer, draft.id, { version: submitted.version, decision: 'publish' });
    const fulfilled = source.closeProject(owner, draft.id, published.version, true);
    const seed = source.recordSupport(supporter, {
      projectId: fulfilled.id, type: 'time', intention: 'nourishment', note, requestId: randomUUID(),
    });
    source.updateSeedReflection(supporter, seed.id, reflection);

    execFileSync(process.execPath, [backupScript, database, snapshot], { timeout: 20_000 });
    execFileSync(process.execPath, [backupScript, snapshot, restoredFile], { timeout: 20_000 });

    restored = createStore(restoredFile, { clock });
    const [owned] = restored.listOwned(owner);
    assert.equal(owned.status, 'closed');
    const project = restored.getPublic(fulfilled.slug);
    assert.equal(project.id, fulfilled.id);
    assert.equal(project.fulfilledAt, fulfilledAt);
    assert.equal(project.completion, completion);
    assert.equal(project.open, false);
    assert.deepEqual(project.needs, request.needs.map((need) => ({ ...need, url: null })));
    assert.deepEqual(restored.listSeeds(supporter), [{ ...seed, note, reflection }]);
    assert.deepEqual(restored.listSeeds(reviewer), []);
  } finally {
    restored?.close();
    source?.close();
    for (const path of [database, snapshot, restoredFile]) {
      for (const suffix of ['', '-wal', '-shm']) rmSync(path + suffix, { force: true });
    }
    rmdirSync(folder);
  }
});

test('opening a previous database keeps closed listings and original private service notes', () => {
  const folder = mkdtempSync(join(tmpdir(), 'public-horses-migrate-'));
  const database = join(folder, 'marketplace.sqlite');
  const clock = () => Date.parse('2027-01-07T12:00:00Z');
  try {
    const setup = createStore(database, { clock });
    let owner, reviewer, draft, seed;
    try {
      owner = setup.createAccount('Organizer', 'organizer@example.org', 'disabled').id;
      reviewer = setup.createAccount('Reviewer', 'reviewer@example.org', 'disabled').id;
      draft = setup.createProject(owner, request);
      const submitted = setup.submitProject(owner, draft.id, draft.version);
      const published = setup.reviewProject(reviewer, draft.id, { version: submitted.version, decision: 'publish' });
      seed = setup.recordSupport(reviewer, {
        projectId: draft.id, type: 'time', intention: 'nourishment', note: 'Original private note', requestId: randomUUID(),
      });
      setup.closeProject(owner, draft.id, published.version);
    } finally {
      setup.close();
    }

    const previous = new DatabaseSync(database);
    try {
      previous.exec(`DROP TABLE service_feedback;
        DROP TABLE service_concerns;
        ALTER TABLE members DROP COLUMN concern_steward;
        DROP TABLE service_confirmations;
        ALTER TABLE projects DROP COLUMN volunteer_fit;
        ALTER TABLE projects DROP COLUMN completion;
        ALTER TABLE projects DROP COLUMN fulfilled_at;
        ALTER TABLE seeds DROP COLUMN reflection;`);
    } finally {
      previous.close();
    }

    for (let iteration = 0; iteration < 2; iteration += 1) {
      const migrated = createStore(database, { clock });
      try {
        const [closed] = migrated.listOwned(owner);
        assert.equal(closed.id, draft.id);
        assert.equal(closed.status, 'closed');
        assert.equal(closed.volunteerFit, '');
        assert.equal(closed.completion, '');
        assert.equal(closed.fulfilledAt, null);
        assert.deepEqual(migrated.listSeeds(reviewer), [seed]);
        assert.deepEqual(migrated.serviceFeedback.forOrganizer(owner), []);
        if (iteration === 1) migrated.requestServiceConfirmation(reviewer, seed.id, 'I helped before the listing closed.');
      } finally {
        migrated.close();
      }
    }

    const beforeFeedback = new DatabaseSync(database);
    try {
      beforeFeedback.exec('DROP TABLE service_feedback;');
    } finally {
      beforeFeedback.close();
    }
    const reopened = createStore(database, { clock });
    try {
      const [exchange] = reopened.serviceFeedback.forOrganizer(owner);
      assert.deepEqual(reopened.serviceFeedback.forOrganizer(owner), [{
        id: exchange.id, projectTitle: draft.title, projectSlug: draft.slug, volunteerName: 'Reviewer',
        volunteer: null, organizer: null,
      }]);
      assert.equal(reopened.listSeeds(reviewer)[0].confirmation.status, 'pending');
    } finally {
      reopened.close();
    }
  } finally {
    for (const name of ['marketplace.sqlite', 'marketplace.sqlite-wal', 'marketplace.sqlite-shm']) {
      rmSync(join(folder, name), { force: true });
    }
    rmdirSync(folder);
  }
});
