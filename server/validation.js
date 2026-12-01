import { fields as fieldCatalog, listingTypes as listingCatalog, profileKinds as profileCatalog, supportKinds } from '../shared/catalog.js';
import { serviceModes, volunteerKinds } from '../shared/volunteering.js';
import { findPlace } from './places.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireThat(condition, status, message) {
  if (!condition) throw new HttpError(status, message);
}

export function text(value, label, limit, { optional = false } = {}) {
  if (optional && value === undefined) return '';
  requireThat(typeof value === 'string', 400, 'Enter ' + label + '.');
  const clean = value.trim();
  requireThat((optional || clean.length > 0) && clean.length <= limit, 400,
    label + ' must be ' + (optional ? 'at most ' : 'between 1 and ') + limit + ' characters.');
  requireThat(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(clean), 400,
    label + ' contains an unsupported character.');
  return clean;
}

export function emailAddress(value) {
  const email = text(value, 'an email address', 254).toLowerCase();
  requireThat(/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/u.test(email), 400, 'Enter a valid email address.');
  return email;
}

function httpsUrl(value, label, demo) {
  const raw = text(value, label, 1000);
  const url = URL.parse(raw);
  const hostname = url?.hostname.replace(/\.$/u, '') ?? '';
  requireThat(url?.protocol === 'https:' && !url.username && !url.password
    && /^https:\/\//iu.test(raw) && !/\s|\\/u.test(raw) && hostname.includes('.')
    && (demo || !/\.(?:invalid|localhost|local)$/iu.test(hostname)),
    400, 'Use a public HTTPS address for ' + label + '.');
  return url.href;
}

const fields = new Set(fieldCatalog.map(({ id }) => id));
const needTypes = new Set(supportKinds.map(({ id }) => id));
const listingTypes = new Set(listingCatalog.map(({ id }) => id));
const profileKinds = new Set(profileCatalog.map(({ id }) => id));
const modes = new Set(['', ...serviceModes.map(({ id }) => id)]);
const volunteerTypes = new Set(volunteerKinds.map(({ id }) => id));

function projectPlaceId(value) {
  if (value == null) return value;
  const id = text(value, 'Map city', 128, { optional: true });
  requireThat(!id || findPlace(id), 400, 'Choose a city from the list.');
  return id || null;
}

function optionalMinutes(value) {
  if (value == null || value === '') return null;
  const minutes = typeof value === 'string' && /^\d+$/u.test(value) ? Number(value) : value;
  requireThat(Number.isSafeInteger(minutes) && minutes >= 1, 400, 'Enter a positive whole number of minutes.');
  return minutes;
}

function selectedOptions(values, choices, label) {
  requireThat(Array.isArray(values) && values.length <= choices.size
    && values.every((value) => choices.has(value)), 400, label);
  return Array.from(new Set(values));
}

export function volunteerProfileInput(input) {
  const mode = input.mode ?? '';
  requireThat(modes.has(mode), 400, 'Choose where you can help.');
  const placeId = mode === 'local' ? projectPlaceId(input.placeId) : null;
  requireThat(mode !== 'local' || placeId, 400, 'Choose a city for in-person matches.');
  return {
    mode, placeId,
    types: selectedOptions(input.types ?? [], needTypes, 'Choose ways to help from the list.'),
    fields: selectedOptions(input.fields ?? [], fields, 'Choose interests from the list.'),
    maxMinutes: optionalMinutes(input.maxMinutes),
    availability: text(input.availability, 'Availability', 200, { optional: true }),
    skills: text(input.skills, 'Skills', 280, { optional: true }),
  };
}

export function volunteerOfferInput(type, input) {
  requireThat(volunteerTypes.has(type), 400, 'Choose a Time or Skills request.');
  return {
    name: text(input.name, 'Name for the organizer', 80),
    email: emailAddress(input.email),
    availability: text(input.availability, 'when you can help', 200),
    note: text(input.note, 'Message for the organizer', 500, { optional: true }),
  };
}

