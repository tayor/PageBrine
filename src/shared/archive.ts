import { base64ToBytes, bytesToBase64, decryptText, deriveArchiveKey, encryptText, randomSalt, sha256Hex } from "./crypto";
import { createZip, readZipEntries, type ZipEntry, type ZipReadEntry } from "./zip";
import { captureFolderParts, createCaptureId, domainFromUrl, normalizeUrl } from "./url";
import { textSnippet } from "./sanitize";
import type {
  ArchiveIndex,
  ArchiveManifest,
  AssetManifest,
  CaptureMetadata,
  CapturePayload,
  Collection,
  ExtractedPagePayload,
  ImportReport,
  SavedSearch,
  ScreenshotMode,
  SearchDocument
} from "./types";
import { defaultEncryption } from "./settings";

export const INDEX_CACHE_KEY = "pagebrine-index-cache";
const VERSION = "0.1.0";

export function emptyIndex(): ArchiveIndex {
  return { documents: [], collections: [], savedSearches: [], updatedAt: new Date().toISOString() };
}

export async function loadCachedIndex(): Promise<ArchiveIndex> {
  const data = await chrome.storage.local.get(INDEX_CACHE_KEY);
  return data[INDEX_CACHE_KEY] || emptyIndex();
}

export async function saveCachedIndex(index: ArchiveIndex): Promise<void> {
  await chrome.storage.local.set({ [INDEX_CACHE_KEY]: index });
}

export async function buildCapturePayload(params: {
  page: ExtractedPagePayload;
  screenshotDataUrl: string;
  screenshotMode: ScreenshotMode;
}): Promise<CapturePayload> {
  const capturedAt = new Date().toISOString();
  const normalizedUrl = normalizeUrl(params.page.canonicalUrl || params.page.url);
  const domain = domainFromUrl(normalizedUrl);
  const captureId = createCaptureId(new Date(capturedAt));
  const screenshotBlob = dataUrlToBlob(params.screenshotDataUrl);
  const metadata: CaptureMetadata = {
    schemaVersion: "1.0",
    captureId,
    capturedAt,
    url: params.page.url,
    normalizedUrl,
    canonicalUrl: params.page.canonicalUrl || params.page.url,
    domain,
    title: params.page.title || normalizedUrl,
    language: params.page.language || "unknown",
    captureStatus: "complete",
    captureWarnings: params.screenshotMode === "full-page-beta" ? ["Full-page screenshot is beta; visible viewport is guaranteed."] : [],
    browser: {
      name: "Chrome",
      extensionVersion: VERSION,
      userAgent: navigator.userAgent
    },
    viewport: params.page.viewport,
    files: {
      screenshot: "screenshot.png",
      thumbnail: "thumbnail.png",
      contentText: "content.txt",
      articleJson: "article.json",
      domHtml: "dom.html",
      assetsManifest: "assets-manifest.json",
      ocrText: "ocr.txt"
    },
    hashes: {
      contentSha256: await sha256Hex(params.page.visibleText),
      screenshotSha256: await sha256Hex(screenshotBlob),
      domSha256: await sha256Hex(params.page.sanitizedDom)
    },
    tags: [],
    notes: "",
    collectionIds: [],
    favorite: false,
    encrypted: false,
    encryption: defaultEncryption,
    ocr: { status: "not-needed", text: "" },
    screenshotMode: params.screenshotMode
  };
  const assetsManifest: AssetManifest = {
    schemaVersion: "1.0",
    captureId,
    generatedAt: capturedAt,
    references: params.page.assets
  };
  return {
    metadata,
    article: params.page.article,
    text: params.page.visibleText,
    domHtml: params.page.sanitizedDom,
    screenshotDataUrl: params.screenshotDataUrl,
    thumbnailDataUrl: params.screenshotDataUrl,
    assetsManifest
  };
}

