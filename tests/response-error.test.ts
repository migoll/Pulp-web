import { describe, expect, test } from "bun:test";
import { getResponseError } from "@/lib/response-error";

describe("getResponseError", () => {
  test("turns a plain-text 413 response into an actionable message", async () => {
    const response = new Response("Request Entity Too Large", {
      status: 413,
      headers: { "content-type": "text/plain" },
    });

    await expect(getResponseError(response)).resolves.toBe(
      "This image is too large for server processing. Try a browser that supports local processing."
    );
  });

  test("keeps structured API errors", async () => {
    const response = Response.json({ error: "The image is corrupted." }, { status: 500 });

    await expect(getResponseError(response)).resolves.toBe("The image is corrupted.");
  });

  test("falls back to status when JSON is malformed", async () => {
    const response = new Response("not json", {
      status: 502,
      statusText: "Bad Gateway",
      headers: { "content-type": "application/json" },
    });

    await expect(getResponseError(response)).resolves.toBe(
      "Processing failed (502 Bad Gateway)."
    );
  });

  test("does not expose an HTML proxy error page", async () => {
    const response = new Response("<html><body>Internal details</body></html>", {
      status: 503,
      statusText: "Service Unavailable",
      headers: { "content-type": "text/html" },
    });

    await expect(getResponseError(response)).resolves.toBe(
      "Processing failed (503 Service Unavailable)."
    );
  });
});
