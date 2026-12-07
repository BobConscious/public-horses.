import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router, json } from 'express';
import { listingImageInput } from './listing-image.js';
import { greetingInput } from './venues.js';
import { guestPassLifetime } from './shift-pass.js';
import { emailAddress, HttpError, requireThat, text } from './validation.js';

const derive = promisify(scrypt);
const cookieName = 'ph_session';
const sessionLifetime = 30 * 24 * 60 * 60 * 1000;
const authWindow = 10 * 60 * 1000;
const digest = (token) => createHash('sha256').update(token).digest('hex');
const tokenPattern = /^[0-9a-f]{64}$/u;

function cookieToken(req, name = cookieName) {
  const pair = req.get('cookie')?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(name + '='));
  const token = pair?.slice(name.length + 1);
  return tokenPattern.test(token ?? '') ? token : undefined;
}

function body(req) {
  requireThat(req.is('application/json') && req.body && !Array.isArray(req.body)
    && typeof req.body === 'object', 400, 'Send the request as a JSON object.');
  return req.body;
}

function sendVenueMedia(req, res, { contentType, bytes }) {
  res.type(contentType);
  if (contentType.startsWith('video/')) {
    res.set('Accept-Ranges', 'bytes');
    const range = req.range(bytes.length, { combine: true });
    if (range === -1) return res.status(416).set('Content-Range', `bytes */${bytes.length}`).end();
    if (range?.type === 'bytes' && range.length === 1 && !req.get('If-Range')) {
      const { start, end } = range[0];
      return res.status(206).set('Content-Range', `bytes ${start}-${end}/${bytes.length}`)
        .set('Content-Length', String(end - start + 1)).end(req.method === 'HEAD' ? undefined : bytes.subarray(start, end + 1));
    }
  }
  res.set('Content-Length', String(bytes.length)).end(req.method === 'HEAD' ? undefined : bytes);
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

function rateLimiter(limit, message) {
  const attempts = new Map();
  let sweepAt = 0;
  return (req, res, next) => {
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
    if (entry.count > limit) {
      res.set('Retry-After', String(Math.ceil((entry.endsAt - now) / 1000)));
      throw new HttpError(429, message);
    }
    next();
  };
}

export function createApi(store, { demo = false, secureCookies = false, clerk } = {}) {
  const api = Router();
  const guestCookie = secureCookies ? '__Host-ph_shift_pass' : 'ph_shift_pass';
  const cookies = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/' };
  const requireRate = rateLimiter(30, 'Too many sign-in attempts. Try again in a few minutes.');
  const joinRate = rateLimiter(150, 'Too many shift requests. Try again in a few minutes.');
  const passes = store.shifts.passes;

  function guest(req) {
    const token = cookieToken(req, guestCookie);
    const pass = token ? passes.activePass(digest(token)) : null;
    return pass?.id ? pass : null;
  }

  const account = (req) => clerk ? clerk.member(req, store) : req.member;

  async function attendee(req, _res, next) {
    req.attendee = await account(req) ?? guest(req);
    requireThat(req.attendee, 401, 'Open your shift pass or sign in to continue.');
    next();
  }

  function startSession(req, res, user) {
    if (req.sessionToken) store.endSession(digest(req.sessionToken));
    const token = randomBytes(32).toString('hex');
    store.startSession(user.id, digest(token), sessionLifetime);
    res.cookie(cookieName, token, { ...cookies, maxAge: sessionLifetime });
  }

  async function signedIn(req, _res, next) {
    req.member = await account(req);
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
  api.get('/projects/:slug/venue-media/:role', (req, res) =>
    sendVenueMedia(req, res, store.venues.readPublic(req.params.slug, req.params.role, demo)));
  api.get('/profiles/:slug', (req, res) => res.json(store.getPublicProfile(req.params.slug, demo)));
  api.get('/community', (_req, res) => res.json(store.practiceCommunity.list(demo)));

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
  api.get('/mine/venues', signedIn, (req, res) => res.json({ venues: store.venues.list(req.member.id) }));
  api.post('/mine/venues', signedIn, projectJson, async (req, res) => {
    const input = body(req);
    const doorway = await listingImageInput(input.doorway);
    res.status(201).json({ venue: store.venues.save(req.member.id, input, doorway) });
  });
  api.patch('/mine/venues/:id', signedIn, projectJson, async (req, res) => {
    const input = body(req);
    const doorway = await listingImageInput(input.doorway);
    res.json({ venue: store.venues.save(req.member.id, input, doorway, req.params.id) });
  });
  api.get('/mine/venues/:id/media/:role', signedIn, (req, res) =>
    sendVenueMedia(req, res, store.venues.readPrivate(req.member.id, req.params.id, req.params.role)));
  api.post('/mine/shifts/quick', signedIn, projectJson, async (req, res) => {
    const input = body(req);
    const media = await greetingInput(input.greeting);
    res.status(201).json({ project: store.venues.publish(req.member.id, input, media) });
  });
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
    const access = source === 'volunteer' ? attendee : signedIn;
    const owner = (req) => (req.attendee ?? req.member).id;
    api.get(path, access, (req, res) =>
      res.json({ photos: store.gardenPhotos.list(owner(req), req.params.id, source) }));
    api.post(path, access, projectJson, async (req, res) => {
      const { id } = req.params;
      store.gardenPhotos.requireAccess(owner(req), id, source);
      const image = await listingImageInput(body(req).image);
      requireThat(image?.bytes?.length, 400, 'Choose a photo file.');
      res.status(201).json({ photos: store.gardenPhotos.add(owner(req), id, source, image) });
    });
    api.get(path + '/:photo', access, (req, res) => {
      const bytes = store.gardenPhotos.read(owner(req), req.params.id, source, req.params.photo);
      res.json({ dataUrl: 'data:image/webp;base64,' + bytes.toString('base64') });
    });
    api.delete(path + '/:photo', access, (req, res) =>
      res.json({ photos: store.gardenPhotos.remove(owner(req), req.params.id, source, req.params.photo) }));
  }

  seedPhotoRoutes('/garden/:id/photos', 'volunteer');
  seedPhotoRoutes('/mine/service-confirmations/:id/photos', 'organizer');
  api.put('/mine/projects/:id/shift/report', signedIn, json({ limit: '256kb', inflate: false }), (req, res) =>
    res.json({ report: store.shifts.saveReport(req.member.id, req.params.id, body(req)) }));
  api.use(json({ limit: '24kb' }));

  api.get('/session', async (req, res) => {
    const user = await account(req);
    const shiftGuest = !user && guest(req);
    res.json({ user, demo, ...(shiftGuest && { shiftGuest }),
      ...(clerk && { clerkSessionId: req.clerkSessionId ?? null }) });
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

  api.get('/shifts', async (req, res) => {
    const member = await account(req) ?? guest(req);
    res.json({ passes: passes.list(member?.id, typeof req.query.project === 'string' ? req.query.project : null) });
  });
  api.get('/shifts/active', attendee, (req, res) =>
    res.json({ pass: passes.active(req.attendee.id) }));
  api.put('/shifts/:id/release', attendee, (req, res) =>
    res.json({ pass: passes.dismissRelease(req.attendee.id, req.params.id) }));
  api.get('/community/practice-invitation', attendee, (req, res) =>
    res.json({ eligible: store.practiceCommunity.eligible(req.attendee.id) }));
  api.post('/shifts/pass', joinRate, async (req, res) => {
    if (!await account(req)) {
      const existing = cookieToken(req, guestCookie);
      if (!existing || !passes.activePass(digest(existing))) {
        const token = randomBytes(32).toString('hex');
        passes.issue(digest(token));
        res.cookie(guestCookie, token, { ...cookies, maxAge: guestPassLifetime });
      }
    }
    res.json({ ok: true });
  });
  api.post('/projects/:slug/shift/join', joinRate, async (req, res) => {
    const member = await account(req);
    const token = cookieToken(req, guestCookie);
    requireThat(member || token, 400, 'Allow cookies in this browser to open a private shift pass.');
    const pass = passes.join(member?.id, !member ? digest(token) : null, req.params.slug, body(req));
    res.status(201).json({ pass });
  });
  api.put('/shifts/:id/arrival', attendee, (req, res) =>
    res.json({ pass: passes.arrive(req.attendee.id, req.params.id) }));
  api.put('/shifts/:id/buddy', attendee, (req, res) =>
    res.json({ pass: passes.invite(req.attendee.id, req.params.id, body(req).reserve) }));
  api.put('/shifts/:id/pair', attendee, (req, res) =>
    res.json({ pass: passes.preference(req.attendee.id, req.params.id, body(req).preference) }));
  api.post('/shifts/:id/checkout/tap', attendee, (req, res) =>
    res.json({ checkout: passes.tap(req.attendee.id, req.params.id, body(req).checkoutId) }));
  api.delete('/shifts/:id', attendee, (req, res) => {
    passes.withdraw(req.attendee.id, req.params.id);
    res.json({ ok: true });
  });

  api.get('/mine/profiles', signedIn, (req, res) => res.json({ profiles: store.listOwnedProfiles(req.member.id) }));
  api.post('/mine/profiles', signedIn, (req, res) =>
    res.status(201).json({ profile: store.createProfile(req.member.id, body(req)) }));
  api.patch('/mine/profiles/:id', signedIn, (req, res) =>
    res.json({ profile: store.updateProfile(req.member.id, req.params.id, body(req)) }));
  api.get('/mine/profiles/:id/practice-invitation', signedIn, (req, res) =>
    res.json(store.practiceCommunity.ownedInvitation(req.member.id, req.params.id)));
  api.put('/mine/profiles/:id/practice-invitation', signedIn, (req, res) =>
    res.json({ invitation: store.practiceCommunity.publish(req.member.id, req.params.id, body(req)) }));
  api.delete('/mine/profiles/:id/practice-invitation', signedIn, (req, res) =>
    res.json({ invitation: store.practiceCommunity.withdraw(req.member.id, req.params.id, body(req).version) }));
  api.get('/mine/projects', signedIn, (req, res) => res.json({ projects: store.listOwned(req.member.id) }));
  api.get('/mine/projects/:id/offers', signedIn, (req, res) =>
    res.json({ offers: store.listProjectOffers(req.member.id, req.params.id) }));
  api.get('/mine/projects/:id/shift', signedIn, (req, res) =>
    res.json(store.shifts.forListing(req.member.id, req.params.id)));
  api.put('/mine/projects/:id/shift/places/:offer', signedIn, (req, res) => {
    store.shifts.confirmPlace(req.member.id, req.params.id, req.params.offer);
    res.json({ ok: true });
  });
  api.put('/mine/projects/:id/shift/places/:offer/checkout', signedIn, (req, res) => {
    passes.confirm(req.member.id, req.params.id, req.params.offer);
    res.json(store.shifts.forListing(req.member.id, req.params.id));
  });
  api.post('/mine/projects/:id/shift/places/:offer/checkout', signedIn, (req, res) =>
    res.json({ checkout: passes.prepareCheckout(req.member.id, req.params.id, req.params.offer) }));
  api.post('/mine/projects/:id/shift/places/:offer/checkout/tap', signedIn, (req, res) =>
    res.json({ checkout: passes.tap(req.member.id, req.params.offer, body(req).checkoutId, req.params.id) }));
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
  api.get('/garden', attendee, (req, res) => res.json({ seeds: store.listSeeds(req.attendee.id) }));
  api.post('/garden/:id/confirmation', signedIn, (req, res) =>
    res.json({ seed: store.requestServiceConfirmation(req.member.id, req.params.id, body(req).note) }));
  api.patch('/garden/:id/reflection', attendee, (req, res) =>
    res.json({ seed: store.updateSeedReflection(req.attendee.id, req.params.id, body(req).reflection) }));
  api.post('/garden/:id/plant', attendee, (req, res) => {
    const { plot, quality } = body(req);
    res.json({ seed: store.plantSeed(req.attendee.id, req.params.id, plot, quality) });
  });
  api.post('/garden/:id/water', attendee, (req, res) => {
    res.json({ seed: store.waterSeed(req.attendee.id, req.params.id, body(req).quality) });
  });
  api.post('/garden/:id/harvest', attendee, (req, res) => {
    body(req);
    res.json({ seed: store.harvestSeed(req.attendee.id, req.params.id) });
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
