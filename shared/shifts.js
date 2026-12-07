export function shiftWindow({ startsAt, endsAt, timeZone }, locale = 'en-US') {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone });
  const clock = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone, timeZoneName: 'short' });
  const separator = locale.startsWith('en') ? ' to ' : ' – ';
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const startDay = date.format(start);
  const endDay = date.format(end);
  if (startDay !== endDay) return `${startDay}, ${clock.format(start)}${separator}${endDay}, ${clock.format(end)}`;
  const endZone = clock.formatToParts(end).find(({ type }) => type === 'timeZoneName')?.value;
  const startParts = clock.formatToParts(start);
  const startZone = startParts.find(({ type }) => type === 'timeZoneName')?.value;
  const startTime = startZone === endZone
    ? startParts.filter(({ type }) => type !== 'timeZoneName').map(({ value }) => value).join('').trim()
    : clock.format(start);
  return `${startDay}, ${startTime}${separator}${clock.format(end)}`;
}

export const shiftStatusLabel = {
  pending: 'Request pending',
  confirmed: 'Place confirmed',
  awaiting: 'Attendance pending',
  attended: 'Attendance verified',
  absent: 'No attendance recorded',
  unconfirmed: 'Place was not confirmed',
};

export function serviceTime(minutes, locale = 'en-US') {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!locale.startsWith('en')) {
    const unit = (amount, name) => new Intl.NumberFormat(locale, { style: 'unit', unit: name }).format(amount);
    return [hours ? unit(hours, 'hour') : '', rest || !hours ? unit(rest, 'minute') : ''].filter(Boolean).join(' ');
  }
  return [hours ? `${hours} hr` : '', rest || !hours ? `${rest} min` : ''].filter(Boolean).join(' ');
}