export async function writeCapture(root: FileSystemDirectoryHandle, payload: CapturePayload): Promise<SearchDocument> {
  const parts = captureFolderParts(payload.metadata.domain, payload.metadata.capturedAt, payload.metadata.captureId);
  const dir = await getOrCreateDirectory(root, parts);
  await writeJson(dir, "metadata.json", payload.metadata);
  if (payload.encryptedFiles) {
    for (const [name, encrypted] of Object.entries(payload.encryptedFiles)) await writeText(dir, name, encrypted);
  } else {
    await writeEmbeddedAssets(dir, payload.assetsManifest);
    await writeText(dir, payload.metadata.files.contentText, payload.text);
    await writeJson(dir, payload.metadata.files.articleJson, payload.article);
    await writeText(dir, payload.metadata.files.domHtml, payload.domHtml);
    await writeJson(dir, payload.metadata.files.assetsManifest, payload.assetsManifest);
    if (payload.metadata.ocr?.text) await writeText(dir, payload.metadata.files.ocrText || "ocr.txt", payload.metadata.ocr.text);
  }
  await writeBlob(dir, "screenshot.png", dataUrlToBlob(payload.screenshotDataUrl));
  await writeBlob(dir, "thumbnail.png", dataUrlToBlob(payload.thumbnailDataUrl));
  if (payload.encryptedFiles) {
    await writeEmbeddedAssets(dir, payload.assetsManifest);
    await writeJson(dir, payload.metadata.files.assetsManifest, payload.assetsManifest);
  }

  const doc = toSearchDocument(payload.metadata, payload.text, parts.join("/"));
  const index = await loadCachedIndex();
  const next = {
    ...index,
    documents: [doc, ...index.documents.filter((item) => item.captureId !== doc.captureId)],
    updatedAt: new Date().toISOString()
  };
  await saveIndex(root, next);
  await writeManifest(root, next.documents.length);
  return doc;
}

export async function writeCaptureToDownloads(payload: CapturePayload, archiveFolder = "PageBrine Archive"): Promise<SearchDocument> {
  const parts = captureFolderParts(payload.metadata.domain, payload.metadata.capturedAt, payload.metadata.captureId);
  const folderPath = parts.join("/");
  const entries = buildCaptureDownloadEntries(payload, folderPath);
  const doc = toSearchDocument(payload.metadata, payload.text, folderPath);
  const index = await loadCachedIndex();
  const next = {
    ...index,
    documents: [doc, ...index.documents.filter((item) => item.captureId !== doc.captureId)],
    updatedAt: new Date().toISOString()
  };
  await saveCachedIndex(next);
  entries.push(
    { path: "index/search-index.json", blob: jsonBlob(next) },
    { path: "index/url-index.json", blob: jsonBlob(groupByUrl(next.documents)) },
    { path: "pagebrine-manifest.json", blob: jsonBlob(buildManifest(next.documents.length)) }
  );
  for (const entry of entries) await downloadArchiveFile(`${archiveFolder}/${entry.path}`, entry.blob);
  return doc;
}

export async function encryptCapturePayload(payload: CapturePayload, passphrase: string): Promise<CapturePayload> {
  const salt = randomSalt();
  const key = await deriveArchiveKey(passphrase, salt);
  const files = {
    "content.txt.enc": await encryptText(payload.text, key),
    "article.json.enc": await encryptText(JSON.stringify(payload.article, null, 2), key),
    "dom.html.enc": await encryptText(payload.domHtml, key),
    "ocr.txt.enc": await encryptText(payload.metadata.ocr?.text || "", key)
  };
  payload.metadata.encrypted = true;
  payload.metadata.encryption = {
    enabled: true,
    algorithm: "AES-GCM",
    kdf: "PBKDF2",
    salt: bytesToBase64(salt),
    iterations: 210000
  };
  payload.metadata.files.contentText = "content.txt.enc";
  payload.metadata.files.articleJson = "article.json.enc";
  payload.metadata.files.domHtml = "dom.html.enc";
  payload.metadata.files.ocrText = "ocr.txt.enc";
  payload.encryptedFiles = Object.fromEntries(Object.entries(files).map(([name, encrypted]) => [name, JSON.stringify(encrypted, null, 2)]));
  return payload;
}

export async function decryptCaptureFile(encryptedJson: string, passphrase: string, metadata: CaptureMetadata): Promise<string> {
  if (!metadata.encryption?.salt) throw new Error("Capture has no encryption salt.");
  const key = await deriveArchiveKey(passphrase, base64ToBytes(metadata.encryption.salt));
  return decryptText(JSON.parse(encryptedJson) as { iv: string; ciphertext: string }, key);
}

export async function saveIndex(root: FileSystemDirectoryHandle, index: ArchiveIndex): Promise<void> {
  await saveCachedIndex(index);
  const indexDir = await getOrCreateDirectory(root, ["index"]);
  await writeJson(indexDir, "search-index.json", index);
  await writeJson(indexDir, "url-index.json", groupByUrl(index.documents));
}

