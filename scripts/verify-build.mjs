import { readFile, stat } from "node:fs/promises";
import { spawn } from "node:child_process";

const requiredFiles = [
  "dist/manifest.json",
  "dist/popup.html",
  "dist/library.html",
  "dist/settings.html",
  "dist/sidepanel.html",
  "dist/assets/background.js",
  "dist/assets/content.js",
  "dist/assets/popup.js",
  "dist/assets/library.js",
  "dist/assets/settings.js",
  "dist/assets/sidepanel.js",
  "dist/icons/icon16.png",
  "dist/icons/icon32.png",
  "dist/icons/icon48.png",
  "dist/icons/icon96.png",
  "dist/icons/icon128.png",
  "release/pagebrine-extension.zip"
];

for (const file of requiredFiles) {
  await stat(file);
}

const manifest = JSON.parse(await readFile("dist/manifest.json", "utf8"));
assert(manifest.manifest_version === 3, "manifest must be MV3");
assert(manifest.name === "PageBrine", "manifest name mismatch");
assert(manifest.action.default_popup === "popup.html", "popup path mismatch");
assert(manifest.options_page === "settings.html", "settings page mismatch");
assert(manifest.side_panel.default_path === "sidepanel.html", "side panel path mismatch");
assert(manifest.background.service_worker === "assets/background.js", "background worker path mismatch");
assert(Array.isArray(manifest.permissions), "permissions missing");
assert(manifest.permissions.includes("activeTab"), "activeTab permission missing");
assert(manifest.permissions.includes("scripting"), "scripting permission missing");
assert(manifest.permissions.includes("storage"), "storage permission missing");
assert(manifest.permissions.includes("downloads"), "downloads permission missing");
assert(!manifest.permissions.includes("tabs"), "tabs permission should not be requested");
assert(JSON.stringify(manifest.host_permissions) === "[]", "host permissions should be empty by default");
assert(!manifest.optional_host_permissions, "unused optional host permissions should not be requested");

const popup = await readFile("dist/popup.html", "utf8");
const library = await readFile("dist/library.html", "utf8");
const settings = await readFile("dist/settings.html", "utf8");
const sidepanel = await readFile("dist/sidepanel.html", "utf8");
const contentScript = await readFile("dist/assets/content.js", "utf8");
const builtFiles = await run("find", ["dist", "-type", "f"]);

for (const [name, html, ids] of [
  ["popup", popup, ["savePageButton", "openArchiveButton", "currentHistoryButton", "settingsButton", "folderCard"]],
  ["library", library, ["archiveSearch", "captureList", "domainFilter", "exportButton", "viewRoot"]],
  ["settings", settings, ["chooseFolderButton", "privacyStatus", "screenshotMode", "rebuildIndexButton", "encryptionMode"]],
  ["sidepanel", sidepanel, ["sidepanelSaveButton", "sidepanelOpenArchive"]]
]) {
  for (const id of ids) assert(html.includes(`id="${id}"`), `${name} missing #${id}`);
  assert(/\/assets\/.+\.js/.test(html), `${name} missing built script reference`);
}

assert(!/^\s*import\s|\bimport\{/.test(contentScript), "content script must be a classic script without imports");
assert(!contentScript.includes("from\"./"), "content script must not depend on chunk imports");
assert(!builtFiles.includes("sampleData"), "runtime package must not include sample data chunks");
for (const mockString of ["openai.com", "mozilla.org", "html.spec.whatwg.org", "demo=store", "5/13/2026, 6:42:00 PM"]) {
  assert(!popup.includes(mockString), `popup contains mock string: ${mockString}`);
  assert(!library.includes(mockString), `library contains mock string: ${mockString}`);
  assert(!settings.includes(mockString), `settings contains mock string: ${mockString}`);
}

const zipList = await run("unzip", ["-l", "release/pagebrine-extension.zip"]);
for (const file of ["manifest.json", "popup.html", "library.html", "settings.html", "sidepanel.html", "assets/background.js", "assets/content.js"]) {
  assert(zipList.includes(file), `package missing ${file}`);
}

console.log("Build verification passed.");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve(stdout) : reject(new Error(stderr || `${command} exited ${code}`))));
  });
}
