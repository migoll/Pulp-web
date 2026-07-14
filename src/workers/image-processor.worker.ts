/// <reference lib="webworker" />

import { processWithVips } from "@/lib/vips-processor";
import { isHeic } from "@/lib/heic";
import type { ProcessingSettings } from "@/types";
import type VipsFactory from "wasm-vips";
import decodeHeic from "heic-decode";

declare const Vips: typeof VipsFactory;

interface ProcessRequest {
  id: string;
  input: ArrayBuffer;
  settings: ProcessingSettings;
}

interface ProcessSuccess {
  id: string;
  ok: true;
  data: ArrayBuffer;
  width: number;
  height: number;
  processingTimeMs: number;
  contentType: string;
}

interface ProcessFailure {
  id: string;
  ok: false;
  error: string;
  unavailable?: boolean;
}

// Keep the codec runtime as a static classic-worker asset. Bundling it makes
// Next recursively transform wasm-vips' own pthread workers, which is both
// slow and invalidates the relative URLs used for its WASM modules.
importScripts("/wasm-vips/vips.js");

const vipsConfig: NonNullable<Parameters<typeof VipsFactory>[0]> & {
  INITIAL_MEMORY: number;
} = {
  // One shared WASM heap is used by libvips and its pthread workers. 512 MiB
  // leaves enough headroom for high-resolution photos without reserving the
  // library's 1 GiB browser default.
  INITIAL_MEMORY: 512 * 1024 * 1024,
  // JXL and SVG are not accepted inputs, so avoid downloading their plugins.
  dynamicLibraries: ["vips-heif.wasm"],
  locateFile: (file) => `/wasm-vips/${file}`,
  mainScriptUrlOrBlob: "/wasm-vips/vips.js",
};

const vipsPromise = Vips(vipsConfig);

self.onmessage = async ({ data: request }: MessageEvent<ProcessRequest>) => {
  let vips: Awaited<typeof vipsPromise>;

  try {
    vips = await vipsPromise;
  } catch (error) {
    const response: ProcessFailure = {
      id: request.id,
      ok: false,
      unavailable: true,
      error:
        error instanceof Error
          ? error.message
          : "Local image processing is unavailable in this browser.",
    };
    self.postMessage(response);
    return;
  }

  try {
    vips.concurrency(1);
    const input = new Uint8Array(request.input);
    let source: Parameters<typeof processWithVips>[1] = input;
    if (isHeic(input)) {
      let decoded: Awaited<ReturnType<typeof decodeHeic>>;
      try {
        decoded = await decodeHeic({ buffer: input });
      } catch (error) {
        throw new Error(
          "Couldn't decode this HEIC/HEIF image — it may be an unsupported variant or corrupted.",
          { cause: error instanceof Error ? error : undefined }
        );
      }
      source = {
        ...decoded,
        data: new Uint8Array(decoded.data.buffer, decoded.data.byteOffset, decoded.data.byteLength),
        channels: 4,
      };
    }
    const result = processWithVips(vips, source, request.settings);
    const transferable = result.data.slice().buffer;
    const response: ProcessSuccess = {
      id: request.id,
      ok: true,
      data: transferable,
      width: result.width,
      height: result.height,
      processingTimeMs: result.processingTimeMs,
      contentType: result.contentType,
    };

    self.postMessage(response, { transfer: [transferable] });
  } catch (error) {
    const response: ProcessFailure = {
      id: request.id,
      ok: false,
      error: error instanceof Error ? error.message : "Image processing failed.",
    };
    self.postMessage(response);
  }
};

export {};
