let enginePromise = null;

const runtimeUrl = new URL(
  "./kenri-wasm-runtime.js",
  import.meta.url,
);

const wasmUrl = new URL(
  "./kenri.wasm",
  import.meta.url,
);

async function initializeEngine() {
  if (typeof globalThis.kenriEvaluate === "function") {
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

  const { instance } = await WebAssembly.instantiate(
    bytes,
    go.importObject,
  );

  // Go continues running to expose its JavaScript functions.
  void Promise.resolve(go.run(instance)).catch(() => {
    enginePromise = null;
  });

  if (typeof globalThis.kenriEvaluate !== "function") {
    throw new Error("Eligibility engine initialization failed.");
  }

  return globalThis.kenriEvaluate;
}

export function loadWasmEngine() {
  if (!enginePromise) {
    enginePromise = initializeEngine().catch((error) => {
      enginePromise = null;
      throw error;
    });
  }

  return enginePromise;
}