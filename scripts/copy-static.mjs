import { cp, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";

const staticCopies = [
  ["manifest.json", "dist/manifest.json"],
  ["src/icons", "dist/icons"]
];

for (const [from, to] of staticCopies) {
  await stat(from);
  await mkdir(to.split("/").slice(0, -1).join("/") || ".", { recursive: true });
  await cp(from, to, { recursive: true });
}

for (const name of ["popup", "library", "settings", "sidepanel"]) {
  await rename(`dist/src/${name}.html`, `dist/${name}.html`).catch(async () => undefined);
  const htmlPath = `dist/${name}.html`;
  const html = await readFile(htmlPath, "utf8");
  await writeFile(htmlPath, html.replaceAll("../assets/", "./assets/"), "utf8");
}
await rm("dist/src", { recursive: true, force: true });
await rm("dist/icons/logo-source.png", { force: true });
await rm("dist/icons/logo.png", { force: true });

console.log("Copied static extension files.");
