export function normalizeUrl(input: string): string {
  try {
    const url = new URL(input);
    url.hash = "";
    const removableParams = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "fbclid",
      "gclid",
      "mc_cid",
      "mc_eid"
    ];
    for (const param of removableParams) url.searchParams.delete(param);
    if (url.pathname !== "/" && url.pathname.endsWith("/")) url.pathname = url.pathname.slice(0, -1);
    url.hostname = url.hostname.toLowerCase();
    return url.toString();
  } catch {
    return input.trim();
  }
}

export function domainFromUrl(input: string): string {
  try {
    return new URL(input).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "unknown";
  }
}

export function safePathSegment(input: string): string {
  return input
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96) || "page";
}

export function createCaptureId(now = new Date(), random = crypto.getRandomValues(new Uint32Array(2))): string {
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const suffix = Array.from(random, (part) => part.toString(36).padStart(6, "0")).join("");
  return `${stamp}_${suffix}`;
}

export function captureFolderParts(domain: string, capturedAt: string, captureId: string): string[] {
  const date = new Date(capturedAt);
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return ["captures", safePathSegment(domain), year, month, captureId];
}
