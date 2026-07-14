// Type shims for image-decoder packages that ship no TypeScript definitions.

declare module "heic-decode" {
  interface HeicDecodeResult {
    width: number;
    height: number;
    /** Decoded pixels in RGBA order, already display-oriented by libheif. */
    data: Uint8ClampedArray;
  }
  function decode(input: { buffer: Buffer | Uint8Array | ArrayBuffer }): Promise<HeicDecodeResult>;
  export default decode;
}

declare module "bmp-js" {
  interface BmpDecodeResult {
    width: number;
    height: number;
    /** 4 bytes per pixel in ABGR order. */
    data: Buffer;
  }
  export function decode(buffer: Buffer): BmpDecodeResult;
  const _default: { decode: typeof decode };
  export default _default;
}
