import { stat } from "node:fs/promises";

const required = [
  "chrome-store/README.md",
  "chrome-store/listing.md",
  "chrome-store/data-usage.md",
  "chrome-store/permissions-justification.md",
  "chrome-store/privacy-policy.md",
  "chrome-store/review-notes.md",
  "chrome-store/submission-checklist.md",
  "chrome-store/assets/promo-small-440x280.png",
  "chrome-store/assets/promo-marquee-1400x560.png",
  "chrome-store/assets/screenshots/01-popup-1280x800.png",
  "chrome-store/assets/screenshots/02-library-1280x800.png",
  "chrome-store/assets/screenshots/03-detail-1280x800.png",
  "chrome-store/assets/screenshots/04-compare-1280x800.png",
  "chrome-store/assets/screenshots/05-settings-1280x800.png",
  "site/index.html",
  "site/privacy.html",
  "site/support.html",
  "site/styles.css",
  "site/icon128.png"
];

for (const file of required) {
  await stat(file);
}

console.log("Asset verification passed.");