export async function writeManifest(root: FileSystemDirectoryHandle, captureCount: number): Promise<void> {
  await writeJson(root, "pagebrine-manifest.json", buildManifest(captureCount));
}

export async function rebuildIndex(root: FileSystemDirectoryHandle): Promise<ArchiveIndex> {
  const documents: SearchDocument[] = [];
  await walk(root, async (path, handle) => {
    if (handle.kind !== "file" || !path.endsWith("/metadata.json")) return;
    const file = await (handle as FileSystemFileHandle).getFile();
    const metadata = JSON.parse(await file.text()) as CaptureMetadata;
    const contentPath = path.replace(/metadata\.json$/, "content.txt");
    const text = await readFileByPath(root, contentPath).catch(() => "");
    documents.push(toSearchDocument(metadata, text, path.replace(/\/metadata\.json$/, "")));
  });
  const index = { ...emptyIndex(), documents: documents.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)) };
  await saveIndex(root, index);
  await writeManifest(root, index.documents.length);
  return index;
}

export function searchIndex(index: ArchiveIndex, query: string, domain = "", from = "", to = ""): SearchDocument[] {
  const q = query.trim().toLowerCase();
  return index.documents
    .filter((doc) => !domain || doc.domain === domain)
    .filter((doc) => !from || doc.capturedAt >= from)
    .filter((doc) => !to || doc.capturedAt <= to)
    .filter((doc) => {
      if (!q) return true;
      return [doc.title, doc.url, doc.domain, doc.text, doc.tags.join(" "), doc.notes].some((value) => value.toLowerCase().includes(q));
    })
    .map((doc) => ({ ...doc, snippet: textSnippet(`${doc.title} ${doc.text} ${doc.notes}`, q) }))
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}

export function groupByUrl(documents: SearchDocument[]) {
  const groups = new Map<string, SearchDocument[]>();
  for (const doc of documents) {
    groups.set(doc.normalizedUrl, [...(groups.get(doc.normalizedUrl) || []), doc]);
  }
  return Array.from(groups.entries()).map(([normalizedUrl, captures]) => ({
    normalizedUrl,
    title: captures[0]?.title || normalizedUrl,
    domain: captures[0]?.domain || "unknown",
    captures: captures.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))
  }));
}

export async function exportZipFromIndex(index: ArchiveIndex, captureIds?: string[]): Promise<Blob> {
  const selected = captureIds?.length ? index.documents.filter((doc) => captureIds.includes(doc.captureId)) : index.documents;
  return createZip(buildExportBaseEntries(index, selected, false));
}

export async function exportZipFromArchive(root: FileSystemDirectoryHandle, index: ArchiveIndex, captureIds?: string[]): Promise<Blob> {
  const selected = captureIds?.length ? index.documents.filter((doc) => captureIds.includes(doc.captureId)) : index.documents;
  const entries = buildExportBaseEntries(index, selected, true);
  const seen = new Set(entries.map((entry) => entry.path));
  for (const doc of selected) {
    const archivedFiles = await readFilesUnderPath(root, doc.folderPath).catch(() => []);
    if (archivedFiles.length) {
      for (const entry of archivedFiles) {
        if (!seen.has(entry.path)) {
          entries.push(entry);
          seen.add(entry.path);
        }
      }
    } else {
      entries.push({ path: `${doc.folderPath}/metadata.json`, data: JSON.stringify(doc, null, 2) });
      entries.push({ path: `${doc.folderPath}/content.txt`, data: doc.text });
    }
  }
  return createZip(entries);
}

