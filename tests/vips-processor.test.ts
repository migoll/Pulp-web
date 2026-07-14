import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import VipsFactory from "wasm-vips";
import decodeHeic from "heic-decode";
import { processWithVips } from "@/lib/vips-processor";
import { isHeic } from "@/lib/heic";
import type { OutputFormat } from "@/types";

type Vips = Awaited<ReturnType<typeof VipsFactory>>;

let vips: Vips;

beforeAll(async () => {
  vips = await VipsFactory({ dynamicLibraries: ["vips-heif.wasm"] });
  vips.concurrency(1);
});

afterAll(() => {
  vips.shutdown();
});

describe("processWithVips", () => {
  test("processes an input larger than the serverless payload limit", async () => {
    const pixels = randomBytes(2600 * 1800 * 3);
    const input = await sharp(pixels, {
      raw: { width: 2600, height: 1800, channels: 3 },
    })
      .jpeg({ quality: 100 })
      .toBuffer();

    expect(input.byteLength).toBeGreaterThan(4.5 * 1024 * 1024);

    const result = processWithVips(vips, input, {
      format: "jpeg",
      quality: 75,
      maxWidth: 800,
      maxHeight: 800,
      preset: "Custom",
    });

    expect(result.width).toBe(800);
    expect(result.height).toBe(554);
    expect(result.data.byteLength).toBeGreaterThan(0);
    expect(result.contentType).toBe("image/jpeg");
  });

  test("writes every format exposed by the UI", async () => {
    const input = await sharp({
      create: {
        width: 64,
        height: 48,
        channels: 3,
        background: { r: 40, g: 120, b: 220 },
      },
    })
      .png()
      .toBuffer();

    const formats: OutputFormat[] = ["jpeg", "png", "webp", "avif", "tiff"];

    for (const format of formats) {
      const result = processWithVips(vips, input, {
        format,
        quality: 75,
        preset: "Custom",
      });
      const metadata = await sharp(result.data).metadata();

      expect(metadata.width).toBe(64);
      expect(metadata.height).toBe(48);
      expect(result.data.byteLength).toBeGreaterThan(0);
    }
  });

  test("applies EXIF orientation before reporting dimensions", async () => {
    const input = await sharp({
      create: {
        width: 80,
        height: 40,
        channels: 3,
        background: { r: 220, g: 80, b: 40 },
      },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();

    const result = processWithVips(vips, input, {
      format: "webp",
      quality: 80,
      preset: "Custom",
    });

    expect(result.width).toBe(40);
    expect(result.height).toBe(80);
  });

  test("accepts decoded HEIC pixels without routing AVIF through the HEVC decoder", async () => {
    const heic = new Uint8Array(
      await Bun.file(new URL("./fixtures/example.heic", import.meta.url)).arrayBuffer()
    );
    const decoded = await decodeHeic({ buffer: heic });
    const result = processWithVips(
      vips,
      {
        ...decoded,
        data: new Uint8Array(decoded.data.buffer, decoded.data.byteOffset, decoded.data.byteLength),
        channels: 4,
      },
      { format: "jpeg", quality: 80, preset: "Custom" }
    );

    expect(isHeic(heic)).toBe(true);
    expect(result.width).toBe(decoded.width);
    expect(result.height).toBe(decoded.height);
    expect(result.data.byteLength).toBeGreaterThan(0);

    const avifHeader = new TextEncoder().encode("\0\0\0\u001cftypavif\0\0\0\0avifmif1");
    expect(isHeic(avifHeader)).toBe(false);
  });
});
