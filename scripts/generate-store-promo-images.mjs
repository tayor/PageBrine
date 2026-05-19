import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";

const outDir = resolve("chrome-store/assets");
await mkdir(outDir, { recursive: true });

const urls = {
  icon: await assetUrl("src/icons/icon128.png"),
  popup: await assetUrl("chrome-store/assets/screenshots/01-popup-1280x800.png"),
  library: await assetUrl("chrome-store/assets/screenshots/02-library-1280x800.png"),
  compare: await assetUrl("chrome-store/assets/screenshots/04-compare-1280x800.png")
};

const browser = await chromium.launch({ headless: true });

try {
  await render(440, 280, smallPromo(), resolve(outDir, "promo-small-440x280.png"));
  await render(1400, 560, marqueePromo(), resolve(outDir, "promo-marquee-1400x560.png"));
} finally {
  await browser.close();
}

async function assetUrl(path) {
  const file = await readFile(resolve(path));
  const ext = extname(path).toLowerCase();
  const mime = ext === ".svg" ? "image/svg+xml" : "image/png";
  return `data:${mime};base64,${file.toString("base64")}`;
}

async function render(width, height, body, outPath) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(documentShell(width, height, body), { waitUntil: "networkidle" });
  await page.evaluate(() => Promise.all(Array.from(document.images, (img) => img.decode().catch(() => {}))));
  await page.screenshot({ path: outPath, fullPage: false });
  await page.close();
}

function documentShell(width, height, body) {
  return `
<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    * { box-sizing: border-box; }
    html, body {
      width: ${width}px;
      height: ${height}px;
      margin: 0;
      overflow: hidden;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      color: #0b2239;
      background: #f6fafc;
    }
    .asset {
      position: relative;
      width: ${width}px;
      height: ${height}px;
      overflow: hidden;
      background:
        linear-gradient(135deg, rgba(255,255,255,0.96) 0%, rgba(244,250,253,0.96) 44%, rgba(232,244,249,0.98) 100%),
        #f6fafc;
    }
    .asset::before {
      content: "";
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(rgba(9, 60, 92, 0.05) 1px, transparent 1px),
        linear-gradient(90deg, rgba(9, 60, 92, 0.05) 1px, transparent 1px);
      background-size: 36px 36px;
      opacity: 0.48;
    }
    .brand {
      position: relative;
      display: flex;
      align-items: center;
      gap: 13px;
      font-weight: 850;
      letter-spacing: 0;
      color: #0a3764;
    }
    .brand img {
      display: block;
      width: 48px;
      height: 48px;
      border-radius: 12px;
      box-shadow: 0 12px 34px rgba(14, 61, 96, 0.18);
    }
    .pill {
      display: inline-flex;
      align-items: center;
      width: max-content;
      border: 1px solid rgba(18, 113, 178, 0.18);
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.86);
      color: #1271b2;
      font-weight: 800;
      box-shadow: 0 10px 28px rgba(10, 55, 100, 0.08);
    }
    .frame {
      position: absolute;
      overflow: hidden;
      border: 1px solid rgba(126, 151, 170, 0.34);
      background: #ffffff;
      box-shadow: 0 24px 64px rgba(13, 49, 79, 0.22);
    }
    .frame img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    ${smallCss()}
    ${marqueeCss()}
  </style>
</head>
<body>${body}</body>
</html>`;
}

function smallCss() {
  return `
    .small {
      padding: 24px 26px;
    }
    .small .brand {
      font-size: 27px;
      line-height: 1;
    }
    .small .brand img {
      width: 38px;
      height: 38px;
      border-radius: 10px;
    }
    .small h1 {
      position: relative;
      width: 205px;
      margin: 22px 0 0;
      font-size: 31px;
      line-height: 1.04;
      letter-spacing: 0;
      color: #081f34;
    }
    .small .sub {
      position: relative;
      width: 178px;
      margin-top: 11px;
      color: #496073;
      font-size: 13px;
      line-height: 1.38;
      font-weight: 650;
    }
    .small .pill {
      position: absolute;
      left: 26px;
      bottom: 24px;
      padding: 8px 12px;
      font-size: 12px;
      gap: 7px;
    }
    .small .pill::before {
      content: "";
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #18a058;
    }
    .small .popup-shot {
      right: 22px;
      top: 34px;
      width: 188px;
      height: 211px;
      border-radius: 18px;
    }
  `;
}

function marqueeCss() {
  return `
    .marquee {
      padding: 48px 56px;
    }
    .marquee .brand {
      font-size: 40px;
      line-height: 1;
    }
    .marquee h1 {
      position: relative;
      width: 455px;
      margin: 58px 0 0;
      font-size: 64px;
      line-height: 0.98;
      letter-spacing: 0;
      color: #081f34;
    }
    .marquee .sub {
      position: relative;
      width: 395px;
      margin-top: 24px;
      color: #42586c;
      font-size: 21px;
      line-height: 1.35;
      font-weight: 650;
    }
    .marquee .badges {
      position: absolute;
      left: 56px;
      bottom: 48px;
      display: flex;
      gap: 12px;
    }
    .marquee .pill {
      padding: 12px 16px;
      font-size: 14px;
    }
    .marquee .library-shot {
      right: -52px;
      top: 44px;
      width: 822px;
      height: 472px;
      border-radius: 24px;
    }
    .marquee .library-shot img {
      object-position: 36% 50%;
    }
    .marquee .compare-shot {
      right: 452px;
      bottom: 38px;
      width: 342px;
      height: 214px;
      border-radius: 22px;
    }
    .marquee .compare-shot img {
      object-position: 50% 46%;
    }
    .marquee .popup-mini {
      right: 54px;
      top: 76px;
      width: 236px;
      height: 256px;
      border-radius: 22px;
    }
  `;
}

function smallPromo() {
  return `
    <main class="asset small">
      <div class="brand"><img src="${urls.icon}" alt="">PageBrine</div>
      <h1>Private local web archive</h1>
      <div class="sub">Save searchable page snapshots on your own device.</div>
      <div class="pill">Local only</div>
      <div class="frame popup-shot"><img src="${urls.popup}" alt=""></div>
    </main>
  `;
}

function marqueePromo() {
  return `
    <main class="asset marquee">
      <div class="brand"><img src="${urls.icon}" alt="">PageBrine</div>
      <h1>Private local web archive</h1>
      <div class="sub">Capture webpages, search your archive, and compare saved versions on your own device.</div>
      <div class="badges">
        <div class="pill">Save pages</div>
        <div class="pill">Search archive</div>
        <div class="pill">Compare versions</div>
      </div>
      <div class="frame library-shot"><img src="${urls.library}" alt=""></div>
      <div class="frame compare-shot"><img src="${urls.compare}" alt=""></div>
      <div class="frame popup-mini"><img src="${urls.popup}" alt=""></div>
    </main>
  `;
}