export async function importPageBrineIndex(file: File, existing: ArchiveIndex, root?: FileSystemDirectoryHandle): Promise<{ index: ArchiveIndex; report: ImportReport }> {
  const warnings: string[] = [];
  let imported: SearchDocument[] = [];
  let importedIndex: ArchiveIndex | null = null;
  let sourceType: ImportReport["sourceType"] = "unknown";
  let zipEntries: ZipReadEntry[] = [];

  try {
    if (file.name.toLowerCase().endsWith(".zip") || file.type === "application/zip") {
      zipEntries = await readZipEntries(file);
      importedIndex = readIndexFromZip(zipEntries);
      sourceType = "pagebrine-zip";
      if (!importedIndex) {
        imported = readMetadataDocumentsFromZip(zipEntries);
        warnings.push("ZIP did not include index/search-index.json; rebuilt a metadata-only index from capture folders.");
      }
    } else {
      const parsed = JSON.parse(await blobToText(file)) as ArchiveIndex;
      importedIndex = Array.isArray(parsed.documents) ? parsed : null;
      sourceType = importedIndex ? "pagebrine-zip" : "unknown";
    }
  } catch (error) {
    warnings.push(error instanceof Error ? error.message : "Selected file could not be imported.");
  }

  const rawImported = importedIndex?.documents || imported;
  imported = rawImported.map(normalizeSearchDocument).filter((doc): doc is SearchDocument => Boolean(doc));
  if (imported.length !== rawImported.length) warnings.push("Skipped malformed capture records during import.");
  const beforeCount = existing.documents.length;
  const mergedDocuments = new Map(existing.documents.map((doc) => [doc.captureId, doc]));
  for (const doc of imported) mergedDocuments.set(doc.captureId, doc);
  const collections = mergeById(existing.collections, importedIndex?.collections || []);
  const savedSearches = mergeById(existing.savedSearches, importedIndex?.savedSearches || []);
  const index = {
    ...existing,
    documents: Array.from(mergedDocuments.values()).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)),
    collections,
    savedSearches,
    updatedAt: new Date().toISOString()
  };

  if (root && zipEntries.length) {
    const captureEntries = zipEntries.filter((entry) => entry.path.startsWith("captures/") && pathIsSafe(entry.path));
    for (const entry of captureEntries) await writeFileByPath(root, entry.path, entry.data);
    if (!captureEntries.length && imported.length) warnings.push("Imported search index, but the ZIP had no capture files to restore.");
    await saveIndex(root, index);
    await writeManifest(root, index.documents.length);
  } else if (zipEntries.length && imported.length) {
    warnings.push("Imported search index only. Select an archive folder to restore capture files from ZIP imports.");
  }

  return {
    index,
    report: {
      importedAt: new Date().toISOString(),
      sourceType,
      importedCaptures: imported.length,
      skippedCaptures: Math.max(0, imported.length - (index.documents.length - beforeCount)),
      warnings
    }
  };
}

export function updateDocument(index: ArchiveIndex, captureId: string, patch: Partial<Pick<SearchDocument, "tags" | "notes" | "collectionIds" | "favorite">>): ArchiveIndex {
  return {
    ...index,
    documents: index.documents.map((doc) => (doc.captureId === captureId ? { ...doc, ...patch } : doc)),
    updatedAt: new Date().toISOString()
  };
}

export function removeDocumentsFromIndex(index: ArchiveIndex, captureIds: string[]): ArchiveIndex {
  const selected = new Set(captureIds);
  if (!selected.size) return index;
  return {
    ...index,
    documents: index.documents.filter((doc) => !selected.has(doc.captureId)),
    updatedAt: new Date().toISOString()
  };
}

export async function deleteCapturesFromArchive(
  root: FileSystemDirectoryHandle,
  index: ArchiveIndex,
  captureIds: string[]
): Promise<{ index: ArchiveIndex; deletedFiles: number; failedFileDeletes: number }> {
  const selected = new Set(captureIds);
  const docs = index.documents.filter((doc) => selected.has(doc.captureId));
  let deletedFiles = 0;
  let failedFileDeletes = 0;

  for (const doc of docs) {
    try {
      await removeDirectoryByPath(root, doc.folderPath);
      deletedFiles += 1;
    } catch {
      failedFileDeletes += 1;
    }
  }

  const next = removeDocumentsFromIndex(index, captureIds);
  await saveIndex(root, next);
  await writeManifest(root, next.documents.length);
  return { index: next, deletedFiles, failedFileDeletes };
}

export async function updateCaptureMetadataFile(root: FileSystemDirectoryHandle, doc: SearchDocument): Promise<void> {
  const metadataPath = `${doc.folderPath}/metadata.json`;
  const metadata = JSON.parse(await readFileByPath(root, metadataPath)) as CaptureMetadata;
  metadata.tags = doc.tags;
  metadata.notes = doc.notes;
  metadata.collectionIds = doc.collectionIds;
  metadata.favorite = doc.favorite;
  await writeFileByPath(root, metadataPath, new TextEncoder().encode(`${JSON.stringify(metadata, null, 2)}\n`));
}

