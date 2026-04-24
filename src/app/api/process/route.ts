import { NextRequest, NextResponse } from "next/server";
import { processImage } from "@/lib/sharp-processor";
import type { OutputFormat } from "@/types";

const VALID_FORMATS = new Set(["jpeg", "png", "webp", "avif", "tiff"]);

const CONTENT_TYPE_MAP: Record<OutputFormat, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  tiff: "image/tiff",
};

export async function POST(request: NextRequest) {
  const startTime = performance.now();

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const format = formData.get("format") as string;
    const quality = parseInt(formData.get("quality") as string, 10);
    const maxWidthStr = formData.get("maxWidth") as string | null;
    const maxHeightStr = formData.get("maxHeight") as string | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (!VALID_FORMATS.has(format)) {
      return NextResponse.json({ error: "Invalid format" }, { status: 400 });
    }

    if (isNaN(quality) || quality < 1 || quality > 100) {
      return NextResponse.json({ error: "Quality must be 1-100" }, { status: 400 });
    }

    const maxWidth = maxWidthStr ? parseInt(maxWidthStr, 10) : undefined;
    const maxHeight = maxHeightStr ? parseInt(maxHeightStr, 10) : undefined;

    const arrayBuffer = await file.arrayBuffer();
    const inputBuffer = Buffer.from(arrayBuffer);
    const originalSize = inputBuffer.length;

    const result = await processImage(inputBuffer, {
      format: format as OutputFormat,
      quality,
      maxWidth: maxWidth && maxWidth > 0 ? maxWidth : undefined,
      maxHeight: maxHeight && maxHeight > 0 ? maxHeight : undefined,
    });

    const processingTime = Math.round(performance.now() - startTime);

    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        "Content-Type": CONTENT_TYPE_MAP[format as OutputFormat],
        "X-Original-Size": originalSize.toString(),
        "X-Processed-Size": result.buffer.length.toString(),
        "X-Width": result.width.toString(),
        "X-Height": result.height.toString(),
        "X-Processing-Time-Ms": processingTime.toString(),
      },
    });
  } catch (error) {
    console.error("Processing error:", error);

    let message = error instanceof Error ? error.message : "Processing failed";

    // Detect missing HEIC/HEIF codec support in Sharp/libheif
    if (
      message.includes("heif") ||
      message.includes("heic") ||
      message.includes("compression format has not been built in")
    ) {
      message =
        "HEIC/HEIF support is not available. The server is missing the libheif codec plugin. " +
        "Try converting your HEIC files to JPEG or PNG using another tool first, then compress them here.";
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
