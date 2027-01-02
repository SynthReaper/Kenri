let enginePromise = null;
let loadedDigest = null;
const unconfirmedEvaluators = new WeakSet();

const runtimeUrl = new URL(
  "./kenri-wasm-runtime.js",
  import.meta.url,
);

const wasmUrl = new URL(
  "./kenri.wasm",
  import.meta.url,
);

const DEFAULT_READY_TIMEOUT_MS = 5000;

function normalizeHexDigest(expected) {
  const trimmed = String(expected).trim().toLowerCase();
  const hex = trimmed.startsWith("sha256:") ? trimmed.slice(7) : trimmed;
  if (!/^[0-9a-f]{64}$/.test(hex)) {
    throw new Error("Invalid expectedSha256 digest format.");
  }
  return hex;
}

async function computeSha256Hex(bytes) {
  if (!globalThis.crypto?.subtle?.digest) {
    return null;
  }
  const hashBuffer = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function assertDigestMatches(actual, expected) {
  if (!actual) {
    throw new Error("WASM integrity check failed: loaded engine digest is unavailable.");
  }
  if (actual !== expected) {
    throw new Error("WASM integrity check failed: SHA-256 digest mismatch.");
  }
}

function assertWasmMagicHeader(bytes) {
  const view = new Uint8Array(bytes);
  if (
    view.byteLength < 4 ||
    view[0] !== 0x00 ||
    view[1] !== 0x61 ||
    view[2] !== 0x73 ||
    view[3] !== 0x6d
  ) {
    throw new Error("Could not load the eligibility engine: invalid WASM binary.");
  }
}

function startRuntime(go, instance, timeoutMs) {
  const previous = globalThis.kenriEvaluate;
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    let evaluator;
    let timer;
    let phase = "starting";

    function captureRegistration() {
      const current = globalThis.kenriEvaluate;
      if (!evaluator && current !== previous && typeof current === "function") {
        evaluator = current;
      }
    }

    function stop(error) {
      const current = globalThis.kenriEvaluate;
      if (!evaluator && current !== previous && typeof current === "function") {
        // A late export can appear between timeout and retry. Don't reuse it,
        // but never quarantine a newer attempt's registration.
        if (phase !== "stopped" || !enginePromise) unconfirmedEvaluators.add(current);
      }
      if (phase === "stopped") return;
      clearTimeout(timer);
      if (evaluator && current === evaluator) {
        if (previous === undefined) Reflect.deleteProperty(globalThis, "kenriEvaluate");
        else Reflect.set(globalThis, "kenriEvaluate", previous);
      }
      if (phase === "ready") {
        enginePromise = null;
        loadedDigest = null;
      } else {
        reject(error);
      }
      phase = "stopped";
    }

    function check() {
      captureRegistration();
      if (evaluator) {
        if (globalThis.kenriEvaluate !== evaluator) {
          stop(new Error("Eligibility engine was replaced during initialization."));
          return;
        }
        phase = "ready";
        resolve(evaluator);
      } else if (Date.now() >= deadline) {
        stop(new Error("Eligibility engine initialization timed out."));
      } else {
        timer = setTimeout(check, 10);
      }
    }

    let running;
    try {
      running = Promise.resolve(go.run(instance));
    } catch (error) {
      running = Promise.reject(error);
    }
    // Remember the synchronous Go export before any other caller can replace it.
    captureRegistration();
    // Allow the entire startup microtask queue to drain before publishing it.
    timer = setTimeout(check, 0);
    // wasm_exec.js fulfills run() on exit, even for non-zero exit codes.
    running.then(
      () => stop(new Error("Eligibility engine runtime exited.")),
      stop,
    );
  });
}

async function initializeEngine(options = {}) {
  const expected = options.expectedSha256
    ? normalizeHexDigest(options.expectedSha256)
    : null;

  if (typeof globalThis.kenriEvaluate === "function" && !unconfirmedEvaluators.has(globalThis.kenriEvaluate)) {
    if (expected) {
      assertDigestMatches(loadedDigest, expected);
    }
    return globalThis.kenriEvaluate;
  }

  // Load the Go runtime if it is not already available.
  if (typeof globalThis.Go !== "function") {
    await import(runtimeUrl.href);
  }

  if (typeof globalThis.Go !== "function") {
    throw new Error("Go WASM runtime is unavailable.");
  }

  const go = new globalThis.Go();

  const response = await fetch(wasmUrl.href, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });

  if (!response.ok) {
    throw new Error("Could not load the eligibility engine.");
  }

  const bytes = await response.arrayBuffer();
  assertWasmMagicHeader(bytes);
  const actualDigest = await computeSha256Hex(bytes);
  if (expected) {
    if (!globalThis.crypto?.subtle?.digest) {
      throw new Error("Web Crypto API is unavailable for WASM integrity verification.");
    }
    assertDigestMatches(actualDigest, expected);
  }

  const { instance } = await WebAssembly.instantiate(
    bytes,
    go.importObject,
  );

  const timeoutMs =
    typeof options.readyTimeoutMs === "number" && options.readyTimeoutMs > 0
      ? options.readyTimeoutMs
      : DEFAULT_READY_TIMEOUT_MS;

  const evaluator = await startRuntime(go, instance, timeoutMs);
  loadedDigest = actualDigest;
  return evaluator;
}

export function loadWasmEngine(options = {}) {
  let expected = null;
  if (options.expectedSha256) {
    try {
      expected = normalizeHexDigest(options.expectedSha256);
    } catch (error) {
      return Promise.reject(error);
    }
  }

  if (!enginePromise) {
    enginePromise = initializeEngine(options).catch((error) => {
      enginePromise = null;
      loadedDigest = null;
      throw error;
    });
  }

  if (!expected) {
    return enginePromise;
  }

  return enginePromise.then((evaluator) => {
    assertDigestMatches(loadedDigest, expected);
    return evaluator;
  });
}
