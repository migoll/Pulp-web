import { describe, expect, test } from "bun:test";
import { getWasmBaseUrl } from "@/lib/browser-image-processor";

describe("getWasmBaseUrl", () => {
  test("creates an absolute same-origin URL for Turbopack blob workers", () => {
    expect(getWasmBaseUrl("https://pulp-web.vercel.app/tools?source=upload")).toBe(
      "https://pulp-web.vercel.app/wasm-vips/"
    );
  });

  test("does not inherit a page pathname", () => {
    expect(getWasmBaseUrl("https://preview.example.com/nested/page")).toBe(
      "https://preview.example.com/wasm-vips/"
    );
  });
});
