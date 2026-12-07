import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router, json } from 'express';
import { listingImageInput } from './listing-image.js';
import { emailAddress, HttpError, requireThat, text } from './validation.js';

const derive = promisify(scrypt);
const cookieName = 'ph_session';
const sessionLifetime = 30 * 24 * 60 * 60 * 1000;
const authWindow = 10 * 60 * 1000;
const authAttempts = 30;
const digest = (token) => createHash('sha256').update(token).digest('hex');

function cookieToken(req) {
  const pair = req.get('cookie')?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(cookieName + '='));
  const token = pair?.slice(cookieName.length + 1);
  return /^[0-9a-f]{64}$/u.test(token ?? '') ? token : undefined;
}

function body(req) {
  requireThat(req.is('application/json') && req.body && !Array.isArray(req.body)
    && typeof req.body === 'object', 400, 'Send the request as a JSON object.');
  return req.body;
}

function chosenPassword(value) {
  requireThat(typeof value === 'string' && value.length >= 10 && value.length <= 128, 400,
    'Enter a password with 10 to 128 characters.');
  return value;
}

async function hashPassword(value) {
  const salt = randomBytes(16);
  const key = await derive(chosenPassword(value), salt, 64);
  return salt.toString('hex') + ':' + key.toString('hex');
}

async function validPassword(value, record) {
  const stored = record?.password_hash;
  const validHash = typeof stored === 'string' && /^[0-9a-f]{32}:[0-9a-f]{128}$/u.test(stored);
  const salt = validHash ? Buffer.from(stored.slice(0, 32), 'hex') : Buffer.alloc(16);
  const expected = validHash ? Buffer.from(stored.slice(33), 'hex') : Buffer.alloc(64);
  const key = await derive(chosenPassword(value), salt, 64);
  return timingSafeEqual(key, expected) && validHash;
}

function accountView(row) {
  return {
    id: row.id, name: row.name, email: row.email, reviewer: Boolean(row.reviewer),
    concernSteward: Boolean(row.concern_steward),
  };
}

