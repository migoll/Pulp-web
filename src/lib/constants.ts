import type { OutputFormat } from "@/types";

export const SUPPORTED_IMAGE_TYPES: Record<string, string[]> = {
  "image/jpeg": [".jpeg", ".jpg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
  "image/avif": [".avif"],
  "image/tiff": [".tiff", ".tif"],
  "image/gif": [".gif"],
  "image/bmp": [".bmp"],
  // HEIC/HEIF often arrive with an empty MIME type, so the extensions below are
  // what actually let the file picker accept them.
  "image/heic": [".heic"],
  "image/heif": [".heif"],
};

export const FORMAT_OPTIONS: { value: OutputFormat; label: string }[] = [
  { value: "jpeg", label: "JPEG" },
  { value: "png", label: "PNG" },
  { value: "webp", label: "WebP" },
  { value: "avif", label: "AVIF" },
  { value: "tiff", label: "TIFF" },
];

export const FORMAT_QUALITY_DEFAULTS: Record<OutputFormat, number> = {
  jpeg: 80,
  png: 80,
  webp: 80,
  avif: 50,
  tiff: 80,
};

export const FORMAT_EXTENSIONS: Record<OutputFormat, string> = {
  jpeg: ".jpg",
  png: ".png",
  webp: ".webp",
  avif: ".avif",
  tiff: ".tiff",
};

export const MAX_CONCURRENT = 3;
