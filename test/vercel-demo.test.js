import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { test } from 'node:test';
import { createVercelDemoHandler } from '../api/preview.js';

const deploymentHost = 'public-horses-deployment.vercel.app';
const productionHost = 'public-horses-preview.vercel.app';
const productionEnv = {
  VERCEL_ENV: 'production',
  VERCEL_URL: deploymentHost,
  VERCEL_PROJECT_PRODUCTION_URL: productionHost,
};

async function serve(t, env) {
  const server = createServer(createVercelDemoHandler(env));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  }));

  return (host, path, options = {}) => new Promise((resolve, reject) => {
    const req = request({
      hostname: '127.0.0.1',
      port: server.address().port,
      path,
      method: options.method ?? 'GET',
      headers: { Host: host, ...options.headers },
    }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

test('Vercel demos stay off in production unless enabled', async (t) => {
  const api = await serve(t, productionEnv);
  assert.equal(await api(deploymentHost, '/api/projects'), 404);
  assert.equal(await api(productionHost, '/api/projects'), 404);
});

test('enabled Vercel production demos accept the two configured hosts and protect private requests', async (t) => {
  const api = await serve(t, { ...productionEnv, PH_VERCEL_DEMO: '1' });
  assert.equal(await api(deploymentHost, '/api/projects'), 200);
  assert.equal(await api(productionHost, '/api/projects'), 200);
  assert.equal(await api('other.vercel.app', '/api/projects'), 400);
  assert.equal(await api(productionHost, '/api/garden'), 401);
  assert.equal(await api(productionHost, '/api/session', {
    method: 'DELETE',
    headers: { Origin: `https://${deploymentHost}` },
  }), 403);
});

test('Vercel previews keep the generated deployment host', async (t) => {
  const api = await serve(t, { ...productionEnv, VERCEL_ENV: 'preview' });
  assert.equal(await api(deploymentHost, '/api/projects'), 200);
  assert.equal(await api(deploymentHost, '/api/community'), 200);
  assert.equal(await api(deploymentHost, '/api/shifts/active'), 401);
  assert.equal(await api(productionHost, '/api/projects'), 400);
});

test('Vercel rewrites direct navigation to the shift pass and Community pages', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const pages = config.rewrites.find(({ destination, source }) => destination === '/index.html'
    && source.startsWith('/:page('));
  const route = new RegExp('^' + pages.source.replace(':page', '') + '$', 'u');
  assert.match('/shifts', route);
  assert.match('/community', route);
});
