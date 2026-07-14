import type VipsFactory from "wasm-vips";
import type { OutputFormat, ProcessingSettings } from "@/types";

type Vips = Awaited<ReturnType<typeof VipsFactory>>;
type VipsImage = ReturnType<Vips["Image"]["newFromBuffer"]>;

export interface ProcessedImage {
  data: Uint8Array;
  width: number;
  height: number;
  processingTimeMs: number;
  contentType: string;
}

export interface RawImageInput {
  data: Uint8Array;
  width: number;
  height: number;
  channels: 3 | 4;
}

const CONTENT_TYPES: Record<OutputFormat, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  tiff: "image/tiff",
};

function encode(image: VipsImage, format: OutputFormat, quality: number): Uint8Array {
  switch (format) {
    case "jpeg":
      return image.jpegsaveBuffer({
        Q: quality,
        interlace: true,
        optimize_coding: true,
        keep: "none",
      });
    case "png":
      return image.pngsaveBuffer({
        Q: quality,
        palette: true,
        compression: 9,
        effort: 7,
        keep: "none",
      });
    case "webp":
      return image.webpsaveBuffer({
        Q: quality,
        effort: 4,
        keep: "none",
      });
    case "avif":
      return image.heifsaveBuffer({
        Q: quality,
        compression: "av1",
        effort: 4,
        keep: "none",
      });
    case "tiff":
      return image.tiffsaveBuffer({
        Q: quality,
        compression: "lzw",
        keep: "none",
      });
  }
}

function friendlyMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);

  if (/unsupported image format|no known loader|not a known file format/i.test(message)) {
    return "Unsupported or unrecognized image format. Supported types: JPEG, PNG, WebP, AVIF, TIFF, GIF, HEIC, and BMP.";
  }
  if (/heif|heic|hevc|compression format has not been built|unsupported.*codec/i.test(message)) {
    return "Couldn't decode this HEIC/HEIF image — it may be an unsupported variant or corrupted.";
  }
  if (/corrupt|bad seek|premature|truncated|invalid input|too small|not a/i.test(message)) {
    return "This image appears to be corrupted or incomplete and couldn't be processed.";
  }
  if (/memory|allocation|too large|maximum/i.test(message)) {
    return "This image is too large to process safely in this browser.";
  }

  return message || "Image processing failed.";
}

/**
 * Run the complete conversion in WebAssembly. Keeping the original and result
 * in the browser avoids serverless request/response payload limits and means
 * users' photos never need to leave their device.
 */
export function processWithVips(
  vips: Vips,
  input: Uint8Array | RawImageInput,
  settings: ProcessingSettings
): ProcessedImage {
  const startTime = performance.now();
  const images: VipsImage[] = [];

  try {
    if (!Number.isFinite(settings.quality) || settings.quality < 1 || settings.quality > 100) {
      throw new Error("Quality must be 1-100.");
    }

    const source =
      input instanceof Uint8Array
        ? vips.Image.newFromBuffer(input)
        : vips.Image.newFromMemory(
            input.data,
            input.width,
            input.height,
            input.channels,
            vips.BandFormat.uchar
          );
    images.push(source);

    const oriented = source.autorot();
    images.push(oriented);

    let output = oriented;
    const widthScale = settings.maxWidth ? settings.maxWidth / oriented.width : 1;
    const heightScale = settings.maxHeight ? settings.maxHeight / oriented.height : 1;
    const scale = Math.min(1, widthScale, heightScale);

    if (scale < 1) {
      output = oriented.resize(scale);
      images.push(output);
    }

    const data = encode(output, settings.format, settings.quality);

    return {
      data,
      width: output.width,
      height: output.height,
      processingTimeMs: Math.round(performance.now() - startTime),
      contentType: CONTENT_TYPES[settings.format],
    };
  } catch (error) {
    throw new Error(friendlyMessage(error), {
      cause: error instanceof Error ? error : undefined,
    });
  } finally {
    // Each operation returns a handle. Delete each unique handle in reverse
    // order so repeated batch conversions do not retain WASM-side memory.
    for (const image of [...new Set(images)].reverse()) {
      if (!image.isDeleted()) image.delete();
    }
  }
}
