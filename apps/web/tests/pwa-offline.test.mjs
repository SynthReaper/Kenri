import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  catalogCacheKey,
  loadCachedCatalogSearch,
  saveCachedCatalogSearch,
} from '../src/lib/cloud-programs.ts';

const publicDir = resolve(process.cwd(), 'apps/web/public');

test('manifest.webmanifest includes icons, description, and scope for PWA installability', () => {
  const manifest = JSON.parse(readFileSync(resolve(publicDir, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(typeof manifest.description === 'string' && manifest.description.length > 10);
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
  for (const icon of manifest.icons) {
    assert.ok(existsSync(resolve(publicDir, icon.src.replace(/^\//, ''))), `Missing icon ${icon.src}`);
  }
});

test('sw.js pre-caches WASM/shell assets and uses stale-while-revalidate for live catalog', () => {
  const swSource = readFileSync(resolve(publicDir, 'sw.js'), 'utf8');
  assert.ok(!swSource.includes('self.registration.unregister()'), 'unregister stub must be replaced');
  for (const asset of ['/kenri.wasm', '/kenri-wasm-runtime.js', '/checks.json', '/manifest.webmanifest']) {
    assert.ok(swSource.includes(asset), `sw.js must pre-cache ${asset}`);
  }
  assert.ok(swSource.includes('/workspace-api/rest/v1/workspace_live_programs'));
  assert.ok(swSource.includes('staleWhileRevalidate'));
});

test('catalog cache helpers save and restore search results for offline fallback', () => {
  const store = new Map();
  const originalWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      setItem: (k, v) => store.set(k, v),
      getItem: (k) => store.get(k) ?? null,
    },
  };

  try {
    const params = { query: 'housing', region: 'India', hasCheck: true, limit: 9 };
    const sample = {
      programs: [
        {
          id: 'p-1',
          title: 'Housing Support',
          region: 'India',
          category: 'Housing',
          authority: 'Ministry',
          description: 'Support grant',
          source: 'https://example.gov/housing',
          published_at: '2026-12-01T00:00:00Z',
        },
      ],
      total_count: 1,
      catalog_count: 1,
      facets: { regions: ['India'], categories: ['Housing'] },
      has_more: false,
      next_cursor: null,
    };

    saveCachedCatalogSearch(params, sample);
    assert.ok(store.has(catalogCacheKey(params)));
    const restored = loadCachedCatalogSearch(params);
    assert.deepEqual(restored, sample);
  } finally {
    globalThis.window = originalWindow;
  }
});
