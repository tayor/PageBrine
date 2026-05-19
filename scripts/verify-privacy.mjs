import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

const forbidden = [
  /google-analytics/i,
  /googletagmanager/i,
  /mixpanel/i,
  /segment\.com/i,
  /sentry\.io/i,
  /posthog/i,
  /\bfetch\s*\(\s*["'`]https?:\/\//i,
  /\bXMLHttpRequest\b/i,
  /\bimportScripts\s*\(\s*["'`]https?:\/\//i,
  /<script[^>]+src=["'`]https?:\/\//i,
  /<link[^>]+href=["'`]https?:\/\//i,
  /@import\s+(?:url\()?["'`]https?:\/\//i,
  /\beval\s*\(/,
  /new Function\s*\(/
];

const files = await collect("dist");
for (const file of files) {
  if (!/\.(js|html|json|css)$/.test(file)) continue;
  const text = await readFile(file, "utf8");
  for (const pattern of forbidden) {
    assert(!pattern.test(text), `${file} contains forbidden remote/code pattern ${pattern}`);
  }
}

console.log("Privacy verification passed: no remote API, remote script, telemetry, or dynamic code patterns in extension build.");

async function collect(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const out = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await collect(path)));
    else out.push(path);
  }
  return out;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
