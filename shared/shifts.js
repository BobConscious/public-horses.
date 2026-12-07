export function shiftWindow({ startsAt, endsAt, timeZone }) {
  const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone });
  const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone, timeZoneName: 'short' });
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const startDay = date.format(start);
  const endDay = date.format(end);
  if (startDay !== endDay) return `${startDay}, ${clock.format(start)} to ${endDay}, ${clock.format(end)}`;
  const endZone = clock.formatToParts(end).find(({ type }) => type === 'timeZoneName')?.value;
  const startParts = clock.formatToParts(start);
  const startZone = startParts.find(({ type }) => type === 'timeZoneName')?.value;
  const startTime = startZone === endZone
    ? startParts.filter(({ type }) => type !== 'timeZoneName').map(({ value }) => value).join('').trim()
    : clock.format(start);
  return `${startDay}, ${startTime} to ${clock.format(end)}`;
}

export const socialEnergyLabels = {
  quiet: 'Quiet / Solo-Friendly',
  parallel: 'Side-by-Side',
  group: 'Social / Group',
};

export function shiftStop({ endsAt, timeZone }) {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone,
  }).format(new Date(endsAt));
}

export const phoneTapWindowMs = 8000;

export function seedReminder(verifiedAt, waters, stamp) {
  if (!verifiedAt || waters !== 0) return false;
  return Date.parse(stamp) - Date.parse(verifiedAt) >= 72 * 60 * 60 * 1000;
}

export const shiftStatusLabel = {
  pending: 'Request pending',
  confirmed: 'Place confirmed',
  awaiting: 'Attendance pending',
  attended: 'Attendance verified',
  absent: 'No attendance recorded',
  unconfirmed: 'Place was not confirmed',
};

export function serviceTime(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} hr` : '', rest || !hours ? `${rest} min` : ''].filter(Boolean).join(' ');
}
