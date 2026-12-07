const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const months = ['january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december'];
const numbers = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];

const clock = `(?:noon|midnight|(?:\\d{1,2}|${numbers.slice(1, 13).join('|')})(?::[0-5]\\d)?\\s*(?:am|pm)?)`;
const timeRange = new RegExp(`\\b(?:from\\s+)?(${clock})\\s*(?:to|until|through|[-–])\\s*(${clock})(?![\\w:])`, 'iu');
const verbalRange = new RegExp(
  `\\b(?:start(?:ing|s)?(?: at)?|between)\\s+(${clock})\\s+(?:and|then)\\s+(?:(?:end(?:ing|s)?|finish(?:ing|es)?|stop(?:ping|s)?)\\s+(?:(?:at|by)\\s+)?)*(${clock})(?![\\w:])`, 'iu',
);
const headcount = new RegExp(`\\b(\\d{1,3}|${numbers.slice(1).join('|')})\\s+(?:people|volunteers?|helpers?|places?|spots?)\\b`, 'iu');
const weekday = new RegExp(`\\b(?:(this|next)\\s+)?(${days.join('|')})\\b`, 'iu');
const monthDay = new RegExp(`\\b(${months.join('|')})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d{2}))?\\b`, 'iu');

const pad = (value) => String(value).padStart(2, '0');
const integerValue = (value) => /^\d+$/u.test(value) ? Number(value) : numbers.indexOf(value.toLowerCase());
const dateObject = (value) => new Date(value + 'T00:00:00Z');

export function venueDate(now, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const parts = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function validDate(value) {
  const date = dateObject(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function addCalendarDays(value, amount) {
  if (!validDate(value)) return '';
  const date = dateObject(value);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function extractDate(sentence, today) {
  const iso = sentence.match(/\b20\d{2}-\d{2}-\d{2}\b/u);
  if (iso) return { phrase: iso[0], date: validDate(iso[0]) ? iso[0] : '' };
  const relative = sentence.match(/\b(today|tomorrow)\b/iu);
  if (relative) return { phrase: relative[0], date: addCalendarDays(today, relative[1].toLowerCase() === 'today' ? 0 : 1) };
  const named = sentence.match(monthDay);
  if (named) {
    const year = Number(today.slice(0, 4));
    const fragment = `-${pad(months.indexOf(named[1].toLowerCase()) + 1)}-${pad(named[2])}`;
    let date = (named[3] || year) + fragment;
    if (!named[3] && date < today) date = (year + 1) + fragment;
    return { phrase: named[0], date: validDate(date) ? date : '' };
  }
  const day = sentence.match(weekday);
  if (day) {
    const target = days.indexOf(day[2].toLowerCase());
    const delta = (target - dateObject(today).getUTCDay() + 7) % 7;
    return { phrase: day[0], date: addCalendarDays(today, day[1]?.toLowerCase() === 'next' && delta === 0 ? 7 : delta) };
  }
  return { phrase: '', date: '' };
}

function readClock(value) {
  const token = value.trim().toLowerCase();
  if (token === 'noon' || token === 'midnight') return { hour: 12, minute: 0, suffix: token === 'noon' ? 'pm' : 'am' };
  const [, hour, minute, suffix] = token.match(/^(\d{1,2}|[a-z]+?)(?::([0-5]\d))?\s*(am|pm)?$/u)
    ?? [];
  if (!hour) return null;
  const numeric = integerValue(hour);
  if (numeric < (suffix ? 1 : 0) || numeric > (suffix ? 12 : 23)) return null;
  return { hour: numeric, minute: Number(minute ?? 0), suffix };
}

function clockMinutes(value, suffix) {
  const hour = suffix ? (value.hour % 12) + (suffix === 'pm' ? 12 : 0) : value.hour;
  return hour * 60 + value.minute;
}

function timeOptions(value) {
  if (value.suffix || value.hour === 0 || value.hour > 12) return [clockMinutes(value, value.suffix)];
  return ['am', 'pm'].map((suffix) => clockMinutes(value, suffix));
}

function extractTimes(match) {
  if (!match) return {};
  const [start, end] = match.slice(1, 3).map(readClock);
  if (!start || !end) return {};
  const starts = timeOptions(start);
  const ends = timeOptions(end);
  if (starts.length === 2 && ends.length === 2) return {};
  const choices = starts.flatMap((from) => ends.map((until) => ({ from, until, duration: (until - from + 1440) % 1440 })))
    .filter(({ duration }) => duration > 0).sort((a, b) => a.duration - b.duration);
  if (!choices.length) return {};
  const { from, until } = choices[0];
  const label = (value) => `${pad(Math.floor(value / 60))}:${pad(value % 60)}`;
  return { startTime: label(from), endTime: label(until) };
}

export function parseQuickShift(transcript, { timeZone, now = new Date() }) {
  const sentence = transcript.trim().replace(/\b([ap])\s*\.\s*m\.?/giu, '$1m');
  if (!sentence) return {};
  const [work, gear] = sentence.split(/\b(?:bring\s+|gear\s*:\s*)/iu, 2);
  const range = work.match(timeRange) ?? work.match(verbalRange);
  const count = work.match(headcount);
  const { phrase, date } = extractDate(work, venueDate(now, timeZone));
  let task = work;
  for (const fragment of [range?.[0], phrase, count?.[0]]) if (fragment) task = task.replace(fragment, ' ');
  task = task.trim().replace(/^(?:(?:we(?:'re| are)?|i(?:'m| am)?)\s+)?(?:need|looking\s+for)\b\s*/iu, '')
    .replace(/^(?:(?:to|for|at|on|in the morning|in the afternoon|morning|afternoon)\b\s+)+/iu, '')
    .replace(/\b(?:at|on|from|this|next|in the morning|in the afternoon)\s*[.!?,]*$/iu, '')
    .replace(/^[\s,.:]+|[\s,.:!?]+$/gu, '').replace(/\s+/gu, ' ');
  const gearText = gear?.trim().replace(/[.!?]+$/u, '');
  const capacity = count ? integerValue(count[1]) : 0;
  const times = range ? { startTime: '', endTime: '', ...extractTimes(range) } : {};
  return {
    ...(task && { title: (task[0].toUpperCase() + task.slice(1)).slice(0, 96) }),
    ...(phrase && { date }), ...times,
    ...(capacity >= 1 && capacity <= 500 && { capacity: String(capacity) }),
    ...(gearText && { gear: gearText.slice(0, 160) }),
  };
}

export function quickShiftWindow({ date, startTime, endTime }) {
  if (!validDate(date) || !/^\d{2}:\d{2}$/u.test(startTime) || !/^\d{2}:\d{2}$/u.test(endTime)) return null;
  const endDate = endTime < startTime ? addCalendarDays(date, 1) : date;
  return { startLocal: `${date}T${startTime}`, endLocal: `${endDate}T${endTime}` };
}