export function addCollection(index: ArchiveIndex, name: string): ArchiveIndex {
  const collection: Collection = { id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name, createdAt: new Date().toISOString() };
  return { ...index, collections: [...index.collections.filter((item) => item.id !== collection.id), collection], updatedAt: new Date().toISOString() };
}

export function addSavedSearch(index: ArchiveIndex, search: Omit<SavedSearch, "id">): ArchiveIndex {
  const saved: SavedSearch = { ...search, id: `${Date.now().toString(36)}-${search.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` };
  return { ...index, savedSearches: [...index.savedSearches, saved], updatedAt: new Date().toISOString() };
}

export function toSearchDocument(metadata: CaptureMetadata, text: string, folderPath: string): SearchDocument {
  return {
    captureId: metadata.captureId,
    capturedAt: metadata.capturedAt,
    url: metadata.url,
    normalizedUrl: metadata.normalizedUrl,
    canonicalUrl: metadata.canonicalUrl,
    domain: metadata.domain,
    title: metadata.title,
    text: metadata.encrypted ? "" : text,
    snippet: metadata.encrypted ? "Encrypted capture. Unlock with the session passphrase to read content." : textSnippet(text),
    tags: metadata.tags,
    notes: metadata.notes,
    collectionIds: metadata.collectionIds,
    favorite: metadata.favorite,
    status: metadata.captureStatus,
    screenshotPath: `${folderPath}/${metadata.files.screenshot}`,
    folderPath,
    warnings: metadata.captureWarnings
  };
}

function buildExportBaseEntries(index: ArchiveIndex, selected: SearchDocument[], includesCaptureFiles: boolean): ZipEntry[] {
  return [
    {
      path: "pagebrine-export-manifest.json",
      data: JSON.stringify(
        {
          schemaVersion: "1.0",
          exportedAt: new Date().toISOString(),
          captureCount: selected.length,
          includesCaptureFiles,
          captureIds: selected.map((doc) => doc.captureId)
        },
        null,
        2
      )
    },
    { path: "index/search-index.json", data: JSON.stringify({ ...index, documents: selected }, null, 2) }
  ];
}

function buildManifest(captureCount: number): ArchiveManifest {
  return {
    schemaVersion: "1.0",
    archiveName: "PageBrine Archive",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    extensionVersion: VERSION,
    captureCount,
    indexVersion: "1.0",
    encryption: defaultEncryption
  };
}

function buildCaptureDownloadEntries(payload: CapturePayload, folderPath: string): Array<{ path: string; blob: Blob }> {
  const entries: Array<{ path: string; blob: Blob }> = [
    { path: `${folderPath}/metadata.json`, blob: jsonBlob(payload.metadata) }
  ];
  if (payload.encryptedFiles) {
    for (const [name, encrypted] of Object.entries(payload.encryptedFiles)) entries.push({ path: `${folderPath}/${name}`, blob: textBlob(encrypted) });
  } else {
    entries.push(
      { path: `${folderPath}/${payload.metadata.files.contentText}`, blob: textBlob(payload.text) },
      { path: `${folderPath}/${payload.metadata.files.articleJson}`, blob: jsonBlob(payload.article) },
      { path: `${folderPath}/${payload.metadata.files.domHtml}`, blob: textBlob(payload.domHtml) }
    );
    if (payload.metadata.ocr?.text) entries.push({ path: `${folderPath}/${payload.metadata.files.ocrText || "ocr.txt"}`, blob: textBlob(payload.metadata.ocr.text) });
  }
  for (const asset of payload.assetsManifest.references.filter((item) => item.status === "saved" && item.embeddedDataUrl && item.localPath)) {
    entries.push({ path: `${folderPath}/${asset.localPath}`, blob: dataUrlToBlob(asset.embeddedDataUrl || "") });
    delete asset.embeddedDataUrl;
  }
  entries.push({ path: `${folderPath}/${payload.metadata.files.assetsManifest}`, blob: jsonBlob(payload.assetsManifest) });
  entries.push(
    { path: `${folderPath}/screenshot.png`, blob: dataUrlToBlob(payload.screenshotDataUrl) },
    { path: `${folderPath}/thumbnail.png`, blob: dataUrlToBlob(payload.thumbnailDataUrl) }
  );
  return entries;
}

async function downloadArchiveFile(path: string, blob: Blob): Promise<void> {
  await chrome.downloads.download({
    url: await blobToDataUrl(blob),
    filename: path,
    conflictAction: "overwrite",
    saveAs: false
  });
}

