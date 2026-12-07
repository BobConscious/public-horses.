import { fields as fieldCatalog, listingTypes as listingCatalog, profileKinds as profileCatalog, supportKinds } from '../shared/catalog.js';
import { serviceModes, volunteerKinds } from '../shared/volunteering.js';
import { socialEnergyLabels } from '../shared/shifts.js';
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

export function httpsUrl(value, label, demo = false) {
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

export function volunteerOfferInput(type, input, { scheduled = false } = {}) {
  requireThat(volunteerTypes.has(type), 400, 'Choose a Time or Skills request.');
  return {
    name: text(input.name, 'Name for the organizer', 80),
    email: emailAddress(input.email),
    availability: text(input.availability, 'when you can help', 200, { optional: scheduled }),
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

function instantForLocalTime(value, formatter) {
  requireThat(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value),
    400, 'Enter a valid shift date and time.');
  const wallTime = new Date(value + ':00Z');
  requireThat(Number.isFinite(+wallTime) && wallTime.toISOString().slice(0, 16) === value,
    400, 'Enter a valid shift date and time.');
  function localTime(timestamp) {
    const parts = Object.fromEntries(formatter.formatToParts(timestamp).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  }
  // Check offsets on both sides of a possible daylight saving change.
  const offsets = new Set([-86400000, 0, 86400000].map((delta) => {
    const sample = +wallTime + delta;
    return Date.parse(localTime(sample) + ':00Z') - sample;
  }));
  const matches = [...offsets].map((offset) => +wallTime - offset).filter((timestamp) => localTime(timestamp) === value);
  requireThat(matches.length === 1, 400, 'Choose a local time outside the daylight saving change.');
  return new Date(matches[0]);
}

function shiftWelcome(input) {
  if (input == null) return null;
  requireThat(typeof input === 'object' && !Array.isArray(input), 400, 'Send the arrival details as an object.');
  requireThat(['beginner', 'experience'].includes(input.experience), 400, 'Choose whether experience is needed.');
  requireThat(Number.isInteger(input.capacity) && input.capacity >= 1 && input.capacity <= 500, 400,
    'Enter a shift capacity from 1 to 500.');
  return {
    entrance: text(input.entrance, 'the exact meeting point', 240),
    wear: text(input.wear, 'what to wear', 160),
    experience: input.experience,
    hostName: text(input.hostName, 'the greeter’s name', 80),
    hostNote: text(input.hostNote, 'a note from the greeter', 180, { optional: true }),
    capacity: input.capacity,
  };
}

function shiftInput(input) {
  if (input == null) return null;
  requireThat(typeof input === 'object' && !Array.isArray(input), 400, 'Send shift details as an object.');
  const { startLocal, endLocal } = input;
  const timeZone = text(input.timeZone, 'Time zone', 80);
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  requireThat(formatter && /^[a-z]/iu.test(timeZone), 400, 'Choose a named time zone.');
  const start = instantForLocalTime(startLocal, formatter);
  const end = instantForLocalTime(endLocal, formatter);
  const minutes = (end - start) / 60000;
  requireThat(minutes > 0 && minutes <= 1440, 400, 'Set the shift end after the start and within 24 hours.');
  return {
    startLocal, endLocal, startsAt: start.toISOString(), endsAt: end.toISOString(), minutes,
    timeZone: formatter.resolvedOptions().timeZone,
    bring: text(input.bring, 'What to bring', 160, { optional: true }),
    crew: text(input.crew, 'Crew name', 72, { optional: true }),
    welcome: shiftWelcome(input.welcome),
  };
}

export function projectInput(input, today, { demo = false, quickShift = false } = {}) {
  const { field, needs, listingType = 'project' } = input;
  const shift = shiftInput(input.shift);
  const endsAt = shift ? shift.startLocal.slice(0, 10) : input.endsAt;
  const serviceMode = input.serviceMode ?? '';
  const socialEnergy = input.socialEnergy ?? '';
  const acceptsOffers = shift ? true : input.acceptsOffers ?? false;
  requireThat(fields.has(field), 400, 'Choose a field.');
  requireThat(listingTypes.has(listingType), 400, 'Choose a listing type.');
  requireThat(typeof endsAt === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(endsAt), 400,
    'Choose a valid end date.');
  const date = new Date(endsAt + 'T00:00:00.000Z');
  requireThat(Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === endsAt
    && (shift || endsAt >= today), 400, 'Choose an end date of today or later.');
  requireThat(Array.isArray(needs) && needs.length >= 1 && needs.length <= needTypes.size, 400,
    'Add at least one way to help.');
  requireThat(modes.has(serviceMode), 400, 'Choose where people can help.');
  requireThat(socialEnergy === '' || Object.hasOwn(socialEnergyLabels, socialEnergy), 400, 'Choose a social setting.');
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
    socialEnergy,
    effortMinutes: shift?.minutes ?? optionalMinutes(input.effortMinutes),
    acceptsOffers,
    shift,
    summary: text(input.summary, 'Summary', 200),
    story: text(input.story, 'Story', 4000),
    volunteerFit: input.volunteerFit === undefined ? undefined
      : text(input.volunteerFit, 'Fit description', 400, { optional: true }),
    completion: input.completion === undefined ? undefined
      : text(input.completion, 'What counts as complete', 280, { optional: true }),
    field,
    listingType,
    schedule: shift ? '' : text(input.schedule, 'Schedule', 200, { optional: true }),
    endsAt,
    proofUrl: quickShift ? '' : httpsUrl(input.proofUrl, 'the source for review', demo),
    needs: needs.map((need) => {
      requireThat(need && needTypes.has(need.type) && !seen.has(need.type), 400,
        'Use each support type once.');
      seen.add(need.type);
      return {
        type: need.type,
        detail: text(need.detail, 'Support details', 360),
        url: quickShift ? '' : httpsUrl(need.url, 'the support link', demo),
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
