import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("extension page smoke checks", () => {
  it("keeps required interactive IDs in source HTML", () => {
    const popup = readFileSync("src/popup.html", "utf8");
    const library = readFileSync("src/library.html", "utf8");
    const settings = readFileSync("src/settings.html", "utf8");
    for (const id of ["savePageButton", "openArchiveButton", "currentHistoryButton", "settingsButton", "folderCard"]) {
      expect(popup).toContain(`id="${id}"`);
    }
    for (const id of ["archiveSearch", "captureList", "domainFilter", "exportButton", "viewRoot"]) {
      expect(library).toContain(`id="${id}"`);
    }
    for (const id of ["chooseFolderButton", "privacyStatus", "screenshotMode", "rebuildIndexButton", "encryptionMode", "sessionPassphrase"]) {
      expect(settings).toContain(`id="${id}"`);
    }
  });

  it("documents the local-only privacy promise", () => {
    const listing = readFileSync("chrome-store/listing.md", "utf8");
    const privacy = readFileSync("site/privacy.html", "utf8");
    expect(listing).toContain("No analytics");
    expect(listing).toContain("No external API calls");
    expect(privacy).toContain("does not upload");
  });
});
