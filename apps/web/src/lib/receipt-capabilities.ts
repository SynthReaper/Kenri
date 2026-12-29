// Feature detection for the eligibility receipt panel. Clipboard writes need a
// secure context, and BarcodeDetector is missing on Firefox and Safari, so the
// panel checks both before offering copy or QR scan controls.

export interface BarcodeDetectorResultLike {
  rawValue?: string;
}

export interface BarcodeDetectorLike {
  detect(source: ImageBitmap | HTMLVideoElement): Promise<BarcodeDetectorResultLike[]>;
}

export type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

interface ClipboardLike {
  writeText?: (text: string) => Promise<void>;
}

interface NavigatorLike {
  clipboard?: ClipboardLike;
  mediaDevices?: { getUserMedia?: unknown };
}

interface ScopeLike {
  BarcodeDetector?: unknown;
  createImageBitmap?: unknown;
  navigator?: NavigatorLike;
}

function defaultScope(): ScopeLike | undefined {
  return typeof globalThis === "undefined" ? undefined : (globalThis as unknown as ScopeLike);
}

/**
 * Writes text to the clipboard when the browser allows it. Resolves `false`
 * instead of throwing when `navigator.clipboard` is absent (non-secure
 * contexts, older browsers) or when the write is rejected.
 */
export async function tryWriteClipboard(text: string, scope: ScopeLike | undefined = defaultScope()): Promise<boolean> {
  const clipboard = scope?.navigator?.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function getBarcodeDetectorConstructor(scope: ScopeLike | undefined = defaultScope()): BarcodeDetectorConstructor | null {
  const ctor = scope?.BarcodeDetector;
  return typeof ctor === "function" ? (ctor as BarcodeDetectorConstructor) : null;
}

export interface QrScanSupport {
  image: boolean;
  camera: boolean;
}

/** Reports which local QR scan paths this browser can run. */
export function detectQrScanSupport(scope: ScopeLike | undefined = defaultScope()): QrScanSupport {
  const hasDetector = getBarcodeDetectorConstructor(scope) !== null;
  return {
    image: hasDetector && typeof scope?.createImageBitmap === "function",
    camera: hasDetector && typeof scope?.navigator?.mediaDevices?.getUserMedia === "function",
  };
}
