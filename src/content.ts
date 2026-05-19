type AssetReference = {
  type: "image" | "stylesheet" | "script" | "font" | "link" | "other";
  url: string;
  localPath?: string;
  fileName?: string;
  mimeType?: string;
  embeddedDataUrl?: string;
  status: "referenced" | "saved" | "blocked" | "failed";
  reason?: string;
};

async function extractPage() {
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href || location.href;
  const title = document.title || document.querySelector("h1")?.textContent?.trim() || location.href;
  const language = document.documentElement.lang || document.querySelector("html")?.getAttribute("xml:lang") || "unknown";
  const visibleText = extractVisibleText();
  const article = extractArticle(title, visibleText);
  const sanitizedDom = sanitizeHtml(document.documentElement.outerHTML);
  const assets = await collectAssets(await shouldEmbedLoadedImages());
  return {
    url: location.href,
    canonicalUrl: canonical,
    title,
    language,
    visibleText,
    article,
    sanitizedDom,
    assets,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight
    }
  };
}

function extractVisibleText(): string {
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const style = getComputedStyle(parent);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return NodeFilter.FILTER_REJECT;
      if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(parent.tagName)) return NodeFilter.FILTER_REJECT;
      return node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    }
  });
  const chunks: string[] = [];
  while (walker.nextNode()) chunks.push(walker.currentNode.textContent?.trim() || "");
  return chunks.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function extractArticle(title: string, visibleText: string) {
  const main = document.querySelector("article, main, [role='main']") || document.body;
  const excerpt =
    document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content ||
    document.querySelector<HTMLMetaElement>('meta[property="og:description"]')?.content ||
    visibleText.slice(0, 240);
  const byline =
    document.querySelector('[rel="author"], .author, [class*="byline"], [itemprop="author"]')?.textContent?.trim() || "";
  const siteName = document.querySelector<HTMLMetaElement>('meta[property="og:site_name"]')?.content || location.hostname;
  const textContent = (main?.textContent || visibleText).replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { title, byline, excerpt, textContent, length: textContent.length, siteName };
}

async function collectAssets(embedLoadedImages: boolean): Promise<AssetReference[]> {
  const refs: AssetReference[] = [];
  const add = (type: AssetReference["type"], value?: string | null) => {
    if (!value) return;
    try {
      refs.push({ type, url: new URL(value, location.href).toString(), status: "referenced" });
    } catch {
      refs.push({ type, url: value, status: "referenced" });
    }
  };
  document.querySelectorAll<HTMLImageElement>("img[src]").forEach((img) => add("image", img.currentSrc || img.src));
  if (embedLoadedImages) {
    for (const ref of refs.filter((item) => item.type === "image").slice(0, 25)) {
      const img = Array.from(document.images).find((candidate) => (candidate.currentSrc || candidate.src) === ref.url);
      if (!img || !img.complete || !img.naturalWidth) continue;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = Math.min(img.naturalWidth, 1600);
        canvas.height = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * canvas.width));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas unavailable.");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const embeddedDataUrl = canvas.toDataURL("image/png");
        ref.embeddedDataUrl = embeddedDataUrl;
        ref.mimeType = "image/png";
        ref.fileName = `image-${refs.indexOf(ref) + 1}.png`;
        ref.localPath = `assets/images/${ref.fileName}`;
        ref.status = "saved";
      } catch {
        ref.status = "blocked";
        ref.reason = "Browser blocked pixel access for this loaded image.";
      }
    }
  }
  document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"][href]').forEach((link) => add("stylesheet", link.href));
  document.querySelectorAll<HTMLScriptElement>("script[src]").forEach((script) => add("script", script.src));
  document.querySelectorAll<HTMLLinkElement>('link[rel~="preload"][as="font"][href], link[rel~="font"][href]').forEach((font) => add("font", font.href));
  document.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((link) => add("link", link.href));
  return refs.slice(0, 2000);
}

async function shouldEmbedLoadedImages(): Promise<boolean> {
  try {
    const data = await chrome.storage.local.get("pagebrine-settings");
    return data["pagebrine-settings"]?.assetCapture === "ask-per-origin";
  } catch {
    return false;
  }
}

function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const dangerous = new Set(["script", "iframe", "object", "embed", "link", "meta"]);
  for (const element of Array.from(doc.querySelectorAll("*"))) {
    const tag = element.tagName.toLowerCase();
    if (dangerous.has(tag)) {
      element.remove();
      continue;
    }
    for (const attr of Array.from(element.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim();
      if (name.startsWith("on") || name === "style") element.removeAttribute(attr.name);
      if (["href", "src"].includes(name) && unsafeUrl(value)) element.removeAttribute(attr.name);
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

extractPage();
