import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import i18next from 'i18next';
import { shiftWindow } from '../shared/shifts.js';
import { chooseSiteLanguage, siteLanguages } from '../src/site-languages.js';

const resources = Object.fromEntries(Object.keys(siteLanguages).map((language) => [
  language, { translation: JSON.parse(readFileSync(new URL('../src/locales/' + language + '.json', import.meta.url), 'utf8')) },
]));

function placeholders(text) {
  return Array.from(text.matchAll(/\{\{\s*([a-zA-Z]+)\s*\}\}/gu), (match) => match[1]).sort();
}

test('pick a supported saved language before a browser preference and fall back to English', () => {
  assert.equal(chooseSiteLanguage(['uk', 'ru-RU']), 'uk');
  assert.equal(chooseSiteLanguage(['pt', 'fr-FR', 'vi-VN']), 'vi');
  assert.equal(chooseSiteLanguage([null, 'ES-mx']), 'es');
  assert.equal(chooseSiteLanguage([null, 'pt-BR', 'constructor']), 'en');
});

test('all five languages supply the same message keys and interpolation values', () => {
  const expected = resources.en.translation;
  const keys = Object.keys(expected).sort();
  for (const [language, { translation }] of Object.entries(resources)) {
    assert.deepEqual(Object.keys(translation).sort(), keys, language);
    for (const key of keys) {
      assert.ok(translation[key].trim(), language + ' ' + key);
      assert.deepEqual(placeholders(translation[key]), placeholders(expected[key]), language + ' ' + key);
    }
  }
});

test('Russian and Ukrainian count listings with their own plural forms', async () => {
  const instance = i18next.createInstance();
  await instance.init({ lng: 'ru', fallbackLng: 'en', resources, keySeparator: false });
  const counts = [1, 2, 5, 21];
  assert.deepEqual(counts.map(count => instance.t('catalog.count', { count })),
    ['1 объявление', '2 объявления', '5 объявлений', '21 объявление']);
  await instance.changeLanguage('uk');
  assert.deepEqual(counts.map(count => instance.t('catalog.count', { count })),
    ['1 оголошення', '2 оголошення', '5 оголошень', '21 оголошення']);
});

test('format a shift in the organizer time zone in English and Spanish', () => {
  const shift = {
    startsAt: '2027-01-08T15:00:00Z',
    endsAt: '2027-01-08T16:00:00Z',
    timeZone: 'America/New_York',
  };
  const english = shiftWindow(shift);
  const spanish = shiftWindow(shift, 'es');
  assert.match(english, /10:00.*11:00 AM EST/u);
  assert.match(spanish, /10:00.*11:00/u);
  assert.notEqual(spanish, english);
});