export function createApi(store, { demo = false, secureCookies = false, clerk } = {}) {
  const api = Router();
  const cookies = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/' };
  const attempts = new Map();
  let sweepAt = 0;

  function requireRate(req, res, next) {
    const now = Date.now();
    if (now >= sweepAt) {
      for (const [address, entry] of attempts) if (entry.endsAt <= now) attempts.delete(address);
      sweepAt = now + authWindow;
    }
    const address = req.ip;
    let entry = attempts.get(address);
    if (!entry || entry.endsAt <= now) {
      entry = { count: 0, endsAt: now + authWindow };
      attempts.set(address, entry);
    }
    entry.count += 1;
    if (entry.count > authAttempts) {
      res.set('Retry-After', String(Math.ceil((entry.endsAt - now) / 1000)));
      throw new HttpError(429, 'Too many sign-in attempts. Try again in a few minutes.');
    }
    next();
  }

  function startSession(req, res, user) {
    if (req.sessionToken) store.endSession(digest(req.sessionToken));
    const token = randomBytes(32).toString('hex');
    store.startSession(user.id, digest(token), sessionLifetime);
    res.cookie(cookieName, token, { ...cookies, maxAge: sessionLifetime });
  }

  async function signedIn(req, _res, next) {
    if (clerk) req.member = await clerk.member(req, store);
    requireThat(req.member, 401, 'Sign in to continue.');
    next();
  }

  function reviewer(req, _res, next) {
    requireThat(req.member.reviewer, 403, 'Review access is required.');
    next();
  }

  api.get('/auth-config', (_req, res) => res.json(clerk
    ? { mode: 'clerk', publishableKey: clerk.publishableKey }
    : { mode: 'local' }));
  api.get('/projects', (_req, res) => res.json({ projects: store.listPublic(demo) }));
  api.get('/projects/:slug', (req, res) => res.json({ project: store.getPublic(req.params.slug, demo) }));
  api.get('/projects/:slug/image', (req, res) => {
    const image = store.getPublicProjectImage(req.params.slug, demo);
    res.type('image/webp').send(image);
  });
  api.get('/profiles/:slug', (req, res) => res.json(store.getPublicProfile(req.params.slug, demo)));

  if (clerk) {
    api.use(clerk.middleware);
  } else {
    api.use((req, _res, next) => {
      req.sessionToken = cookieToken(req);
      req.member = req.sessionToken ? store.sessionUser(digest(req.sessionToken)) : null;
      next();
    });
  }

  const projectJson = json({ limit: '3mb', inflate: false });
  api.post('/projects', signedIn, projectJson, async (req, res) => {
    const input = body(req);
    const image = await listingImageInput(input.image);
    res.status(201).json({ project: store.createProject(req.member.id, input, image) });
  });
  api.patch('/mine/projects/:id', signedIn, projectJson, async (req, res) => {
    const input = body(req);
    const image = await listingImageInput(input.image);
    res.json({ project: store.updateProject(req.member.id, req.params.id, input, image) });
  });

  function seedPhotoRoutes(path, source) {
    api.get(path, signedIn, (req, res) =>
      res.json({ photos: store.gardenPhotos.list(req.member.id, req.params.id, source) }));
    api.post(path, signedIn, projectJson, async (req, res) => {
      const { id } = req.params;
      store.gardenPhotos.requireAccess(req.member.id, id, source);
      const image = await listingImageInput(body(req).image);
      requireThat(image?.bytes?.length, 400, 'Choose a photo file.');
      res.status(201).json({ photos: store.gardenPhotos.add(req.member.id, id, source, image) });
    });
    api.get(path + '/:photo', signedIn, (req, res) => {
      const bytes = store.gardenPhotos.read(req.member.id, req.params.id, source, req.params.photo);
      res.json({ dataUrl: 'data:image/webp;base64,' + bytes.toString('base64') });
    });
    api.delete(path + '/:photo', signedIn, (req, res) =>
      res.json({ photos: store.gardenPhotos.remove(req.member.id, req.params.id, source, req.params.photo) }));
  }

  seedPhotoRoutes('/garden/:id/photos', 'volunteer');
  seedPhotoRoutes('/mine/service-confirmations/:id/photos', 'organizer');
  api.put('/mine/projects/:id/shift/report', signedIn, json({ limit: '256kb', inflate: false }), (req, res) =>
    res.json({ report: store.shifts.saveReport(req.member.id, req.params.id, body(req)) }));
  api.use(json({ limit: '24kb' }));

  api.get('/session', async (req, res) => {
    const user = clerk ? await clerk.member(req, store) : req.member;
    res.json(clerk ? { user, demo, clerkSessionId: req.clerkSessionId ?? null } : { user, demo });
  });
  if (!clerk) {
    api.post('/accounts', requireRate, async (req, res) => {
      const { name, email, password } = body(req);
      const cleanName = text(name, 'Your name', 80);
      const cleanEmail = emailAddress(email);
      const user = store.createAccount(cleanName, cleanEmail, await hashPassword(password));
      startSession(req, res, user);
      res.status(201).json({ user });
    });
    api.post('/session', requireRate, async (req, res) => {
      const { email, password } = body(req);
      const row = store.accountCredentials(emailAddress(email));
      requireThat(await validPassword(password, row), 401, 'The email or password is incorrect.');
      const user = accountView(row);
      startSession(req, res, user);
      res.json({ user });
    });
    api.delete('/session', (req, res) => {
      if (req.sessionToken) store.endSession(digest(req.sessionToken));
      res.clearCookie(cookieName, cookies);
      res.json({ ok: true });
    });
  }

  api.get('/mine/profiles', signedIn, (req, res) => res.json({ profiles: store.listOwnedProfiles(req.member.id) }));
  api.post('/mine/profiles', signedIn, (req, res) =>
    res.status(201).json({ profile: store.createProfile(req.member.id, body(req)) }));
  api.patch('/mine/profiles/:id', signedIn, (req, res) =>
    res.json({ profile: store.updateProfile(req.member.id, req.params.id, body(req)) }));
  api.get('/mine/projects', signedIn, (req, res) => res.json({ projects: store.listOwned(req.member.id) }));
  api.get('/mine/projects/:id/offers', signedIn, (req, res) =>
    res.json({ offers: store.listProjectOffers(req.member.id, req.params.id) }));
  api.get('/mine/projects/:id/shift', signedIn, (req, res) =>
    res.json(store.shifts.forListing(req.member.id, req.params.id)));
  api.put('/mine/projects/:id/shift/places/:offer', signedIn, (req, res) => {
    store.shifts.confirmPlace(req.member.id, req.params.id, req.params.offer);
    res.json({ ok: true });
  });
  api.get('/mine/volunteer', signedIn, (req, res) => res.json({
    profile: store.volunteerProfile(req.member.id), offers: store.listVolunteerOffers(req.member.id),
  }));
  api.put('/mine/volunteer', signedIn, (req, res) => res.json({ profile: store.saveVolunteerProfile(req.member.id, body(req)) }));
  api.delete('/mine/volunteer/offers/:id', signedIn, (req, res) => {
    store.withdrawVolunteerOffer(req.member.id, req.params.id);
    res.json({ ok: true });
  });
  api.post('/projects/:slug/offers/:type', signedIn, (req, res) =>
    res.status(201).json({ offer: store.sendVolunteerOffer(req.member.id, req.params.slug, req.params.type, body(req)) }));
  api.get('/project-images/:id/preview', signedIn, (req, res) => {
    const image = store.getProjectImagePreview(req.params.id, req.member);
    res.json({ dataUrl: 'data:image/webp;base64,' + image.toString('base64') });
  });
  api.post('/mine/projects/:id/submit', signedIn, (req, res) =>
    res.json({ project: store.submitProject(req.member.id, req.params.id, body(req).version) }));
  api.post('/mine/projects/:id/close', signedIn, (req, res) => {
    const { version, fulfilled } = body(req);
    res.json({ project: store.closeProject(req.member.id, req.params.id, version, fulfilled) });
  });
  const garden = store.organizationGarden;
  api.get('/mine/projects/:id/garden-plots', signedIn, (req, res) =>
    res.json({ plots: garden.forListing(req.member.id, req.params.id) }));
  api.post('/mine/projects/:id/garden-plots', signedIn, (req, res) =>
    res.status(201).json({ plot: garden.publish(req.member.id, req.params.id, body(req)) }));
  api.patch('/mine/projects/:id/garden-plots/:plot', signedIn, (req, res) =>
    res.json({ plot: garden.update(req.member.id, req.params.id, req.params.plot, body(req)) }));
  api.get('/mine/service-confirmations', signedIn, (req, res) =>
    res.json({ requests: store.listServiceConfirmations(req.member.id), confirmed: store.listConfirmedService(req.member.id) }));
  api.post('/mine/service-confirmations/:id', signedIn, (req, res) => {
    const { status, note } = body(req);
    res.json({ confirmation: store.decideServiceConfirmation(req.member.id, req.params.id, status, note) });
  });

  const feedback = store.serviceFeedback;
  api.get('/projects/:slug/feedback', signedIn, (req, res) =>
    res.json(feedback.forOpportunity(req.member.id, req.params.slug)));
  api.post('/projects/:slug/feedback', signedIn, (req, res) =>
    res.json({ feedback: feedback.shareExperience(req.member.id, req.params.slug, body(req)) }));
  api.post('/projects/:slug/concerns', signedIn, (req, res) =>
    res.json({ concern: feedback.reportConcern(req.member.id, req.params.slug, body(req)) }));
  api.get('/mine/service-feedback', signedIn, (req, res) =>
    res.json({ exchanges: feedback.forOrganizer(req.member.id) }));
  api.post('/mine/service-feedback/:id', signedIn, (req, res) =>
    res.json({ exchange: feedback.shareOrganizerFeedback(req.member.id, req.params.id, body(req).note) }));
  api.get('/concerns', signedIn, (req, res) =>
    res.json({ concerns: feedback.forSteward(req.member.id) }));
  api.post('/concerns/:id/review', signedIn, (req, res) =>
    res.json({ concern: feedback.reviewConcern(req.member.id, req.params.id, body(req).reply) }));

  api.get('/review', signedIn, reviewer, (req, res) => res.json({ projects: store.reviewQueue(req.member.id) }));
  api.post('/review/:id', signedIn, reviewer, (req, res) =>
    res.json({ project: store.reviewProject(req.member.id, req.params.id, body(req)) }));

  api.post('/support', signedIn, (req, res) =>
    res.status(201).json({ seed: store.recordSupport(req.member.id, body(req), demo) }));
  api.get('/garden', signedIn, (req, res) => res.json({ seeds: store.listSeeds(req.member.id) }));
  api.post('/garden/:id/confirmation', signedIn, (req, res) =>
    res.json({ seed: store.requestServiceConfirmation(req.member.id, req.params.id, body(req).note) }));
  api.patch('/garden/:id/reflection', signedIn, (req, res) =>
    res.json({ seed: store.updateSeedReflection(req.member.id, req.params.id, body(req).reflection) }));
  api.post('/garden/:id/plant', signedIn, (req, res) =>
    res.json({ seed: store.plantSeed(req.member.id, req.params.id, body(req).plot) }));
  api.post('/garden/:id/water', signedIn, (req, res) => {
    body(req);
    res.json({ seed: store.waterSeed(req.member.id, req.params.id) });
  });
  api.post('/garden/:id/harvest', signedIn, (req, res) => {
    body(req);
    res.json({ seed: store.harvestSeed(req.member.id, req.params.id) });
  });

  api.use((_req, res) => res.status(404).json({ error: 'This API route does not exist.' }));
  api.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
    if (error.status === 400 || error.status === 413 || error.status === 415) {
      return res.status(error.status).json({ error: 'Send a valid JSON request within the size limit.' });
    }
    console.error('Public Horses API request failed.', error.code ?? error.name);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return api;
}
