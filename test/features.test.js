import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

test('each language lists the same features and benefits', () => {
  const english = readJson('../src/feature-copy/en.json');
  for (const language of ['en', 'es', 'ru', 'uk', 'vi']) {
    const copy = readJson(`../src/feature-copy/${language}.json`);
    assert.deepEqual(Object.keys(copy), Object.keys(english), language);
    assert.deepEqual(Object.keys(copy.sections), Object.keys(english.sections), language);
    for (const [id, section] of Object.entries(copy.sections)) {
      const expected = english.sections[id];
      assert.deepEqual(Object.keys(section), Object.keys(expected), `${language} ${id}`);
      assert.deepEqual(Object.keys(section.features), Object.keys(expected.features), `${language} ${id}`);
      for (const [feature, fields] of Object.entries(section.features)) {
        assert.equal(fields.length, 2, `${language} ${feature}`);
        assert.ok(fields.every((text) => typeof text === 'string' && text.trim()), `${language} ${feature}`);
      }
    }
  }
});

test('Vercel serves a direct link to the features page', () => {
  const { rewrites } = readJson('../vercel.json');
  const page = rewrites.find(({ source }) => source.startsWith('/:page('));
  assert.equal(page?.destination, '/index.html');
  const source = page.source.replace(':page', '');
  assert.match('/features', new RegExp(`^${source}$`, 'u'));
});
