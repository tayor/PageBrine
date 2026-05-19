import { describe, expect, it } from "vitest";
import {
  addCollection,
  addSavedSearch,
  buildCapturePayload,
  emptyIndex,
  encryptCapturePayload,
  exportZipFromIndex,
  importPageBrineIndex,
  groupByUrl,
  removeDocumentsFromIndex,
  searchIndex,
  writeCaptureToDownloads,
  updateDocument
} from "../src/shared/archive";
import { sampleIndex } from "../src/shared/sampleData";
import { readZipEntries } from "../src/shared/zip";

describe("archive index", () => {
  it("searches title, domain, text, tags, and notes locally", () => {
    const index = sampleIndex();
    expect(searchIndex(index, "mozilla")).toHaveLength(2);
    expect(searchIndex(index, "privacy")).toHaveLength(2);
    expect(searchIndex(index, "", "github.com")).toHaveLength(1);
  });

  it("groups captures by normalized URL", () => {
    const index = sampleIndex();
    const base = index.documents.find((doc) => doc.domain === "github.com") || index.documents[0];
    const duplicate = { ...base, captureId: "duplicate", capturedAt: "2026-05-14T00:00:00.000Z" };
    expect(groupByUrl([...index.documents, duplicate]).find((group) => group.normalizedUrl === duplicate.normalizedUrl)?.captures).toHaveLength(2);
  });

  it("updates organization metadata", () => {
    let index = emptyIndex();
    index = addCollection(index, "Legal Research");
    index = addSavedSearch(index, { name: "Privacy", query: "privacy", domain: "", from: "", to: "" });
    expect(index.collections[0].id).toBe("legal-research");
    expect(index.savedSearches[0].query).toBe("privacy");
    const sample = sampleIndex();
    const updated = updateDocument(sample, sample.documents[0].captureId, { tags: ["saved"], notes: "note", favorite: true });
    expect(updated.documents[0].favorite).toBe(true);
    expect(updated.documents[0].tags).toEqual(["saved"]);
  });

  it("removes selected captures from the index without changing collections", () => {
    const source = sampleIndex();
    const removed = removeDocumentsFromIndex(source, [source.documents[0].captureId, source.documents[1].captureId]);
    expect(removed.documents).toHaveLength(source.documents.length - 2);
    expect(removed.documents.some((doc) => doc.captureId === source.documents[0].captureId)).toBe(false);
    expect(removed.collections).toEqual(source.collections);
  });

  it("can prepare encrypted capture files without plaintext content paths", async () => {
    const payload = await buildCapturePayload({
      screenshotDataUrl: "data:image/png;base64,AA==",
      screenshotMode: "visible",
      page: {
        url: "https://example.com",
        canonicalUrl: "https://example.com",
        title: "Example",
        language: "en",
        visibleText: "secret text",
        article: { title: "Example", byline: "", excerpt: "", textContent: "secret text", length: 11, siteName: "Example" },
        sanitizedDom: "<html><body>secret</body></html>",
        assets: [],
        viewport: { width: 100, height: 100, devicePixelRatio: 1 }
      }
    });
    const encrypted = await encryptCapturePayload(payload, "passphrase");
    expect(encrypted.metadata.encrypted).toBe(true);
    expect(encrypted.metadata.files.contentText).toBe("content.txt.enc");
    expect(encrypted.encryptedFiles?.["content.txt.enc"]).toContain("ciphertext");
  });

  it("uses data URLs for download fallback files", async () => {
    const store = new Map<string, unknown>();
    const download = vi.fn().mockResolvedValue(1);
    vi.stubGlobal("chrome", {
      downloads: { download },
      storage: {
        local: {
          get: vi.fn(async (key: string) => ({ [key]: store.get(key) })),
          set: vi.fn(async (values: Record<string, unknown>) => {
            for (const [key, value] of Object.entries(values)) store.set(key, value);
          })
        }
      }
    });
    const payload = await buildCapturePayload({
      screenshotDataUrl: "data:image/png;base64,AA==",
      screenshotMode: "visible",
      page: {
        url: "https://example.com/download-fallback",
        canonicalUrl: "https://example.com/download-fallback",
        title: "Download Fallback",
        language: "en",
        visibleText: "fallback text",
        article: { title: "Download Fallback", byline: "", excerpt: "", textContent: "fallback text", length: 13, siteName: "Example" },
        sanitizedDom: "<html><body>fallback</body></html>",
        assets: [],
        viewport: { width: 100, height: 100, devicePixelRatio: 1 }
      }
    });
    await writeCaptureToDownloads(payload, "PageBrine Test");
    expect(download).toHaveBeenCalled();
    const firstArg = download.mock.calls[0][0];
    expect(firstArg.url).toMatch(/^data:/);
    vi.unstubAllGlobals();
  });

  it("imports a PageBrine ZIP search index without a server", async () => {
    const source = sampleIndex();
    const zip = await exportZipFromIndex(source, [source.documents[0].captureId]);
    const file = new File([zip], "pagebrine-export.zip", { type: "application/zip" });
    const result = await importPageBrineIndex(file, emptyIndex());
    expect(result.report.importedCaptures).toBe(1);
    expect(result.report.sourceType).toBe("pagebrine-zip");
    expect(result.index.documents[0].captureId).toBe(source.documents[0].captureId);
  });

  it("does not write fake capture files for index-only exports", async () => {
    const source = sampleIndex();
    const zip = await exportZipFromIndex(source, [source.documents[0].captureId]);
    const entries = await readZipEntries(zip);
    const decoder = new TextDecoder();
    const manifestEntry = entries.find((entry) => entry.path === "pagebrine-export-manifest.json");
    expect(manifestEntry).toBeDefined();
    const manifest = JSON.parse(decoder.decode(manifestEntry!.data)) as { includesCaptureFiles: boolean };
    expect(entries.some((entry) => entry.path.startsWith("captures/"))).toBe(false);
    expect(manifest.includesCaptureFiles).toBe(false);
  });

  it("skips malformed imported capture records", async () => {
    const file = new File(
      [
        JSON.stringify({
          documents: [
            { captureId: "ok", capturedAt: "2026-05-15T00:00:00.000Z", url: "https://example.com", title: "Example" },
            { captureId: "", url: "https://bad.example" }
          ],
          collections: [],
          savedSearches: [],
          updatedAt: "2026-05-15T00:00:00.000Z"
        })
      ],
      "index.json",
      { type: "application/json" }
    );
    const result = await importPageBrineIndex(file, emptyIndex());
    expect(result.index.documents).toHaveLength(1);
    expect(result.index.documents[0].folderPath).toBe("captures/imported/ok");
    expect(result.report.warnings).toContain("Skipped malformed capture records during import.");
  });
});
