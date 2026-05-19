import { readFile } from "node:fs/promises";

const pkg = JSON.parse(await readFile("package.json", "utf8"));
const allowedDevDependencies = new Set(["@playwright/test", "@types/chrome", "@types/node", "jsdom", "typescript", "vite", "vitest"]);

assert(pkg.license === "Apache-2.0", "project license must be Apache-2.0");
assert(!pkg.dependencies || Object.keys(pkg.dependencies).length === 0, "extension must not have runtime npm dependencies");

const actual = Object.keys(pkg.devDependencies || {});
for (const dependency of actual) {
  assert(allowedDevDependencies.has(dependency), `unreviewed dev dependency: ${dependency}`);
}

const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
assert(lock.lockfileVersion >= 3, "package-lock must be modern and reproducible");
assert(lock.packages[""].license === "Apache-2.0", "package-lock root license mismatch");

console.log("Dependency verification passed: no runtime dependencies and dev tooling is allowlisted.");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
