import test from 'node:test';
import assert from 'node:assert/strict';
import { KenriClient, KenriApiError } from './index.mjs';

function recordingClient() {
  const calls = [];
  const mockFetch = async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, status: 200, json: async () => ({ data: { outcome: 'eligible' } }) };
  };
  return { calls, client: new KenriClient('http://localhost:8080/', mockFetch) };
}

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

test('custom headers keep the default Content-Type and the rest of the request', async () => {
  const { calls, client } = recordingClient();
  await client._request('/v1/evaluate', {
    method: 'POST',
    body: '{"as_of":"2026-06-01"}',
    headers: { 'X-Request-Id': 'synthetic-trace' },
  });
  assert.deepEqual(calls[0].opts.headers, {
    'Content-Type': 'application/json',
    'X-Request-Id': 'synthetic-trace',
  });
  assert.equal(calls[0].opts.method, 'POST');
  assert.equal(calls[0].opts.body, '{"as_of":"2026-06-01"}');
});

test('an explicit Content-Type overrides the default', async () => {
  const { calls, client } = recordingClient();
  await client._request('/v1/schemes', { headers: { 'Content-Type': 'application/vnd.kenri+json' } });
  assert.equal(calls[0].opts.headers['Content-Type'], 'application/vnd.kenri+json');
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

test('generatePacket posts the documented PacketRequest body', async () => {
  const { calls, client } = recordingClient();
  await client.generatePacket('pm-kisan', '2026.1', { land_holding: 1.5 }, '2026-06-01', true);
  assert.equal(calls[0].url, 'http://localhost:8080/v1/packets');
  assert.equal(calls[0].opts.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].opts.body), {
    scheme_id: 'pm-kisan',
    version: '2026.1',
    inputs: { land_holding: 1.5 },
    as_of: '2026-06-01',
    consent: true,
  });
});

test('generatePacket surfaces the documented 501 as KenriApiError', async () => {
  const mockFetch = async () => ({
    ok: false,
    status: 501,
    statusText: 'Not Implemented',
    json: async () => ({
      error: {
        code: 'packet_generation_unavailable',
        message: 'application packet generation is not yet available',
      },
    }),
  });
  const client = new KenriClient('http://localhost:8080', mockFetch);
  await assert.rejects(
    () => client.generatePacket('pm-kisan', '2026.1', {}, '2026-06-01', true),
    (err) => err instanceof KenriApiError && err.status === 501 && err.code === 'packet_generation_unavailable',
  );
});
