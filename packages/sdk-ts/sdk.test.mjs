import test from 'node:test';
import assert from 'node:assert/strict';
import { KenriClient, KenriApiError } from './index.mjs';

test('KenriClient listSchemes and evaluate', async () => {
  const calls = [];
  const mockFetch = async (url, opts) => {
    calls.push({ url, opts });
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: { outcome: 'eligible' } }),
    };
  };
  const client = new KenriClient('http://localhost:8080/', mockFetch);
  await client.listSchemes({ jurisdiction: 'IN', page: 1 });
  assert.equal(calls[0].url, 'http://localhost:8080/v1/schemes?jurisdiction=IN&page=1');

  const res = await client.evaluate({ id: 's1' }, { enrolled: true }, '2026-06-01');
  assert.equal(res.data.outcome, 'eligible');
});

test('KenriClient throws KenriApiError on non-2xx', async () => {
  const mockFetch = async () => ({
    ok: false,
    status: 404,
    statusText: 'Not Found',
    json: async () => ({ error: { code: 'scheme_not_found', message: 'scheme not found' } }),
  });
  const client = new KenriClient('http://localhost:8080', mockFetch);
  await assert.rejects(
    () => client.getSchemeVersions('missing'),
    (err) => err instanceof KenriApiError && err.status === 404 && err.code === 'scheme_not_found',
  );
});
