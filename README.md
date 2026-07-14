# Pulp Web

Pulp Web is a batch image converter and optimizer. It accepts JPEG, PNG, WebP,
AVIF, TIFF, GIF, HEIC/HEIF, and BMP inputs and can produce JPEG, PNG, WebP,
AVIF, or TIFF output.

Image conversion runs locally in a Web Worker through WebAssembly/libvips. This
keeps photos on the user's device and avoids serverless request and response
payload limits. The `/api/process` route remains as a compatibility fallback
for browsers that cannot run the local processor.

## Development

Install dependencies and start the development server through portless:

```bash
bun install
portless
```

Open the stable URL printed by portless (normally
`https://pulp-web.localhost`).

## Checks

```bash
bun test
bun run lint
bun run build
```

The prebuilt wasm-vips browser runtime and its license notices live in
`public/wasm-vips`. When upgrading `wasm-vips`, refresh those files from the
matching package version.
