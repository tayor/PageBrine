export type CaptureStatus = "complete" | "partial" | "failed";
export type ScreenshotMode = "visible" | "full-page-beta";

export interface BrowserSnapshot {
  name: string;
  extensionVersion: string;
  userAgent: string;
}

export interface ViewportSnapshot {
  width: number;
  height: number;
  devicePixelRatio: number;
  scrollWidth?: number;
  scrollHeight?: number;
}

export interface CaptureFiles {
  screenshot: string;
  thumbnail: string;
  contentText: string;
  articleJson: string;
  domHtml: string;
  assetsManifest: string;
  ocrText?: string;
}

export interface CaptureHashes {
  contentSha256: string;
  screenshotSha256: string;
  domSha256: string;
}

export interface CaptureMetadata {
  schemaVersion: "1.0";
  captureId: string;
  capturedAt: string;
  url: string;
  normalizedUrl: string;
  canonicalUrl: string;
  domain: string;
  title: string;
  language: string;
  captureStatus: CaptureStatus;
  captureWarnings: string[];
  browser: BrowserSnapshot;
  viewport: ViewportSnapshot;
  files: CaptureFiles;
  hashes: CaptureHashes;
  tags: string[];
  notes: string;
  collectionIds: string[];
  favorite: boolean;
  encrypted: boolean;
  encryption?: EncryptionConfig;
  ocr?: OcrResult;
  screenshotMode: ScreenshotMode;
}

export interface ArticleContent {
  title: string;
  byline: string;
  excerpt: string;
  textContent: string;
  length: number;
  siteName: string;
}

export interface AssetReference {
  type: "image" | "stylesheet" | "script" | "font" | "link" | "other";
  url: string;
  localPath?: string;
  fileName?: string;
  mimeType?: string;
  embeddedDataUrl?: string;
  status: "referenced" | "saved" | "blocked" | "failed";
  reason?: string;
}

export interface AssetManifest {
  schemaVersion: "1.0";
  captureId: string;
  generatedAt: string;
  references: AssetReference[];
}

export interface ArchiveManifest {
  schemaVersion: "1.0";
  archiveName: string;
  createdAt: string;
  updatedAt: string;
  extensionVersion: string;
  captureCount: number;
  indexVersion: string;
  encryption: EncryptionConfig;
}

export interface SearchDocument {
  captureId: string;
  capturedAt: string;
  url: string;
  normalizedUrl: string;
  canonicalUrl: string;
  domain: string;
  title: string;
  text: string;
  snippet: string;
  tags: string[];
  notes: string;
  collectionIds: string[];
  favorite: boolean;
  status: CaptureStatus;
  screenshotPath: string;
  folderPath: string;
  warnings: string[];
}

export interface UrlVersionGroup {
  normalizedUrl: string;
  title: string;
  domain: string;
  captures: SearchDocument[];
}

export interface DiffLine {
  type: "added" | "removed" | "unchanged" | "changed";
  oldLine?: string;
  newLine?: string;
  lineNumber?: number;
}

export interface DiffResult {
  addedLines: number;
  removedLines: number;
  changedWords: number;
  movedLines: number;
  lines: DiffLine[];
}

export interface Collection {
  id: string;
  name: string;
  createdAt: string;
}

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  domain: string;
  from: string;
  to: string;
}

export interface EncryptionConfig {
  enabled: boolean;
  algorithm: "none" | "AES-GCM";
  kdf: "none" | "PBKDF2";
  salt?: string;
  iterations?: number;
}

export interface OcrResult {
  status: "not-needed" | "available" | "unavailable" | "failed";
  text: string;
  warning?: string;
}

export interface ImportReport {
  importedAt: string;
  sourceType: "pagebrine-zip" | "singlefile-html" | "unknown";
  importedCaptures: number;
  skippedCaptures: number;
  warnings: string[];
}

export interface CapturePayload {
  metadata: CaptureMetadata;
  article: ArticleContent;
  text: string;
  domHtml: string;
  screenshotDataUrl: string;
  thumbnailDataUrl: string;
  assetsManifest: AssetManifest;
  encryptedFiles?: Record<string, string>;
}

export interface ExtractedPagePayload {
  url: string;
  canonicalUrl: string;
  title: string;
  language: string;
  visibleText: string;
  article: ArticleContent;
  sanitizedDom: string;
  assets: AssetReference[];
  viewport: ViewportSnapshot;
}

export interface SettingsState {
  screenshotMode: ScreenshotMode;
  assetCapture: "references-only" | "ask-per-origin";
  encryption: EncryptionConfig;
  ocrMode: "off" | "local-when-available";
  archiveFolderName: string;
  folderPermission: "unknown" | "granted" | "denied" | "prompt";
}

export interface CaptureRequest {
  tabId: number;
  windowId: number;
  screenshotMode: ScreenshotMode;
}

export interface CaptureResponse {
  ok: boolean;
  captureId?: string;
  metadata?: CaptureMetadata;
  error?: string;
  warnings?: string[];
}

export interface ArchiveIndex {
  documents: SearchDocument[];
  collections: Collection[];
  savedSearches: SavedSearch[];
  updatedAt: string;
}
