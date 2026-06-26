import sharp from "sharp";
import decodeHeic from "heic-decode";
import bmp from "bmp-js";
import type { OutputFormat } from "@/types";

interface ProcessOptions {
  format: OutputFormat;
  quality: number;
  maxWidth?: number;
  maxHeight?: number;
}

interface ProcessResult {
  buffer: Buffer;
  width: number;
  height: number;
}

type SourceKind = "bmp" | "heif" | "native";

/**
 * Detect the real format from the file's magic bytes rather than trusting the
 * upload's extension or MIME type, both of which are unreliable for HEIC
 * (browsers often report an empty MIME type for it).
 *
 *  - "bmp"    -> sharp's prebuilt libvips has no BMP loader; decode it ourselves.
 *  - "heif"   -> HEVC-based HEIF (iPhone .heic). The prebuilt libvips ships no
 *               HEVC decoder, so sharp can't read these; decode via libheif (WASM).
 *               AVIF (also HEIF-based, but AV1) is left to sharp, which supports it.
 *  - "native" -> anything sharp can decode directly (JPEG/PNG/WebP/AVIF/TIFF/GIF/SVG).
 */
function sniffFormat(buffer: Buffer): SourceKind {
  if (buffer.length >= 2 && buffer[0] === 0x42 && buffer[1] === 0x4d) {
    return "bmp"; // "BM"
  }
  if (buffer.length >= 12 && buffer.toString("latin1", 4, 8) === "ftyp") {
    const brand = buffer.toString("latin1", 8, 12);
    if (brand === "avif" || brand === "avis") return "native"; // AV1 — sharp handles it
    return "heif"; // heic/heix/hevc/mif1/... — route to the WASM decoder
  }
  return "native";
}

/** Decode an HEVC-based HEIF/HEIC to a sharp pipeline via WASM libheif. */
async function heicSource(buffer: Buffer): Promise<sharp.Sharp> {
  const { width, height, data } = await decodeHeic({ buffer });
  return sharp(Buffer.from(data), { raw: { width, height, channels: 4 } });
}

/** Decode a BMP to a sharp pipeline. bmp-js returns ABGR with an unreliable
 *  alpha channel, so we reorder to RGB and treat the image as opaque. */
function bmpSource(buffer: Buffer): sharp.Sharp {
  let decoded;
  try {
    decoded = bmp.decode(buffer);
  } catch {
    throw new Error(
      "This BMP variant isn't supported. Try saving it as PNG or JPEG first."
    );
  }
  const { width, height, data } = decoded;
  const rgb = Buffer.allocUnsafe(width * height * 3);
  for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
    rgb[j] = data[i + 3]; // R
    rgb[j + 1] = data[i + 2]; // G
    rgb[j + 2] = data[i + 1]; // B
  }
  return sharp(rgb, { raw: { width, height, channels: 3 } });
}

async function runPipeline(
  source: sharp.Sharp,
  options: ProcessOptions
): Promise<ProcessResult> {
  // Auto-orient from EXIF before resizing. Without this, sharp strips the
  // orientation tag on output without rotating the pixels, so photos shot in
  // portrait/landscape come out sideways. No-op for raw (HEIC/BMP) input.
  let pipeline = source.rotate();

  if (options.maxWidth || options.maxHeight) {
    pipeline = pipeline.resize({
      width: options.maxWidth || undefined,
      height: options.maxHeight || undefined,
      fit: "inside",
      withoutEnlargement: true,
    });
  }

  switch (options.format) {
    case "jpeg":
      pipeline = pipeline.jpeg({
        quality: options.quality,
        progressive: true,
        mozjpeg: true,
      });
      break;
    case "png":
      pipeline = pipeline.png({
        quality: options.quality,
        palette: true,
        compressionLevel: 9,
      });
      break;
    case "webp":
      pipeline = pipeline.webp({
        quality: options.quality,
        effort: 4,
      });
      break;
    case "avif":
      pipeline = pipeline.avif({
        quality: options.quality,
        effort: 4,
      });
      break;
    case "tiff":
      pipeline = pipeline.tiff({
        quality: options.quality,
        compression: "lzw",
      });
      break;
  }

  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });

  return {
    buffer: data,
    width: info.width,
    height: info.height,
  };
}

function isHeifCodecError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /heif|compression format has not been built|loading plugin|unsupported.*codec/i.test(
    message
  );
}

/** Turn raw codec/libvips errors into something a user can act on. */
function friendlyMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/unsupported image format/i.test(message)) {
    return "Unsupported or unrecognized image format. Supported types: JPEG, PNG, WebP, AVIF, TIFF, GIF, HEIC, and BMP.";
  }
  if (isHeifCodecError(message)) {
    return "Couldn't decode this HEIC/HEIF image — it may be an unsupported variant or corrupted.";
  }
  if (/corrupt|bad seek|premature|truncated|invalid input|too small|not a/i.test(message)) {
    return "This image appears to be corrupted or incomplete and couldn't be processed.";
  }
  return message || "Image processing failed.";
}

export async function processImage(
  inputBuffer: Buffer,
  options: ProcessOptions
): Promise<ProcessResult> {
  const kind = sniffFormat(inputBuffer);

  try {
    if (kind === "bmp") {
      return await runPipeline(bmpSource(inputBuffer), options);
    }
    if (kind === "heif") {
      return await runPipeline(await heicSource(inputBuffer), options);
    }
    // Native sharp path for everything else.
    try {
      return await runPipeline(sharp(inputBuffer), options);
    } catch (error) {
      // A HEIC with a missing/odd brand can slip past the sniffer and land
      // here; if sharp failed on a HEIF codec, retry via the WASM decoder.
      if (isHeifCodecError(error)) {
        return await runPipeline(await heicSource(inputBuffer), options);
      }
      throw error;
    }
  } catch (error) {
    throw new Error(friendlyMessage(error), {
      cause: error instanceof Error ? error : undefined,
    });
  }
}
