import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createGardenPhotos } from './garden-photos.js';
import { createOrganizationGarden } from './organization-garden.js';
import { findPlace } from './places.js';
import { createServiceFeedback } from './service-feedback.js';
import { createShifts } from './shifts.js';
import { createVenues } from './venues.js';
import { createPracticeCommunity } from './practice-community.js';
import { practiceQualities } from '../shared/practice.js';
import { seedReminder } from '../shared/shifts.js';
import { emailAddress, expectVersion, profileInput, projectInput, requireThat, supportInput, text, volunteerOfferInput, volunteerProfileInput } from './validation.js';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
const demoOrganizer = 'demo-organizer';
const demoReviewer = 'demo-reviewer';
const fieldArt = { nourishment: 'pantry', livelihood: 'tools', happiness: 'reading' };
const profileDetails = `SELECT p.id, p.slug, p.kind, p.demo, v.version, v.name, v.bio, v.location, v.website_url
  FROM profiles p JOIN profile_revisions v ON v.profile_id = p.id`;
const seedDetails = `SELECT s.*, c.status AS confirmation_status, c.request_note, c.requested_at, c.organizer_note, c.decided_at,
  checkin.verified_at AS shift_verified_at, attendance.served_minutes AS shift_minutes,
  (p.demo = 0 AND p.owner_id <> s.member_id) AS confirmation_eligible
  FROM seeds s JOIN projects p ON p.id = s.project_id
  LEFT JOIN service_confirmations c ON c.seed_id = s.id
  LEFT JOIN shift_checkins checkin ON checkin.seed_id = s.id
  LEFT JOIN volunteer_offers attendance ON attendance.id = checkin.offer_id`;
const volunteerOfferDetails = `SELECT o.*, p.slug, p.title, p.organization, p.location,
  s.starts_at AS shift_starts_at, s.ends_at AS shift_ends_at, s.time_zone,
  r.recorded_at AS report_recorded_at, c.verified_at AS checkout_at
  FROM volunteer_offers o JOIN projects p ON p.id = o.project_id
  LEFT JOIN project_shifts s ON s.project_id = p.id LEFT JOIN shift_reports r ON r.project_id = p.id
  LEFT JOIN shift_checkins c ON c.offer_id = o.id`;

function userView(row) {
  return row ? {
    id: row.id, name: row.name, email: row.email, reviewer: Boolean(row.reviewer),
    concernSteward: Boolean(row.concern_steward),
  } : null;
}

function checkClerkIdentity(issuer, subject) {
  const url = typeof issuer === 'string' && issuer.length <= 256 ? URL.parse(issuer) : null;
  requireThat(url?.protocol === 'https:' && url.origin === issuer, 400, 'Invalid Clerk issuer.');
  requireThat(typeof subject === 'string' && /^user_[A-Za-z0-9_-]{1,128}$/u.test(subject), 400,
    'Invalid Clerk user ID.');
}

function seedView(row, stamp) {
  return {
    id: row.id, projectTitle: row.project_title, intention: row.intention, note: row.note, type: row.type,
    reflection: row.reflection, quality: row.quality,
    createdAt: row.created_at, plantedAt: row.planted_at, wateredAt: row.watered_at,
    waters: row.waters, plot: row.plot, harvestedAt: row.harvested_at,
    waterReminder: row.shift_minutes > 0 && seedReminder(row.shift_verified_at, row.waters, stamp),
    canRequestConfirmation: Boolean(row.confirmation_eligible) && !row.confirmation_status && !row.shift_verified_at,
    confirmation: row.shift_minutes > 0 ? {
      status: 'confirmed', requestedAt: null, decidedAt: row.shift_verified_at, organizerNote: '',
    } : row.confirmation_status ? {
      status: row.confirmation_status, requestedAt: row.requested_at, decidedAt: row.decided_at,
      organizerNote: row.organizer_note,
    } : null,
  };
}

function seedQuality(value) {
  if (value === undefined) return null;
  requireThat(typeof value === 'string' && Object.hasOwn(practiceQualities, value), 400, 'Choose a quality to cultivate.');
  return value;
}

function profileView(row) {
  return {
    id: row.id, slug: row.slug, kind: row.kind, name: row.name, bio: row.bio, location: row.location,
    websiteUrl: row.website_url, version: row.version, demo: Boolean(row.demo),
  };
}

function volunteerProfileView({ mode = '', types = [], fields = [], placeId = null, maxMinutes = null, availability = '', skills = '' }) {
  return { mode, types, fields, placeId, place: findPlace(placeId), maxMinutes, availability, skills };
}

function volunteerOfferView(row, stamp) {
  let shift;
  if (row.shift_starts_at) {
    let status;
    if (row.served_minutes > 0) status = 'attended';
    else if (row.served_minutes === 0) status = 'absent';
    else if (row.confirmed_at) status = stamp >= row.shift_ends_at ? 'awaiting' : 'confirmed';
    else status = stamp >= row.shift_ends_at || row.report_recorded_at ? 'unconfirmed' : 'pending';
    shift = {
      status, canWithdraw: stamp < row.shift_starts_at, verifiedMinutes: row.served_minutes,
      startsAt: row.shift_starts_at, endsAt: row.shift_ends_at, timeZone: row.time_zone,
      organizer: row.organization, location: row.location, recordedAt: row.report_recorded_at ?? row.checkout_at,
    };
  }
  return {
    id: row.id, projectId: row.project_id, projectSlug: row.slug, projectTitle: row.title, type: row.type,
    name: row.name, email: row.email, availability: row.availability, note: row.note, createdAt: row.created_at,
    ...(shift && { shift }),
  };
}

