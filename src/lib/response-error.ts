const PAYLOAD_TOO_LARGE = /request entity too large|payload too large|function_payload_too_large/i;

function statusFallback(response: Response): string {
  const status = [response.status, response.statusText].filter(Boolean).join(" ");
  return status ? `Processing failed (${status}).` : "Processing failed.";
}

/** Parse API, proxy, and hosting-platform errors without assuming JSON. */
export async function getResponseError(response: Response): Promise<string> {
  let message = "";
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";

  try {
    if (contentType.includes("application/json")) {
      const body = (await response.json()) as { error?: unknown; message?: unknown };
      const candidate = body.error ?? body.message;
      if (typeof candidate === "string") message = candidate;
    } else {
      message = (await response.text()).trim();
    }
  } catch {
    // A malformed error body should never hide the useful HTTP status below.
  }

  if (response.status === 413 || PAYLOAD_TOO_LARGE.test(message)) {
    return "This image is too large for server processing. Try a browser that supports local processing.";
  }

  // Avoid rendering an entire proxy HTML error document inside a card/toast.
  if (contentType.includes("text/html")) message = "";
  return message || statusFallback(response);
}