function jsonBlob(value: unknown): Blob {
  return textBlob(`${JSON.stringify(value, null, 2)}\n`, "application/json;charset=utf-8");
}

function textBlob(value: string, type = "text/plain;charset=utf-8"): Blob {
  return new Blob([value], { type });
}

async function readFilesUnderPath(root: FileSystemDirectoryHandle, folderPath: string): Promise<ZipEntry[]> {
  if (!pathIsSafe(folderPath)) throw new Error("Unsafe archive path.");
  const dir = await getDirectoryByPath(root, folderPath);
  const entries: ZipEntry[] = [];
  await walk(dir, async (path, handle) => {
    if (handle.kind !== "file") return;
    const file = await (handle as FileSystemFileHandle).getFile();
    entries.push({ path: `${folderPath}/${path}`, data: new Uint8Array(await file.arrayBuffer()) });
  });
  return entries;
}

function readIndexFromZip(entries: ZipReadEntry[]): ArchiveIndex | null {
  const indexEntry = entries.find((entry) => entry.path === "index/search-index.json");
  if (!indexEntry) return null;
  const parsed = JSON.parse(decodeUtf8(indexEntry.data)) as ArchiveIndex;
  return Array.isArray(parsed.documents) ? parsed : null;
}

function readMetadataDocumentsFromZip(entries: ZipReadEntry[]): SearchDocument[] {
  const docs: SearchDocument[] = [];
  for (const entry of entries.filter((item) => item.path.startsWith("captures/") && item.path.endsWith("/metadata.json"))) {
    try {
      const metadata = JSON.parse(decodeUtf8(entry.data)) as CaptureMetadata;
      const folderPath = entry.path.replace(/\/metadata\.json$/, "");
      const contentPath = `${folderPath}/${metadata.files?.contentText || "content.txt"}`;
      const contentEntry = entries.find((item) => item.path === contentPath);
      const text = metadata.encrypted ? "" : contentEntry ? decodeUtf8(contentEntry.data) : "";
      docs.push(toSearchDocument(metadata, text, folderPath));
    } catch {
      // Ignore malformed capture metadata and continue importing valid entries.
    }
  }
  return docs;
}

function mergeById<T extends { id: string }>(current: T[], imported: T[]): T[] {
  const merged = new Map(current.map((item) => [item.id, item]));
  for (const item of imported) {
    if (typeof item.id === "string" && item.id) merged.set(item.id, item);
  }
  return Array.from(merged.values());
}

function normalizeSearchDocument(value: SearchDocument): SearchDocument | null {
  const record = value as Partial<SearchDocument>;
  const captureId = stringValue(record.captureId).trim();
  const capturedAt = stringValue(record.capturedAt).trim();
  const url = stringValue(record.url).trim();
  const title = stringValue(record.title).trim();
  if (!captureId || !capturedAt || !url || !title) return null;
  const normalizedUrl = stringValue(record.normalizedUrl).trim() || normalizeUrl(url);
  const domain = stringValue(record.domain).trim() || domainFromUrl(normalizedUrl);
  const folderPath = pathIsSafe(stringValue(record.folderPath)) ? stringValue(record.folderPath) : `captures/imported/${safeImportSegment(captureId)}`;
  const status = ["complete", "partial", "failed"].includes(stringValue(record.status)) ? record.status : "partial";
  return {
    captureId,
    capturedAt,
    url,
    normalizedUrl,
    canonicalUrl: stringValue(record.canonicalUrl).trim() || url,
    domain,
    title,
    text: stringValue(record.text),
    snippet: stringValue(record.snippet) || textSnippet(stringValue(record.text)),
    tags: stringArray(record.tags),
    notes: stringValue(record.notes),
    collectionIds: stringArray(record.collectionIds),
    favorite: record.favorite === true,
    status: status as SearchDocument["status"],
    screenshotPath: stringValue(record.screenshotPath).trim() || `${folderPath}/screenshot.png`,
    folderPath,
    warnings: stringArray(record.warnings)
  };
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function safeImportSegment(value: string): string {
  return value.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 96) || "capture";
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

async function blobToText(file: Blob): Promise<string> {
  if (typeof file.text === "function") return file.text();
  if (typeof FileReader !== "undefined") {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error || new Error("Unable to read file."));
      reader.onload = () => resolve(String(reader.result || ""));
      reader.readAsText(file);
    });
  }
  return new Response(file).text();
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blobToArrayBuffer(blob));
  let binary = "";
  const chunkSize = 32768;
  for (let i = 0; i < bytes.length; i += chunkSize) binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  return `data:${blob.type || "application/octet-stream"};base64,${btoa(binary)}`;
}

