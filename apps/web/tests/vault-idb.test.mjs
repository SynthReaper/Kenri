import test from 'node:test';
import assert from 'node:assert/strict';
import {
  saveVaultEnvelope,
  loadVaultEnvelope,
  deleteVaultEnvelope,
  listVaultKeys,
  clearVault,
  closeVaultDB,
  importVaultEnvelopes,
  VaultImportConflictError,
  saveRegionalBundle,
  listRegionalBundles,
  deleteRegionalBundle,
} from '../src/lib/vault-idb.ts';

// Minimal in-memory IndexedDB: enough for open, put/get/delete/clear/getAllKeys, blocked and versionchange.
function installFakeIndexedDB() {
  const stores = new Map();
  const state = { opens: 0, closes: 0, blockNextOpen: false, throwOnNextTransaction: false, failPutKey: null, dbs: [] };
  const later = (fn) => setTimeout(fn, 0);

  globalThis.indexedDB = {
    open() {
      const req = {};
      state.opens += 1;
      later(() => {
        if (state.blockNextOpen) {
          state.blockNextOpen = false;
          req.onblocked?.();
          return;
        }
        const db = {
          objectStoreNames: { contains: (name) => stores.has(name) },
          createObjectStore: (name) => stores.set(name, new Map()),
          close: () => {
            state.closes += 1;
          },
          transaction(name) {
            if (state.throwOnNextTransaction) {
              state.throwOnNextTransaction = false;
              throw new Error('InvalidStateError: the connection is closing');
            }
            const store = stores.get(name);
            // Snapshot so an aborted transaction rolls back, as IndexedDB does.
            const snapshot = new Map(store);
            const tx = { error: null };
            let pending = 0;
            let finished = false;
            tx.abort = () => {
              if (finished) return;
              finished = true;
              store.clear();
              for (const [k, v] of snapshot) store.set(k, v);
              later(() => tx.onabort?.());
            };
            const run = (fn) => {
              const r = {};
              pending += 1;
              later(() => {
                if (finished) return;
                try {
                  r.result = fn();
                } catch (err) {
                  // A failed request aborts its transaction by default.
                  tx.error = err;
                  r.onerror?.();
                  tx.abort();
                  return;
                }
                r.onsuccess?.();
                pending -= 1;
                if (pending === 0) later(() => {
                  if (finished) return;
                  finished = true;
                  tx.oncomplete?.();
                });
              });
              return r;
            };
            tx.objectStore = () => ({
              put: (value, key) => run(() => {
                if (key === state.failPutKey) throw new Error('QuotaExceededError');
                store.set(key, structuredClone(value));
                return key;
              }),
              get: (key) => run(() => store.get(key)),
              delete: (key) => run(() => void store.delete(key)),
              clear: () => run(() => void store.clear()),
              getAllKeys: () => run(() => [...store.keys()]),
              getAll: () => run(() => [...store.values()]),
            });
            return tx;
          },
        };
        state.dbs.push(db);
        req.result = db;
        if (stores.size < 2) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
  return state;
}

async function fresh() {
  await closeVaultDB();
  return installFakeIndexedDB();
}

test('vault saves and loads an envelope, and returns null for a missing key', async () => {
  await fresh();
  const envelope = { kdf: 'PBKDF2-HMAC-SHA256', iterations: 600000, salt: 'a', nonce: 'b', ciphertext: 'c' };
  await saveVaultEnvelope('profile', envelope);
  assert.deepEqual(await loadVaultEnvelope('profile'), envelope);
  assert.equal(await loadVaultEnvelope('missing'), null);
});

test('vault reuses a single database connection across calls', async () => {
  const state = await fresh();
  await saveVaultEnvelope('a', { n: 1 });
  await loadVaultEnvelope('a');
  await listVaultKeys();
  await deleteVaultEnvelope('a');
  assert.equal(state.opens, 1);
});

test('deleteVaultEnvelope removes only the requested key and listVaultKeys reports the rest', async () => {
  await fresh();
  await saveVaultEnvelope('a', { n: 1 });
  await saveVaultEnvelope('b', { n: 2 });
  await deleteVaultEnvelope('a');
  assert.deepEqual(await listVaultKeys(), ['b']);
  assert.equal(await loadVaultEnvelope('a'), null);
});

test('clearVault removes every envelope', async () => {
  await fresh();
  await saveVaultEnvelope('a', { n: 1 });
  await saveVaultEnvelope('b', { n: 2 });
  await clearVault();
  assert.deepEqual(await listVaultKeys(), []);
});

test('a blocked open rejects with a clear message and the next call retries', async () => {
  const state = await fresh();
  state.blockNextOpen = true;
  await assert.rejects(() => saveVaultEnvelope('a', { n: 1 }), /blocked by another open tab/);
  await saveVaultEnvelope('a', { n: 1 });
  assert.equal(state.opens, 2);
  assert.deepEqual(await loadVaultEnvelope('a'), { n: 1 });
});

test('versionchange closes the connection and the next call reopens it', async () => {
  const state = await fresh();
  await saveVaultEnvelope('a', { n: 1 });
  state.dbs[0].onversionchange();
  assert.equal(state.closes, 1);
  assert.deepEqual(await loadVaultEnvelope('a'), { n: 1 });
  assert.equal(state.opens, 2);
});

test('a synchronous transaction failure drops the cached connection so the next call reopens', async () => {
  const state = await fresh();
  await saveVaultEnvelope('a', { n: 1 });
  state.throwOnNextTransaction = true;
  await assert.rejects(() => loadVaultEnvelope('a'), /InvalidStateError/);
  assert.equal(state.closes, 1);
  assert.deepEqual(await loadVaultEnvelope('a'), { n: 1 });
  assert.equal(state.opens, 2);
});

test('regional bundles survive clearVault and can be removed separately', async () => {
  await fresh();
  await saveVaultEnvelope('profile', { ciphertext: 'x' });
  await saveRegionalBundle({ id: 'IN:bundle:1', region: 'IN', last_synced_at: '2026-12-26T00:00:00.000Z' });
  await clearVault();
  assert.deepEqual(await listVaultKeys(), []);
  assert.equal((await listRegionalBundles()).length, 1);
  await deleteRegionalBundle('IN:bundle:1');
  assert.deepEqual(await listRegionalBundles(), []);
});

test('importVaultEnvelopes writes every entry in one transaction', async () => {
  await fresh();
  await importVaultEnvelopes([{ key: 'a', envelope: { n: 1 } }, { key: 'b', envelope: { n: 2 } }]);
  assert.deepEqual((await listVaultKeys()).sort(), ['a', 'b']);
});

test('importVaultEnvelopes refuses unapproved overwrites and changes nothing', async () => {
  await fresh();
  await saveVaultEnvelope('a', { n: 'mine' });
  await assert.rejects(
    () => importVaultEnvelopes([{ key: 'new', envelope: { n: 1 } }, { key: 'a', envelope: { n: 2 } }]),
    (error) => error instanceof VaultImportConflictError && error.keys.join() === 'a',
  );
  assert.deepEqual(await listVaultKeys(), ['a']);
  assert.deepEqual(await loadVaultEnvelope('a'), { n: 'mine' });
  // Once approved, the same import replaces it.
  await importVaultEnvelopes([{ key: 'new', envelope: { n: 1 } }, { key: 'a', envelope: { n: 2 } }], ['a']);
  assert.deepEqual(await loadVaultEnvelope('a'), { n: 2 });
});

test('a key saved by another tab after approval still triggers a new conflict', async () => {
  await fresh();
  await saveVaultEnvelope('a', { n: 'mine' });
  await saveVaultEnvelope('b', { n: 'other tab' });
  await assert.rejects(
    () => importVaultEnvelopes([{ key: 'a', envelope: { n: 1 } }, { key: 'b', envelope: { n: 2 } }], ['a']),
    (error) => error instanceof VaultImportConflictError && error.keys.join() === 'b',
  );
  assert.deepEqual(await loadVaultEnvelope('a'), { n: 'mine' });
});

test('a failed write rolls back the whole import', async () => {
  const state = await fresh();
  state.failPutKey = 'b';
  await assert.rejects(() => importVaultEnvelopes([{ key: 'a', envelope: { n: 1 } }, { key: 'b', envelope: { n: 2 } }]), /QuotaExceeded/);
  assert.deepEqual(await listVaultKeys(), []);
});
