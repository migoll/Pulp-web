import type { ProcessingSettings } from "@/types";

interface WorkerSuccess {
  id: string;
  ok: true;
  data: ArrayBuffer;
  width: number;
  height: number;
  processingTimeMs: number;
  contentType: string;
}

interface WorkerFailure {
  id: string;
  ok: false;
  error: string;
  unavailable?: boolean;
}

type WorkerResponse = WorkerSuccess | WorkerFailure;

interface PendingRequest {
  resolve: (result: BrowserProcessResult) => void;
  reject: (error: Error) => void;
  cleanup: () => void;
}

export interface BrowserProcessResult {
  blob: Blob;
  width: number;
  height: number;
  processingTimeMs: number;
}

let worker: Worker | null = null;
const pending = new Map<string, PendingRequest>();
const WORKER_TIMEOUT_MS = 60_000;

export function getWasmBaseUrl(pageUrl = globalThis.location.href): string {
  return new URL("/wasm-vips/", pageUrl).href;
}

export class LocalProcessorUnavailableError extends Error {
  constructor(message = "Local image processing is unavailable in this browser.") {
    super(message);
    this.name = "LocalProcessorUnavailableError";
  }
}

function terminateWorker(error: Error) {
  worker?.terminate();
  worker = null;

  for (const request of pending.values()) {
    request.cleanup();
    request.reject(error);
  }
  pending.clear();
}

function getWorker(): Worker {
  if (worker) return worker;

  worker = new Worker(new URL("../workers/image-processor.worker.ts", import.meta.url), {
    name: "pulp-image-processor",
  });

  worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
    const request = pending.get(data.id);
    if (!request) return;

    pending.delete(data.id);
    request.cleanup();

    if (!data.ok) {
      request.reject(
        data.unavailable ? new LocalProcessorUnavailableError(data.error) : new Error(data.error)
      );
      return;
    }

    request.resolve({
      blob: new Blob([data.data], { type: data.contentType }),
      width: data.width,
      height: data.height,
      processingTimeMs: data.processingTimeMs,
    });
  };

  worker.onerror = (event) => {
    terminateWorker(
      new LocalProcessorUnavailableError(
        event.message || "The local image processor stopped unexpectedly."
      )
    );
  };

  worker.onmessageerror = () => {
    terminateWorker(
      new LocalProcessorUnavailableError(
        "The local image processor returned an unreadable result."
      )
    );
  };

  return worker;
}

export async function processImageInBrowser(
  file: File,
  settings: ProcessingSettings,
  signal: AbortSignal
): Promise<BrowserProcessResult> {
  if (signal.aborted) throw new DOMException("Processing cancelled", "AbortError");
  if (!globalThis.crossOriginIsolated || typeof SharedArrayBuffer === "undefined") {
    throw new LocalProcessorUnavailableError();
  }

  const input = await file.arrayBuffer();
  if (signal.aborted) throw new DOMException("Processing cancelled", "AbortError");

  const id = crypto.randomUUID();
  const imageWorker = getWorker();
  const wasmBaseUrl = getWasmBaseUrl();

  return new Promise<BrowserProcessResult>((resolve, reject) => {
    const onAbort = () => {
      // All jobs in a batch share an AbortSignal. Terminating the singleton
      // immediately stops expensive work when a batch is cleared/restarted.
      terminateWorker(new DOMException("Processing cancelled", "AbortError"));
    };

    const timeoutId = globalThis.setTimeout(() => {
      terminateWorker(
        new LocalProcessorUnavailableError(
          "The local image processor took too long to start."
        )
      );
    }, WORKER_TIMEOUT_MS);

    signal.addEventListener("abort", onAbort, { once: true });
    pending.set(id, {
      resolve,
      reject,
      cleanup: () => {
        globalThis.clearTimeout(timeoutId);
        signal.removeEventListener("abort", onAbort);
      },
    });

    imageWorker.postMessage({ id, input, settings, wasmBaseUrl }, [input]);
  });
}
