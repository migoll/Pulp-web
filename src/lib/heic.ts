const HEIC_BRANDS = new Set(["mif1", "msf1", "heic", "heix", "hevc", "hevx"]);

function brandAt(input: Uint8Array, offset: number): string {
  return String.fromCharCode(...input.subarray(offset, offset + 4));
}

/** Identify HEVC-based HEIF while leaving AV1-based AVIF to libvips. */
export function isHeic(input: Uint8Array): boolean {
  if (input.length < 12 || brandAt(input, 4) !== "ftyp") return false;

  const majorBrand = brandAt(input, 8).replace("\0", " ").trim();
  const brandLimit = Math.min(input.length, 64);

  for (let offset = 8; offset + 4 <= brandLimit; offset += 4) {
    const brand = brandAt(input, offset);
    if (brand === "avif" || brand === "avis") return false;
  }

  return HEIC_BRANDS.has(majorBrand);
}
