import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// Local comparison only. The optional conversion is outside the distribution.
// Never resolve a user-supplied path or accept artwork on this endpoint.
export async function GET(request: Request) {
  const path = process.env.ONYX_PRIVATE_U2NETP;
  if (
    path &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.get("host") ?? "") &&
    request.headers.get("sec-fetch-site") !== "cross-site"
  ) {
    const bytes = await readFile(path).catch(() => null);
    if (
      bytes &&
      createHash("sha256").update(bytes).digest("hex") ===
        "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8"
    )
      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "application/octet-stream",
          "Cache-Control": "private, no-store",
          "Cross-Origin-Resource-Policy": "same-origin",
        },
      });
  }
  return new Response(null, { status: 404 });
}