function resourceSlug(title, id, fallback) {
  const stem = title.normalize('NFKD').replace(/[\u0300-\u036f]/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-').slice(0, 64).replace(/^-|-$/gu, '');
  return (stem || fallback) + '-' + id.slice(0, 8);
}

export function createStore(dbPath, { clock = Date.now } = {}) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');

  const get = (sql, ...values) => db.prepare(sql).get(...values);
  const all = (sql, ...values) => db.prepare(sql).all(...values);
  const run = (sql, ...values) => db.prepare(sql).run(...values);
  const now = () => new Date(clock()).toISOString();
  const today = () => now().slice(0, 10);
  const byId = (id) => get('SELECT * FROM projects WHERE id = ?', id);
  const volunteerPreferences = (member) => {
    const row = get('SELECT preferences FROM volunteer_profiles WHERE member_id = ?', member);
    return row ? JSON.parse(row.preferences) : null;
  };
  const projectLink = (id) => get(`SELECT p.*, l.place_id FROM project_profiles p
    LEFT JOIN project_places l ON l.project_id = p.project_id WHERE p.project_id = ?`, id);
  const seedById = (id) => get(`${seedDetails} WHERE s.id = ?`, id);
  const isOpen = (row, stamp, shift) => row.status === 'published'
    && (shift ? shift.startsAt > stamp : row.ends_at >= stamp.slice(0, 10));
  const isPublic = (row, includeDemo) => row && (row.status === 'published' || row.status === 'closed')
    && (includeDemo || row.demo === 0);
  const clerkMemberRow = (issuer, subject) => get(`SELECT m.* FROM members m
    JOIN member_identities i ON m.id = i.member_id WHERE i.issuer = ? AND i.subject = ?`, issuer, subject);

  function transaction(action) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function currentProfile(id) {
    return get(`${profileDetails} WHERE p.id = ? ORDER BY v.version DESC LIMIT 1`, id);
  }

  function ownedProfile(id, owner) {
    const profile = get(`${profileDetails} WHERE p.id = ? AND p.owner_id = ? AND p.demo = 0
      ORDER BY v.version DESC LIMIT 1`, id, owner);
    requireThat(profile, 404, 'Profile not found.');
    return profile;
  }

  function insertProfileRevision(id, version, data) {
    run(`INSERT INTO profile_revisions(profile_id, version, name, bio, location, website_url)
      VALUES(?, ?, ?, ?, ?, ?)`, id, version, data.name, data.bio, data.location, data.websiteUrl);
    return currentProfile(id);
  }

  function insertProfile(owner, data, { demo = 0, legacyName = null } = {}) {
    if (data.kind === 'person') {
      requireThat(!get("SELECT 1 FROM profiles WHERE owner_id = ? AND kind = 'person'", owner), 409,
        'This account already has a person profile.');
    }
    const id = demo
      ? createHash('sha256').update(JSON.stringify([owner, legacyName])).digest('hex')
      : randomUUID();
    run('INSERT INTO profiles(id, slug, owner_id, kind, demo, legacy_name) VALUES(?, ?, ?, ?, ?, ?)',
      id, resourceSlug(data.name, id, 'profile'), owner, data.kind, demo, legacyName);
    return insertProfileRevision(id, 1, data);
  }

  function legacyProfile(owner, name, demo = 0) {
    const existing = get(`SELECT id FROM profiles WHERE owner_id = ? AND demo = ? AND legacy_name = ?`,
      owner, demo, name);
    return existing ? currentProfile(existing.id) : insertProfile(owner, {
      kind: 'organization', name, bio: '', location: '', websiteUrl: '',
    }, { demo, legacyName: name });
  }

  function demoProfile(input, organization) {
    if (!input) return legacyProfile(demoOrganizer, organization, 1);
    const data = profileInput(input);
    const legacyName = data.kind === 'person' ? 'seed:person' : `seed:organization:${data.name}`;
    const existing = get('SELECT id FROM profiles WHERE owner_id = ? AND demo = 1 AND legacy_name = ?',
      demoOrganizer, legacyName);
    if (!existing) return insertProfile(demoOrganizer, data, { demo: 1, legacyName });
    const current = currentProfile(existing.id);
    const view = profileView(current);
    return Object.keys(data).every((key) => view[key] === data[key])
      ? current
      : insertProfileRevision(current.id, current.version + 1, data);
  }

  function selectProjectProfile(owner, data, row) {
    if (data.profileId !== undefined) return ownedProfile(data.profileId, owner);
    if (row) {
      const linked = ownedProfile(projectLink(row.id).profile_id, owner);
      if (!data.organization || data.organization === row.organization || data.organization === linked.name) {
        return linked;
      }
    }
    requireThat(data.organization, 400, 'Choose a person or organization profile.');
    return legacyProfile(owner, data.organization);
  }

  function setProjectProfile(projectId, owner, profile, listingType = 'project', schedule = '') {
    run(`INSERT INTO project_profiles(project_id, owner_id, profile_id, profile_version, listing_type, schedule)
      VALUES(?, ?, ?, ?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET
      profile_id = excluded.profile_id, profile_version = excluded.profile_version,
      listing_type = excluded.listing_type, schedule = excluded.schedule`,
    projectId, owner, profile.id, profile.version, listingType, schedule);
  }

  function projectView(row, stamp, internal = false) {
    const needs = all('SELECT type, detail, url FROM needs WHERE project_id = ? ORDER BY rowid', row.id);
    const shift = shifts.forProject(row.id);
    const venue = shift ? venues.forProject(row.id, row.slug) : null;
    const open = isOpen(row, stamp, shift);
    const link = projectLink(row.id);
    const image = get('SELECT alt FROM project_images WHERE project_id = ?', row.id);
    const editable = internal && (row.status === 'draft' || row.status === 'changes_requested');
    const profile = profileView(editable ? currentProfile(link.profile_id) :
      get(`${profileDetails} WHERE p.id = ? AND v.version = ?`, link.profile_id, link.profile_version));
    const view = {
      id: row.id, slug: row.slug, title: row.title, organization: profile.name, profile, location: row.location,
      summary: row.summary, story: row.story, field: row.field, endsAt: row.ends_at, listingType: link.listing_type,
      volunteerFit: row.volunteer_fit, completion: row.completion, fulfilledAt: row.fulfilled_at,
      serviceMode: row.service_mode, effortMinutes: row.effort_minutes, acceptsOffers: Boolean(row.accepts_offers) && !row.demo,
      socialEnergy: row.social_energy,
      schedule: link.schedule,
      ...(shift && { shift, nextCrewShift: shift.endsAt <= stamp ? shifts.nextCrewShift(row.id, stamp) : null }),
      ...(venue && { venue }),
      mapLocation: findPlace(link.place_id),
      image: image ? { alt: image.alt, url: internal
        ? `/api/project-images/${encodeURIComponent(row.id)}/preview`
        : `/api/projects/${encodeURIComponent(row.slug)}/image` } : null,
      needs: needs.map(({ type, detail, url }) => ({ type, detail, url: open || internal ? url : null })),
      open, art: row.art, demo: Boolean(row.demo),
    };
    if (!internal) return view;
    const review = get('SELECT note FROM reviews WHERE project_id = ? ORDER BY version DESC LIMIT 1', row.id);
    return {
      ...view, status: row.status, version: row.version, proofUrl: row.proof_url, reviewNote: review?.note ?? '',
      createdAt: row.created_at,
      closedAt: row.status === 'closed' ? row.updated_at : null,
      offerCount: row.accepts_offers ? get('SELECT COUNT(*) AS count FROM volunteer_offers WHERE project_id = ?', row.id).count : 0,
    };
  }

  function ownedProject(id, owner) {
    const row = get('SELECT * FROM projects WHERE id = ? AND owner_id = ?', id, owner);
    requireThat(row, 404, 'Project not found.');
    return row;
  }

  function requireShiftWelcome(row, shift) {
    if (!shift) return;
    requireThat(shift.welcome && row.social_energy, 409, 'Add arrival details and a social setting before publishing.');
    requireThat(get('SELECT 1 FROM project_images WHERE project_id = ?', row.id),
      409, 'Add a photo of the greeter before publishing.');
  }

  function publicProject(slug, includeDemo) {
    const row = get('SELECT * FROM projects WHERE slug = ?', slug);
    requireThat(isPublic(row, includeDemo), 404, 'Project not found.');
    return row;
  }

  const serviceFeedback = createServiceFeedback({ get, all, run, now, transaction, publicProject });
  const gardenPhotos = createGardenPhotos({ get, all, run, now, transaction });
  const organizationGarden = createOrganizationGarden({ get, all, run, transaction, today });
  const venues = createVenues({ get, all, run, now, transaction, ownedProfile, publicProject, insertProject, projectView, byId });
  const shifts = createShifts({ get, all, run, now, transaction, ownedProject, publicProject, venueFor: venues.forProject });
  const practiceCommunity = createPracticeCommunity({ get, all, run, now, transaction, ownedProfile, organizationGarden, shifts });

  function updateReviewerAccess(member, steward, enabled) {
    const column = steward ? 'concern_steward' : 'reviewer';
    run(`UPDATE members SET ${column} = ? WHERE id = ?`, enabled ? 1 : 0, member);
    return userView(get('SELECT * FROM members WHERE id = ?', member));
  }

  function setProjectImage(id, image) {
    if (image === undefined) return;
    if (image === null) {
      run('DELETE FROM project_images WHERE project_id = ?', id);
      return;
    }
    if (image.bytes === undefined) {
      const result = run('UPDATE project_images SET alt = ? WHERE project_id = ?', image.alt, id);
      requireThat(result.changes === 1, 400, 'Choose an image file before adding a description.');
      return;
    }
    run(`INSERT INTO project_images(project_id, alt, bytes) VALUES(?, ?, ?)
      ON CONFLICT(project_id) DO UPDATE SET alt = excluded.alt, bytes = excluded.bytes`,
    id, image.alt, image.bytes);
  }

  function setProjectPlace(id, placeId) {
    if (placeId === undefined) return;
    if (placeId === null) {
      run('DELETE FROM project_places WHERE project_id = ?', id);
      return;
    }
    run(`INSERT INTO project_places(project_id, place_id) VALUES(?, ?)
      ON CONFLICT(project_id) DO UPDATE SET place_id = excluded.place_id`, id, placeId);
  }

  function replaceNeeds(id, needs) {
    run('DELETE FROM needs WHERE project_id = ?', id);
    for (const { type, detail, url } of needs) {
      run('INSERT INTO needs(project_id, type, detail, url) VALUES(?, ?, ?, ?)', id, type, detail, url);
    }
  }

  function insertProject(data, owner, profile, { id = randomUUID(), slug = resourceSlug(data.title, id, 'project'),
    status = 'draft', version = 1, art = fieldArt[data.field] ?? '', demo = 0, image } = {}) {
    const stamp = now();
    run(`INSERT INTO projects(id, slug, owner_id, title, organization, location, summary, story, volunteer_fit,
          completion, field, ends_at, proof_url, status, version, art, demo, created_at, updated_at,
          service_mode, effort_minutes, accepts_offers, social_energy)
        VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, slug, owner, data.title,
    profile.name, data.location, data.summary, data.story, data.volunteerFit ?? '', data.completion ?? '',
    data.field, data.endsAt, data.proofUrl, status, version, art, demo, stamp, stamp,
    data.serviceMode, data.effortMinutes, Number(data.acceptsOffers), data.socialEnergy);
    setProjectProfile(id, owner, profile, data.listingType, data.schedule);
    setProjectPlace(id, data.placeId);
    shifts.setSchedule(id, data.shift);
    replaceNeeds(id, data.needs);
    setProjectImage(id, image);
    return projectView(byId(id), stamp, true);
  }

  function ownedSeed(id, member) {
    const seed = get(`${seedDetails} WHERE s.id = ? AND s.member_id = ?`, id, member);
    requireThat(seed, 404, 'Seed not found.');
    return seed;
  }

  function changeSeed(member, id, change) {
    return transaction(() => {
      const seed = ownedSeed(id, member);
      change(seed);
      return seedView(seedById(id), now());
    });
  }

  try {
    transaction(() => {
      const hadFeedback = get("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'service_feedback'");
      db.exec(schema);
      if (!all('PRAGMA table_info(members)').some(({ name }) => name === 'concern_steward')) {
        db.exec('ALTER TABLE members ADD COLUMN concern_steward INTEGER NOT NULL DEFAULT 0 CHECK (concern_steward IN (0, 1))');
      }
      if (!hadFeedback) serviceFeedback.importConfirmationParticipants();
      const projectColumns = all('PRAGMA table_info(projects)').map(({ name }) => name);
      if (!projectColumns.includes('volunteer_fit')) db.exec("ALTER TABLE projects ADD COLUMN volunteer_fit TEXT NOT NULL DEFAULT ''");
      if (!projectColumns.includes('completion')) db.exec("ALTER TABLE projects ADD COLUMN completion TEXT NOT NULL DEFAULT ''");
      if (!projectColumns.includes('fulfilled_at')) db.exec('ALTER TABLE projects ADD COLUMN fulfilled_at TEXT');
      if (!projectColumns.includes('service_mode')) {
        db.exec("ALTER TABLE projects ADD COLUMN service_mode TEXT NOT NULL DEFAULT '' CHECK (service_mode IN ('', 'local', 'online'))");
      }
      if (!projectColumns.includes('social_energy')) {
        db.exec("ALTER TABLE projects ADD COLUMN social_energy TEXT NOT NULL DEFAULT '' CHECK (social_energy IN ('', 'quiet', 'parallel', 'group'))");
      }
      if (!projectColumns.includes('effort_minutes')) {
        db.exec('ALTER TABLE projects ADD COLUMN effort_minutes INTEGER CHECK (effort_minutes > 0)');
      }
      if (!projectColumns.includes('accepts_offers')) {
        db.exec('ALTER TABLE projects ADD COLUMN accepts_offers INTEGER NOT NULL DEFAULT 0 CHECK (accepts_offers IN (0, 1))');
      }
      const offerColumns = all('PRAGMA table_info(volunteer_offers)').map(({ name }) => name);
      if (!offerColumns.includes('confirmed_at')) db.exec('ALTER TABLE volunteer_offers ADD COLUMN confirmed_at TEXT');
      if (!offerColumns.includes('served_minutes')) {
        db.exec(`ALTER TABLE volunteer_offers ADD COLUMN served_minutes INTEGER
          CHECK (served_minutes IS NULL OR (served_minutes BETWEEN 0 AND 1440 AND confirmed_at IS NOT NULL))`);
      }
      const seedColumns = all('PRAGMA table_info(seeds)').map(({ name }) => name);
      if (!seedColumns.includes('reflection')) {
        db.exec("ALTER TABLE seeds ADD COLUMN reflection TEXT NOT NULL DEFAULT ''");
      }
      if (!seedColumns.includes('quality')) {
        db.exec("ALTER TABLE seeds ADD COLUMN quality TEXT NOT NULL DEFAULT '' CHECK (quality IN ('', 'generosity', 'patience', 'steadiness', 'non-harm'))");
      }
      const legacy = all(`SELECT p.id, p.owner_id, p.organization, p.demo FROM projects p
        LEFT JOIN project_profiles l ON l.project_id = p.id WHERE l.project_id IS NULL
        ORDER BY p.created_at, p.id`);
      for (const project of legacy) {
        const profile = legacyProfile(project.owner_id, project.organization, project.demo);
        setProjectProfile(project.id, project.owner_id, profile);
      }
    });
  } catch (error) {
    db.close();
    throw error;
  }

  return {
    close() { db.close(); },
    serviceFeedback,
    organizationGarden,
    shifts,
    venues,
    practiceCommunity,
    gardenPhotos,
    accountCredentials(email) {
      return get('SELECT * FROM members WHERE email = ?', email);
    },
    createAccount(name, email, passwordHash) {
      return transaction(() => {
        requireThat(!get('SELECT 1 FROM members WHERE email = ?', email), 409,
          'An account already uses this email address.');
        const id = randomUUID();
        run('INSERT INTO members(id, name, email, password_hash) VALUES(?, ?, ?, ?)', id, name, email, passwordHash);
        return userView(get('SELECT * FROM members WHERE id = ?', id));
      });
    },
    clerkMember(issuer, subject) {
      checkClerkIdentity(issuer, subject);
      return userView(clerkMemberRow(issuer, subject));
    },
    provisionClerkMember({ issuer, subject, name, email }) {
      checkClerkIdentity(issuer, subject);
      return transaction(() => {
        const existing = clerkMemberRow(issuer, subject);
        if (existing) return userView(existing);
        const cleanName = text(name, 'Your name', 80);
        const cleanEmail = emailAddress(email);
        requireThat(!get('SELECT 1 FROM members WHERE email = ?', cleanEmail), 409,
          'This email already belongs to another Public Horses account.');
        const id = randomUUID();
        run('INSERT INTO members(id, name, email, password_hash) VALUES(?, ?, ?, ?)', id, cleanName, cleanEmail, 'disabled');
        run('INSERT INTO member_identities(issuer, subject, member_id) VALUES(?, ?, ?)', issuer, subject, id);
        return userView(get('SELECT * FROM members WHERE id = ?', id));
      });
    },
    setReviewer(address, { steward = false, enabled = true } = {}) {
      const email = emailAddress(address);
      const member = get('SELECT id FROM members WHERE email = ?', email);
      requireThat(member, 404, 'Create the account before assigning review access.');
      requireThat(!get('SELECT 1 FROM member_identities WHERE member_id = ?', member.id), 409,
        'Assign Clerk review access using the Clerk user ID.');
      return updateReviewerAccess(member.id, steward, enabled);
    },
    setClerkReviewer(issuer, subject, { steward = false, enabled = true } = {}) {
      checkClerkIdentity(issuer, subject);
      const member = clerkMemberRow(issuer, subject);
      requireThat(member, 404, 'Sign in with Clerk before assigning review access.');
      return updateReviewerAccess(member.id, steward, enabled);
    },
    startSession(member, tokenHash, lifetime) {
      const stamp = new Date(clock()).valueOf();
      transaction(() => {
        run('DELETE FROM sessions WHERE expires_at <= ?', stamp);
        run('INSERT INTO sessions(token_hash, member_id, expires_at) VALUES(?, ?, ?)',
          tokenHash, member, stamp + lifetime);
      });
    },
    sessionUser(tokenHash) {
      return userView(get(`SELECT m.* FROM members m JOIN sessions s ON s.member_id = m.id
        WHERE s.token_hash = ? AND s.expires_at > ?`, tokenHash, new Date(clock()).valueOf()));
    },
    endSession(tokenHash) {
      run('DELETE FROM sessions WHERE token_hash = ?', tokenHash);
    },
    listOwnedProfiles(owner) {
      return all(`${profileDetails} WHERE p.owner_id = ? AND p.demo = 0
        AND v.version = (SELECT MAX(latest.version) FROM profile_revisions latest WHERE latest.profile_id = p.id)
        ORDER BY p.kind DESC, v.name, p.id`, owner).map(profileView);
    },
    createProfile(owner, input) {
      const data = profileInput(input);
      const { requestId } = input;
      requireThat(requestId === undefined || typeof requestId === 'string' && /^[a-z\d_-]{8,128}$/iu.test(requestId),
        400, 'Refresh the page and try saving your profile again.');
      return transaction(() => {
        if (requestId) {
          const prior = get('SELECT profile_id FROM profile_creation_requests WHERE owner_id = ? AND request_id = ?', owner, requestId);
          if (prior) {
            const original = profileView(get(`${profileDetails} WHERE p.id = ? AND v.version = 1`, prior.profile_id));
            requireThat(Object.keys(data).every((key) => data[key] === original[key]), 409,
              'A profile was already saved. Return to your profiles to review it.');
            return profileView(ownedProfile(prior.profile_id, owner));
          }
        }
        const saved = insertProfile(owner, data);
        if (requestId) run('INSERT INTO profile_creation_requests(owner_id, request_id, profile_id) VALUES(?, ?, ?)',
          owner, requestId, saved.id);
        return profileView(saved);
      });
    },
    volunteerProfile(member) {
      const preferences = volunteerPreferences(member);
      return preferences ? volunteerProfileView(preferences) : null;
    },
    saveVolunteerProfile(member, input) {
      return transaction(() => {
        const current = volunteerPreferences(member);
        const preferences = volunteerProfileInput({
          maxMinutes: current?.maxMinutes, availability: current?.availability, skills: current?.skills, ...input,
        });
        run(`INSERT INTO volunteer_profiles(member_id, preferences) VALUES(?, ?)
          ON CONFLICT(member_id) DO UPDATE SET preferences = excluded.preferences`, member, JSON.stringify(preferences));
        return volunteerProfileView(preferences);
      });
    },
    updateProfile(owner, id, input) {
      return transaction(() => {
        const current = ownedProfile(id, owner);
        expectVersion(input.version, current, 'profile');
        const data = profileInput({ ...profileView(current), ...input }, current.kind);
        return profileView(insertProfileRevision(id, current.version + 1, data));
      });
    },
    getPublicProfile(slug, includeDemo = false) {
      const demo = Number(includeDemo);
      const row = get(`${profileDetails} WHERE p.slug = ? AND (p.demo = 0 OR ? = 1)
        AND EXISTS (
          SELECT 1 FROM project_profiles l JOIN projects j ON l.project_id = j.id
          WHERE l.profile_id = p.id AND l.profile_version = v.version
            AND j.status IN ('published', 'closed') AND (j.demo = 0 OR ? = 1)
        ) ORDER BY v.version DESC LIMIT 1`, slug, demo, demo);
      requireThat(row, 404, 'Profile not found.');
      const stamp = now();
      const projects = all(`SELECT j.* FROM projects j JOIN project_profiles l ON l.project_id = j.id
        LEFT JOIN project_shifts s ON s.project_id = j.id
        WHERE l.profile_id = ? AND j.status = 'published' AND COALESCE(s.starts_at > ?, j.ends_at >= ?)
          AND (j.demo = 0 OR ? = 1) ORDER BY j.demo, j.updated_at DESC, j.title, j.id`, row.id, stamp, stamp.slice(0, 10), demo);
      return {
        profile: profileView(row),
        projects: projects.map((project) => projectView(project, stamp)),
        ...(row.kind === 'organization' && { garden: [
          ...organizationGarden.forOrganization(row.id, projects), ...shifts.forOrganization(row.id, stamp),
        ].sort((a, b) => (b.eventDate + b.startTime).localeCompare(a.eventDate + a.startTime) || a.id.localeCompare(b.id)) }),
      };
    },
    listPublic(includeDemo = false) {
      const stamp = now();
      const rows = all(`SELECT p.* FROM projects p LEFT JOIN project_shifts s ON s.project_id = p.id
        WHERE p.status = 'published' AND COALESCE(s.starts_at > ?, p.ends_at >= ?)
        AND (p.demo = 0 OR ? = 1) ORDER BY p.demo, p.updated_at DESC, p.title, p.id`, stamp, stamp.slice(0, 10), Number(includeDemo));
      return rows.map((row) => projectView(row, stamp));
    },
    getPublic(slug, includeDemo = false) {
      return projectView(publicProject(slug, includeDemo), now());
    },
    getPublicProjectImage(slug, includeDemo = false) {
      const project = publicProject(slug, includeDemo);
      const image = get('SELECT bytes FROM project_images WHERE project_id = ?', project.id);
      requireThat(image, 404, 'Project image not found.');
      return Buffer.from(image.bytes);
    },
    getProjectImagePreview(id, member) {
      const image = get(`SELECT i.bytes FROM project_images i JOIN projects p ON p.id = i.project_id
        WHERE p.id = ? AND p.demo = 0 AND (p.owner_id = ? OR (p.status = 'submitted' AND ? = 1))`,
      id, member.id, Number(member.reviewer));
      requireThat(image, 404, 'Project image not found.');
      return Buffer.from(image.bytes);
    },
    listOwned(owner) {
      const stamp = now();
      return all('SELECT * FROM projects WHERE owner_id = ? ORDER BY updated_at DESC, id', owner)
        .map((row) => projectView(row, stamp, true));
    },
    createProject(owner, input, image) {
      const data = projectInput(input, today());
      return transaction(() => insertProject(data, owner, selectProjectProfile(owner, data), { image }));
    },
    updateProject(owner, id, input, image) {
      return transaction(() => {
        const row = ownedProject(id, owner);
        expectVersion(input.version, row);
        requireThat(row.status === 'draft' || row.status === 'changes_requested', 409,
          'Only a draft or a returned project can be edited.');
        const stamp = now();
        const on = stamp.slice(0, 10);
        const link = projectLink(id);
        const data = projectInput({ listingType: link.listing_type, schedule: link.schedule, shift: shifts.forProject(id),
          socialEnergy: row.social_energy,
          serviceMode: row.service_mode, effortMinutes: row.effort_minutes, acceptsOffers: Boolean(row.accepts_offers), ...input }, on);
        const profile = selectProjectProfile(owner, data, row);
        run(`UPDATE projects SET title = ?, organization = ?, location = ?, summary = ?, story = ?,
              volunteer_fit = ?, completion = ?, field = ?, ends_at = ?, proof_url = ?, art = ?, updated_at = ?,
              service_mode = ?, effort_minutes = ?, accepts_offers = ?, social_energy = ?, version = version + 1 WHERE id = ?`,
        data.title, profile.name, data.location, data.summary, data.story, data.volunteerFit ?? row.volunteer_fit,
        data.completion ?? row.completion, data.field, data.endsAt,
        data.proofUrl, fieldArt[data.field] ?? '', stamp, data.serviceMode, data.effortMinutes,
        Number(data.acceptsOffers), data.socialEnergy, id);
        setProjectProfile(id, owner, profile, data.listingType, data.schedule);
        setProjectPlace(id, data.placeId === undefined && data.location !== row.location ? null : data.placeId);
        shifts.setSchedule(id, data.shift);
        replaceNeeds(id, data.needs);
        setProjectImage(id, image);
        return projectView(byId(id), stamp, true);
      });
    },
    submitProject(owner, id, version) {
      return transaction(() => {
        const row = ownedProject(id, owner);
        expectVersion(version, row);
        requireThat(row.status === 'draft' || row.status === 'changes_requested', 409,
          'Only a draft or a returned project can be submitted.');
        const stamp = now();
        const on = stamp.slice(0, 10);
        const shift = shifts.forProject(id);
        requireThat(shift ? shift.startsAt > stamp : row.ends_at >= on, 409, 'Update the listing dates before submitting.');
        requireShiftWelcome(row, shift);
        const link = projectLink(id);
        const profile = ownedProfile(link.profile_id, owner);
        setProjectProfile(id, owner, profile, link.listing_type, link.schedule);
        run(`UPDATE projects SET organization = ?, status = 'submitted', version = version + 1,
          updated_at = ? WHERE id = ?`, profile.name, stamp, id);
        return projectView(byId(id), stamp, true);
      });
    },
    closeProject(owner, id, version, fulfilled = false) {
      return transaction(() => {
        const row = ownedProject(id, owner);
        expectVersion(version, row);
        requireThat(typeof fulfilled === 'boolean', 400, 'Use true or false for fulfillment.');
        requireThat(row.status === 'published', 409, 'Only a published project can be closed.');
        const stamp = now();
        run(`UPDATE projects SET status = 'closed', fulfilled_at = ?, version = version + 1, updated_at = ? WHERE id = ?`,
          fulfilled ? stamp : null, stamp, id);
        return projectView(byId(id), stamp, true);
      });
    },
    listVolunteerOffers(member) {
      const stamp = now();
      return all(`${volunteerOfferDetails} WHERE o.member_id = ? ORDER BY o.created_at DESC, o.id`, member)
        .map((row) => volunteerOfferView(row, stamp));
    },
    listProjectOffers(owner, id) {
      ownedProject(id, owner);
      const stamp = now();
      return all(`${volunteerOfferDetails} WHERE o.project_id = ? ORDER BY o.created_at DESC, o.id`, id)
        .map((row) => volunteerOfferView(row, stamp));
    },
    sendVolunteerOffer(member, slug, type, input) {
      return transaction(() => {
        const row = publicProject(slug, false);
        const shift = shifts.forProject(row.id);
        requireThat(!shift?.welcome, 409, 'Open the shift and choose I’ll help to request a place.');
        const data = volunteerOfferInput(type, input, { scheduled: Boolean(shift) });
        requireThat(row.owner_id !== member, 409, 'Open your organizer workspace to manage this request.');
        const stamp = now();
        const existing = get(`${volunteerOfferDetails} WHERE o.member_id = ? AND o.project_id = ?
          AND (o.type = ? OR ? = 1)`, member, row.id, type, Number(Boolean(shift)));
        if (existing) return volunteerOfferView(existing, stamp);
        requireThat(row.accepts_offers && isOpen(row, stamp, shift)
          && get('SELECT 1 FROM needs WHERE project_id = ? AND type = ?', row.id, type),
        409, 'This request is no longer accepting this type of offer here.');
        const id = randomUUID();
        run(`INSERT INTO volunteer_offers(id, member_id, project_id, type, name, email, availability, note, created_at)
          VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, member, row.id, type, data.name, data.email, data.availability, data.note, stamp);
        return volunteerOfferView(get(`${volunteerOfferDetails} WHERE o.id = ?`, id), stamp);
      });
    },
    withdrawVolunteerOffer(member, id) {
      transaction(() => {
        const offer = get(`${volunteerOfferDetails} WHERE o.id = ? AND o.member_id = ?`, id, member);
        requireThat(offer, 404, 'Offer not found.');
        requireThat(!offer.shift_starts_at || now() < offer.shift_starts_at, 409, 'The shift has already started.');
        run('DELETE FROM volunteer_offers WHERE id = ?', id);
        if (offer.shift_starts_at) shifts.passes.matchBuddies(offer.project_id);
      });
    },
    reviewQueue(reviewer) {
      const stamp = now();
      return all(`SELECT * FROM projects WHERE status = 'submitted' AND owner_id <> ?
        ORDER BY updated_at, id`, reviewer).map((row) => projectView(row, stamp, true));
    },
    reviewProject(reviewer, id, input) {
      const { version, decision } = input;
      requireThat(decision === 'publish' || decision === 'changes_requested', 400, 'Choose a review decision.');
      const note = text(input.note, 'Review note', 500, { optional: decision === 'publish' });
      return transaction(() => {
        const row = byId(id);
        requireThat(row && row.status === 'submitted', 404, 'Submitted project not found.');
        requireThat(row.owner_id !== reviewer, 403, 'Ask another reviewer to review your project.');
        expectVersion(version, row);
        const stamp = now();
        const on = stamp.slice(0, 10);
        const shift = shifts.forProject(id);
        requireThat(decision !== 'publish' || (shift ? shift.startsAt > stamp : row.ends_at >= on), 409,
          'Ask the organizer to update the listing dates before publication.');
        if (decision === 'publish') requireShiftWelcome(row, shift);
        run('INSERT INTO reviews(project_id, version, reviewer_id, decision, note, created_at) VALUES(?, ?, ?, ?, ?, ?)',
          id, version, reviewer, decision, note, stamp);
        run('UPDATE projects SET status = ?, version = version + 1, updated_at = ? WHERE id = ?',
          decision === 'publish' ? 'published' : 'changes_requested', stamp, id);
        return projectView(byId(id), stamp, true);
      });
    },
    recordSupport(member, input, includeDemo = false) {
      const data = supportInput(input);
      return transaction(() => {
        const prior = get(`${seedDetails} WHERE s.member_id = ? AND s.request_id = ?`, member, data.requestId);
        if (prior) {
          requireThat(prior.project_id === data.projectId && prior.type === data.type
            && prior.intention === data.intention && prior.note === data.note, 409,
          'This record already contains different details.');
          return seedView(prior);
        }
        const row = byId(data.projectId);
        requireThat(isPublic(row, includeDemo), 404, 'This project is unavailable.');
        requireThat(get('SELECT 1 FROM needs WHERE project_id = ? AND type = ?', data.projectId, data.type),
          400, 'Choose a support type listed for this project.');
        const id = randomUUID();
        run(`INSERT INTO seeds(id, member_id, request_id, project_id, project_title, type, intention, note, created_at)
          VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, member, data.requestId, data.projectId, row.title,
        data.type, data.intention, data.note, now());
        return seedView(seedById(id));
      });
    },
    listSeeds(member) {
      const stamp = now();
      return all(`${seedDetails} WHERE s.member_id = ? ORDER BY s.created_at DESC, s.id`, member)
        .map((row) => seedView(row, stamp));
    },
    requestServiceConfirmation(member, id, value) {
      const note = text(value, 'a note for the organizer', 300);
      return changeSeed(member, id, (seed) => {
        requireThat(seed.confirmation_eligible, 403, 'Ask for confirmation on another member’s opportunity.');
        requireThat(!seed.shift_verified_at, 409, 'The organizer manages this seed through the shift roster.');
        if (seed.confirmation_status) {
          requireThat(seed.request_note === note, 409, 'You already asked the organizer to confirm this service.');
          return;
        }
        run('INSERT INTO service_confirmations(seed_id, request_note, requested_at) VALUES(?, ?, ?)', id, note, now());
        serviceFeedback.recordParticipant(seed.project_id, member);
      });
    },
    listServiceConfirmations(owner) {
      return all(`SELECT c.seed_id AS id, c.request_note AS note, c.requested_at AS requestedAt,
        s.project_title AS projectTitle, s.type, m.name AS volunteerName
        FROM projects p JOIN seeds s ON s.project_id = p.id JOIN service_confirmations c ON c.seed_id = s.id
        JOIN members m ON m.id = s.member_id
        WHERE p.owner_id = ? AND p.demo = 0 AND s.member_id <> p.owner_id AND c.status = 'pending'
        ORDER BY c.requested_at, c.seed_id`, owner).map((row) => ({ ...row }));
    },
    listConfirmedService(owner) {
      return all(`SELECT c.seed_id AS id, c.request_note AS note, c.requested_at AS requestedAt,
        s.project_title AS projectTitle, s.type, m.name AS volunteerName
        FROM projects p JOIN seeds s ON s.project_id = p.id JOIN service_confirmations c ON c.seed_id = s.id
        JOIN members m ON m.id = s.member_id
        WHERE p.owner_id = ? AND p.demo = 0 AND s.member_id <> p.owner_id
          AND c.status = 'confirmed' AND c.decided_by = p.owner_id
        ORDER BY c.decided_at DESC, c.seed_id`, owner).map((row) => ({ ...row }));
    },
    decideServiceConfirmation(owner, id, status, value) {
      requireThat(status === 'confirmed' || status === 'unable', 400, 'Choose a confirmation decision.');
      const note = text(value, 'the note for the volunteer', 300, { optional: true });
      return transaction(() => {
        const current = get(`SELECT c.status, c.organizer_note FROM service_confirmations c
          JOIN seeds s ON s.id = c.seed_id JOIN projects p ON p.id = s.project_id
          WHERE c.seed_id = ? AND p.owner_id = ? AND p.demo = 0 AND s.member_id <> p.owner_id`, id, owner);
        requireThat(current, 404, 'Service confirmation request not found.');
        if (current.status === 'pending') {
          run(`UPDATE service_confirmations SET status = ?, organizer_note = ?, decided_by = ?, decided_at = ?
            WHERE seed_id = ?`, status, note, owner, now(), id);
        } else {
          requireThat(current.status === status && current.organizer_note === note, 409, 'You already answered this request.');
        }
        return { id, status };
      });
    },
    updateSeedReflection(member, id, value) {
      requireThat(value !== undefined, 400, 'Enter a later reflection or use empty text to clear it.');
      const reflection = text(value, 'Later reflection', 500, { optional: true });
      return changeSeed(member, id, () => {
        run('UPDATE seeds SET reflection = ? WHERE id = ?', reflection, id);
      });
    },
    plantSeed(member, id, plot, selection) {
      requireThat(Number.isInteger(plot) && plot >= 1 && plot <= 12, 400, 'Choose a garden plot.');
      const quality = seedQuality(selection);
      return changeSeed(member, id, (seed) => {
        if (seed.plot === plot) return;
        requireThat(!seed.planted_at, 409, 'This seed is already planted or harvested.');
        requireThat(!get('SELECT 1 FROM seeds WHERE member_id = ? AND plot = ?', member, plot), 409,
          'This plot already has a plant.');
        run('UPDATE seeds SET plot = ?, planted_at = ?, quality = COALESCE(?, quality) WHERE id = ?', plot, now(), quality, id);
      });
    },
    waterSeed(member, id, selection) {
      const quality = seedQuality(selection);
      return changeSeed(member, id, (seed) => {
        requireThat(seed.plot !== null, 409, 'Only a planted seed needs water.');
        const stamp = now();
        if (seed.watered_at?.slice(0, 10) === stamp.slice(0, 10)) return;
        requireThat(seed.waters < 3, 409, 'This plant is ready to harvest.');
        run('UPDATE seeds SET waters = waters + 1, watered_at = ?, quality = COALESCE(?, quality) WHERE id = ?', stamp, quality, id);
      });
    },
    harvestSeed(member, id) {
      return changeSeed(member, id, (seed) => {
        if (seed.harvested_at) return;
        requireThat(seed.plot !== null && seed.waters === 3, 409, 'The plant needs three days of care before harvest.');
        run('UPDATE seeds SET plot = NULL, harvested_at = ? WHERE id = ?', now(), id);
      });
    },
    addDemoProjects(projects) {
      transaction(() => {
        if (!get('SELECT 1 FROM members WHERE id = ?', demoOrganizer)) {
          run('INSERT INTO members(id, name, email, password_hash) VALUES(?, ?, ?, ?)', demoOrganizer,
            'Sample organizers', 'organizer@demo.invalid', 'disabled');
          run('INSERT INTO members(id, name, email, password_hash) VALUES(?, ?, ?, ?)', demoReviewer,
            'Sample review team', 'reviewer@demo.invalid', 'disabled');
        }
        for (const { id, slug, art, demoImage, gardenPlots, profile: inputProfile, ...input } of projects) {
          const existing = byId(id);
          if (existing && (existing.owner_id !== demoOrganizer || !existing.demo)) continue;
          const data = projectInput(input, today(), { demo: true });
          const profile = demoProfile(inputProfile, data.organization);
          if (existing) {
            if (data.volunteerFit !== undefined && data.volunteerFit !== existing.volunteer_fit) {
              run('UPDATE projects SET volunteer_fit = ? WHERE id = ?', data.volunteerFit, id);
            }
            setProjectProfile(id, demoOrganizer, profile, data.listingType, data.schedule);
            setProjectPlace(id, data.placeId ?? null);
            if (data.shift) {
              shifts.setSchedule(id, data.shift);
              run(`UPDATE projects SET ends_at = ?, service_mode = ?, effort_minutes = ?, accepts_offers = ? WHERE id = ?`,
                data.endsAt, data.serviceMode, data.effortMinutes, Number(data.acceptsOffers), id);
            }
            setProjectImage(id, demoImage);
          } else {
            insertProject(data, demoOrganizer, profile, {
              id, slug, art, demo: 1, version: 3, status: 'published', image: demoImage,
            });
            run('INSERT INTO reviews(project_id, version, reviewer_id, decision, note, created_at) VALUES(?, ?, ?, ?, ?, ?)',
              id, 2, demoReviewer, 'publish', 'Fictional request for the demo.', now());
          }
          if (gardenPlots) organizationGarden.seedDemoPlots(id, gardenPlots);
        }
      });
    },
    demoEndDate(days = 60) {
      const date = new Date(clock());
      date.setUTCDate(date.getUTCDate() + days);
      return date.toISOString().slice(0, 10);
    },
  };
}