export function profileInput(input, kind = input.kind) {
  requireThat(profileKinds.has(kind), 400, 'Choose a person or organization profile.');
  requireThat(input.kind === undefined || input.kind === kind, 400, 'A profile type cannot change.');
  const website = text(input.websiteUrl, 'Website', 1000, { optional: true });
  return {
    kind,
    name: text(input.name, 'Profile name', 96),
    bio: text(input.bio, 'About', 2000, { optional: true }),
    location: text(input.location, 'Location', 96, { optional: true }),
    websiteUrl: website ? httpsUrl(website, 'the profile website', false) : '',
  };
}

export function projectInput(input, today, { demo = false } = {}) {
  const { field, endsAt, needs, listingType = 'project' } = input;
  const serviceMode = input.serviceMode ?? '';
  const acceptsOffers = input.acceptsOffers ?? false;
  requireThat(fields.has(field), 400, 'Choose a field.');
  requireThat(listingTypes.has(listingType), 400, 'Choose a listing type.');
  requireThat(typeof endsAt === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(endsAt), 400,
    'Choose a valid end date.');
  const date = new Date(endsAt + 'T00:00:00.000Z');
  requireThat(Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === endsAt
    && endsAt >= today, 400, 'Choose an end date of today or later.');
  requireThat(Array.isArray(needs) && needs.length >= 1 && needs.length <= needTypes.size, 400,
    'Add at least one way to help.');
  requireThat(modes.has(serviceMode), 400, 'Choose where people can help.');
  requireThat(typeof acceptsOffers === 'boolean' && (!acceptsOffers || needs.some((need) => volunteerTypes.has(need?.type))),
    400, 'Add a Time or Skills request to receive volunteer offers.');
  const seen = new Set();
  return {
    title: text(input.title, 'Project title', 96),
    profileId: input.profileId === undefined ? undefined : text(input.profileId, 'a profile', 128),
    organization: text(input.organization, 'Organization', 96, { optional: true }),
    location: text(input.location, 'Location', 96),
    placeId: serviceMode === 'online' ? null : projectPlaceId(input.placeId),
    serviceMode,
    effortMinutes: optionalMinutes(input.effortMinutes),
    acceptsOffers,
    summary: text(input.summary, 'Summary', 200),
    story: text(input.story, 'Story', 4000),
    volunteerFit: input.volunteerFit === undefined ? undefined
      : text(input.volunteerFit, 'Fit description', 400, { optional: true }),
    completion: input.completion === undefined ? undefined
      : text(input.completion, 'What counts as complete', 280, { optional: true }),
    field,
    listingType,
    schedule: text(input.schedule, 'Schedule', 200, { optional: true }),
    endsAt,
    proofUrl: httpsUrl(input.proofUrl, 'the source for review', demo),
    needs: needs.map((need) => {
      requireThat(need && needTypes.has(need.type) && !seen.has(need.type), 400,
        'Use each support type once.');
      seen.add(need.type);
      return {
        type: need.type,
        detail: text(need.detail, 'Support details', 360),
        url: httpsUrl(need.url, 'the support link', demo),
      };
    }),
  };
}

export function supportInput(input) {
  const { type, intention, requestId } = input;
  requireThat(needTypes.has(type) && fields.has(intention), 400,
    'Choose a support type and intention.');
  requireThat(typeof requestId === 'string' && /^[a-z\d_-]{8,128}$/iu.test(requestId), 400,
    'Refresh the page and try recording your support again.');
  return { projectId: text(input.projectId, 'the project', 128), type, intention, requestId,
    note: text(input.note, 'Private note', 500, { optional: true }) };
}

export function expectVersion(version, row, subject = 'project') {
  requireThat(Number.isSafeInteger(version) && version > 0, 400, `Refresh to get the current ${subject} version.`);
  requireThat(version === row.version, 409, `This ${subject} changed. Refresh and review the current version.`);
}
