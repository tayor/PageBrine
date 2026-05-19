const dangerousTags = new Set(["script", "iframe", "object", "embed", "link", "meta"]);
const safeUrlAttrs = new Set(["href", "src"]);

export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const element of Array.from(doc.querySelectorAll("*"))) {
    const tag = element.tagName.toLowerCase();
    if (dangerousTags.has(tag)) {
      element.remove();
      continue;
    }
    for (const attr of Array.from(element.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim();
      if (name.startsWith("on") || name === "style") element.removeAttribute(attr.name);
      if (safeUrlAttrs.has(name) && unsafeUrl(value)) element.removeAttribute(attr.name);
      if (name === "srcset" && unsafeSrcset(value)) element.removeAttribute(attr.name);
    }
  }
  return `<!doctype html>\n${doc.documentElement.outerHTML}`;
}

function unsafeUrl(value: string): boolean {
  const compact = value.replace(/[\u0000-\u001f\u007f\s]+/g, "").toLowerCase();
  if (!compact) return false;
  if (/^(javascript|vbscript|data|blob|filesystem):/.test(compact)) return true;
  try {
    const parsed = new URL(value, "https://pagebrine.local");
    return ["javascript:", "vbscript:", "data:", "blob:", "filesystem:"].includes(parsed.protocol);
  } catch {
    return true;
  }
}

function unsafeSrcset(value: string): boolean {
  return value.split(",").some((candidate) => unsafeUrl(candidate.trim().split(/\s+/)[0] ?? ""));
}

export function textSnippet(text: string, query = "", max = 180): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!query) return cleaned.slice(0, max);
  const index = cleaned.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return cleaned.slice(0, max);
  const start = Math.max(0, index - 60);
  return `${start > 0 ? "..." : ""}${cleaned.slice(start, start + max)}${start + max < cleaned.length ? "..." : ""}`;
}
