import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyVolunteerPreferences } from '../shared/volunteer-preferences.js';
import { authDestinations, signInLink, signUpLink } from '../src/auth-paths.js';

test('sign-up starts the guide and both account actions retain approved destinations', () => {
  assert.deepEqual(authDestinations(''), {
    signIn: '/', signUp: '/onboarding', signInUrl: '/sign-in', signUpUrl: '/sign-up',
  });
  for (const path of ['/projects/a-valid-project', '/projects/a-valid-project#shift-request',
    '/onboarding?path=organize', '/onboarding?path=help', '/workspace', '/review']) {
    const query = '?next=' + encodeURIComponent(path);
    assert.deepEqual(authDestinations(query), {
      signIn: path, signUp: path, signInUrl: signInLink(path), signUpUrl: signUpLink(path),
    });
  }
  for (const path of ['https://outside.example.org/', '//outside.example.org/', '/\\outside.example.org',
    '/onboarding?path=help&next=//outside.example.org', '/projects/a-valid-project?unknown=true']) {
    const query = '?next=' + encodeURIComponent(path);
    assert.equal(authDestinations(query).signUp, '/onboarding');
    assert.equal(authDestinations(query).signIn, '/');
  }
});

test('saved preferences narrow by support and place and give interests priority', () => {
  const project = (id, field, type, location, mapLocation) => ({
    id, field, location, mapLocation, needs: [{ type }],
  });
  const york = { id: 'york' };
  const projects = [
    project('remote-supplies', 'health', 'supplies', 'Online'),
    project('local-time', 'health', 'time', 'York', york),
    project('remote-skills', 'happiness', 'skills', 'online'),
    project('remote-interest', 'health', 'skills', 'Online via Zoom'),
    project('another-city', 'health', 'time', 'Portland', { id: 'portland' }),
  ];
  const ids = (profile) => applyVolunteerPreferences(projects, profile).map(({ id }) => id);
  assert.deepEqual(ids({ mode: 'local', place: york, types: ['time'], fields: [] }), ['local-time']);
  assert.deepEqual(ids({ mode: 'online', types: ['skills'], fields: ['health'] }), ['remote-interest', 'remote-skills']);
  assert.deepEqual(ids({ mode: '', types: ['supplies'], fields: [] }), ['remote-supplies']);
  assert.deepEqual(ids(null), projects.map(({ id }) => id));
});
