// #55: IndexedDB persistence wrapper for encrypted vault envelopes.
// Only ciphertext envelopes are stored here; keys and passphrases never touch IndexedDB.
const DB_NAME = 'kenri-vault';
const DB_VERSION = 2;
const STORE = 'envelopes';
const BUNDLE_STORE = 'regional-bundles';

let dbPromise: Promise<IDBDatabase> | null = null;

// One shared connection, reused by every call.
function getDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const p = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    let settled = false;
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      for (const store of [STORE, BUNDLE_STORE]) {
        if (!req.result.objectStoreNames.contains(store)) req.result.createObjectStore(store);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      if (settled) {
        // The open finished after we already gave up (blocked); do not leak the handle.
        db.close();
        return;
      }
      settled = true;
      // Another tab wants to upgrade or delete the database: release it.
      db.onversionchange = () => {
        db.close();
        if (dbPromise === p) dbPromise = null;
      };
      db.onclose = () => {
        if (dbPromise === p) dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      settled = true;
      reject(req.error ?? new Error('Could not open the vault database.'));
    };
    req.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error('The vault database is blocked by another open tab. Close other Kenri tabs and try again.'));
    };
  });
  dbPromise = p;
  // A failed open must not be cached, so the next call retries.
  p.catch(() => {
    if (dbPromise === p) dbPromise = null;
  });
  return p;
}

// Runs one operation in its own transaction and resolves when the transaction completes.
function run<T>(mode: IDBTransactionMode, op: (store: IDBObjectStore) => IDBRequest<T>, storeName = STORE): Promise<T> {
  const connection = getDB();
  return connection.then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let tx: IDBTransaction;
        let req: IDBRequest<T>;
        try {
          tx = db.transaction(storeName, mode);
          req = op(tx.objectStore(storeName));
        } catch (err) {
          // The browser may have closed this connection before onclose ran (InvalidStateError).
          // Drop the cached handle so the next call reopens cleanly.
          if (dbPromise === connection) dbPromise = null;
          try {
            db.close();
          } catch {
            // Already closed.
          }
          reject(err);
          return;
        }
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error ?? req.error);
        tx.onabort = () => reject(tx.error ?? new Error('Vault transaction was aborted.'));
      }),
  );
}

export async function saveVaultEnvelope(key: string, envelope: unknown): Promise<void> {
  await run('readwrite', (store) => store.put(envelope, key));
}

export async function loadVaultEnvelope<T = unknown>(key: string): Promise<T | null> {
  const value = await run<unknown>('readonly', (store) => store.get(key));
  return (value as T) ?? null;
}

export async function deleteVaultEnvelope(key: string): Promise<void> {
  await run('readwrite', (store) => store.delete(key));
}

/** Thrown by importVaultEnvelopes when entries would replace saved envelopes the user has not approved. */
export class VaultImportConflictError extends Error {
  readonly keys: string[];
  constructor(keys: string[]) {
    super(`Import would replace ${keys.length} saved vault entr${keys.length === 1 ? 'y' : 'ies'}.`);
    this.name = 'VaultImportConflictError';
    this.keys = keys;
  }
}

// #397: restores backup entries in ONE readwrite transaction. The overwrite check and the
// writes happen together, so another tab cannot slip a conflicting save in between, and
// any failure aborts the transaction, so a half-finished import never stays committed.
export async function importVaultEnvelopes(
  entries: readonly { key: string; envelope: unknown }[],
  approvedOverwrites: readonly string[] = [],
): Promise<void> {
  const connection = getDB();
  const db = await connection;
  await new Promise<void>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(STORE, 'readwrite');
    } catch (err) {
      if (dbPromise === connection) dbPromise = null;
      try {
        db.close();
      } catch {
        // Already closed.
      }
      reject(err);
      return;
    }
    let conflict: VaultImportConflictError | null = null;
    const store = tx.objectStore(STORE);
    const approved = new Set(approvedOverwrites);
    const keysReq = store.getAllKeys();
    keysReq.onsuccess = () => {
      const existing = new Set(keysReq.result.filter((k): k is string => typeof k === 'string'));
      const conflicts = entries.map((entry) => entry.key).filter((key) => existing.has(key) && !approved.has(key));
      if (conflicts.length > 0) {
        conflict = new VaultImportConflictError(conflicts);
        tx.abort();
        return;
      }
      for (const entry of entries) store.put(entry.envelope, entry.key);
    };
    tx.oncomplete = () => resolve();
    // A failed put aborts the whole transaction; onabort reports it once.
    tx.onabort = () => reject(conflict ?? tx.error ?? new Error('Vault import was aborted.'));
  });
}

// 1-click wipe: removes every stored envelope.
export async function clearVault(): Promise<void> {
  await run('readwrite', (store) => store.clear());
}

export async function listVaultKeys(): Promise<string[]> {
  const keys = await run<IDBValidKey[]>('readonly', (store) => store.getAllKeys());
  return keys.filter((k): k is string => typeof k === 'string');
}

// Releases the shared connection (used by tests, and safe to call on sign-out).
export async function closeVaultDB(): Promise<void> {
  const p = dbPromise;
  dbPromise = null;
  if (!p) return;
  try {
    (await p).close();
  } catch {
    // The open already failed; nothing to close.
  }
}

// Regional bundles live apart from encrypted envelopes, so clearVault() cannot wipe offline rulepacks.
export async function saveRegionalBundle<T extends { id: string }>(bundle: T): Promise<void> {
  await run('readwrite', (store) => store.put(bundle, bundle.id), BUNDLE_STORE);
}
export async function listRegionalBundles<T = unknown>(): Promise<T[]> {
  return run<T[]>('readonly', (store) => store.getAll(), BUNDLE_STORE);
}
export async function deleteRegionalBundle(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id), BUNDLE_STORE);
}