async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === "function") return blob.arrayBuffer();
  if (typeof FileReader !== "undefined") {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error || new Error("Unable to read blob."));
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(blob);
    });
  }
  return new Response(blob).arrayBuffer();
}

function pathIsSafe(path: string): boolean {
  const parts = path.split("/");
  return Boolean(path) && !path.startsWith("/") && !path.includes("\\") && parts.every((part) => part && part !== "." && part !== "..");
}

async function getOrCreateDirectory(root: FileSystemDirectoryHandle, parts: string[]): Promise<FileSystemDirectoryHandle> {
  let current = root;
  for (const part of parts) current = await current.getDirectoryHandle(part, { create: true });
  return current;
}

async function getDirectoryByPath(root: FileSystemDirectoryHandle, path: string): Promise<FileSystemDirectoryHandle> {
  let dir = root;
  for (const part of path.split("/")) dir = await dir.getDirectoryHandle(part);
  return dir;
}

async function removeDirectoryByPath(root: FileSystemDirectoryHandle, path: string): Promise<void> {
  if (!pathIsSafe(path)) throw new Error("Unsafe archive path.");
  const parts = path.split("/");
  const name = parts.pop();
  if (!name) throw new Error("Archive path is missing a directory name.");
  let dir = root;
  for (const part of parts) dir = await dir.getDirectoryHandle(part);
  await dir.removeEntry(name, { recursive: true });
}

async function writeJson(dir: FileSystemDirectoryHandle, name: string, value: unknown): Promise<void> {
  await writeText(dir, name, `${JSON.stringify(value, null, 2)}\n`);
}

async function writeText(dir: FileSystemDirectoryHandle, name: string, value: string): Promise<void> {
  await writeBlob(dir, name, new Blob([value], { type: "text/plain;charset=utf-8" }));
}

async function writeBlob(dir: FileSystemDirectoryHandle, name: string, blob: Blob): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => undefined);
    throw error;
  }
}

async function writeEmbeddedAssets(dir: FileSystemDirectoryHandle, manifest: AssetManifest): Promise<void> {
  const saved = manifest.references.filter((asset) => asset.status === "saved" && asset.embeddedDataUrl && asset.localPath);
  if (!saved.length) return;
  for (const asset of saved) {
    const parts = asset.localPath?.split("/") || [];
    const fileName = parts.pop();
    if (!fileName) continue;
    const assetDir = await getOrCreateDirectory(dir, parts);
    await writeBlob(assetDir, fileName, dataUrlToBlob(asset.embeddedDataUrl || ""));
    delete asset.embeddedDataUrl;
  }
}

async function walk(dir: FileSystemDirectoryHandle, visit: (path: string, handle: FileSystemHandle) => Promise<void>, prefix = ""): Promise<void> {
  for await (const [name, handle] of dir.entries()) {
    const path = prefix ? `${prefix}/${name}` : name;
    await visit(path, handle);
    if (handle.kind === "directory") await walk(handle as FileSystemDirectoryHandle, visit, path);
  }
}

async function readFileByPath(root: FileSystemDirectoryHandle, path: string): Promise<string> {
  const parts = path.split("/");
  const fileName = parts.pop();
  if (!fileName) return "";
  let dir = root;
  for (const part of parts) dir = await dir.getDirectoryHandle(part);
  const file = await (await dir.getFileHandle(fileName)).getFile();
  return file.text();
}

async function writeFileByPath(root: FileSystemDirectoryHandle, path: string, data: Uint8Array): Promise<void> {
  if (!pathIsSafe(path)) throw new Error("Unsafe ZIP entry path.");
  const parts = path.split("/");
  const fileName = parts.pop();
  if (!fileName) throw new Error("ZIP entry is missing a file name.");
  const dir = await getOrCreateDirectory(root, parts);
  const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  await writeBlob(dir, fileName, new Blob([buffer]));
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mime = header.match(/data:([^;]+)/)?.[1] || "application/octet-stream";
  const binary = atob(base64 || "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
