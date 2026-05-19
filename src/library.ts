import {
  addCollection,
  addSavedSearch,
  deleteCapturesFromArchive,
  exportZipFromArchive,
  exportZipFromIndex,
  groupByUrl,
  importPageBrineIndex,
  loadCachedIndex,
  rebuildIndex,
  removeDocumentsFromIndex,
  saveCachedIndex,
  saveIndex,
  searchIndex,
  updateCaptureMetadataFile,
  updateDocument
} from "./shared/archive";
import { diffText } from "./shared/diff";
import { getArchiveHandle, verifyPermission } from "./shared/folderHandleStore";
import { loadSettings } from "./shared/settings";
import type { ArchiveIndex, SearchDocument } from "./shared/types";

type NavMode = "library" | "all" | "favorites";
type ViewMode = "list" | "grid";

let index: ArchiveIndex = { documents: [], collections: [], savedSearches: [], updatedAt: new Date().toISOString() };
let visibleDocs: SearchDocument[] = [];
let urlFilter = "";
let navMode: NavMode = "library";
let viewMode: ViewMode = "list";
let tagFilter = "";
let collectionFilter = "";
let selectedCaptureIds = new Set<string>();
let currentDisplayDocs: SearchDocument[] = [];

const elements = {
  search: must<HTMLInputElement>("archiveSearch"),
  domainFilter: must<HTMLSelectElement>("domainFilter"),
  fromDate: must<HTMLInputElement>("fromDate"),
  toDate: must<HTMLInputElement>("toDate"),
  sortMode: must<HTMLSelectElement>("sortMode"),
  resultCount: must<HTMLElement>("resultCount"),
  captureList: must<HTMLElement>("captureList"),
  domainList: must<HTMLElement>("domainList"),
  tagList: must<HTMLElement>("tagList"),
  collectionList: must<HTMLElement>("collectionList"),
  libraryView: must<HTMLElement>("libraryView"),
  detailView: must<HTMLElement>("detailView"),
  compareView: must<HTMLElement>("compareView"),
  sidebarCount: must<HTMLElement>("sidebarCount"),
  allCount: must<HTMLElement>("allCount"),
  favoriteCount: must<HTMLElement>("favoriteCount"),
  exportButton: must<HTMLButtonElement>("exportButton"),
  importButton: must<HTMLButtonElement>("importButton"),
  importInput: must<HTMLInputElement>("importInput"),
  importStatus: must<HTMLElement>("importStatus"),
  saveSearchButton: must<HTMLButtonElement>("saveSearchButton"),
  deleteSelectedButton: must<HTMLButtonElement>("deleteSelectedButton"),
  listViewButton: must<HTMLButtonElement>("listViewButton"),
  gridViewButton: must<HTMLButtonElement>("gridViewButton")
};
const navButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-nav]"));

void init();

async function init() {
  const params = new URLSearchParams(location.search);
  index = await loadCachedIndex();
  urlFilter = params.get("url") ? normalizeComparableUrl(params.get("url") || "") : "";
  renderFacets();
  route();
  window.addEventListener("popstate", route);
  [elements.search, elements.domainFilter, elements.fromDate, elements.toDate, elements.sortMode].forEach((el) => el.addEventListener("input", renderList));
  navButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const nextMode = button.dataset.nav;
      if (!isNavMode(nextMode)) return;
      navMode = nextMode;
      const params = new URLSearchParams(location.search);
      if (params.has("capture") || params.has("compare")) navigate("library.html");
      else renderList();
    });
  });
  elements.listViewButton.addEventListener("click", () => {
    viewMode = "list";
    renderList();
  });
  elements.gridViewButton.addEventListener("click", () => {
    viewMode = "grid";
    renderList();
  });
  elements.deleteSelectedButton.addEventListener("click", () => {
    void deleteSelectedRows();
  });
}

elements.exportButton.addEventListener("click", async () => {
  const selected = visibleDocs.length ? visibleDocs : index.documents;
  const handle = await getArchiveHandle();
  const canReadArchive = handle && (await verifyPermission(handle, false)) === "granted";
  const blob = canReadArchive ? await exportZipFromArchive(handle, { ...index, documents: selected }) : await exportZipFromIndex({ ...index, documents: selected });
  if (!canReadArchive) setLibraryStatus("Exported the local index. Reconnect the archive folder to include screenshots and DOM files.", true);
  const url = URL.createObjectURL(blob);
  await chrome.downloads.download({ url, filename: `pagebrine-export-${new Date().toISOString().slice(0, 10)}.zip`, saveAs: true });
  setTimeout(() => URL.revokeObjectURL(url), 15000);
});

elements.importButton.addEventListener("click", () => elements.importInput.click());
elements.importInput.addEventListener("change", async () => {
  const file = elements.importInput.files?.[0];
  if (!file) return;
  const handle = await getArchiveHandle();
  const writableRoot = handle && (await verifyPermission(handle)) === "granted" ? handle : undefined;
  const result = await importPageBrineIndex(file, index, writableRoot);
  index = result.index;
  await saveCachedIndex(index);
  selectedCaptureIds.clear();
  renderFacets();
  renderList();
  const warning = result.report.warnings[0] ? ` ${result.report.warnings[0]}` : "";
  setLibraryStatus(`Imported ${result.report.importedCaptures} capture${result.report.importedCaptures === 1 ? "" : "s"}.${warning}`, Boolean(result.report.warnings.length));
  elements.importInput.value = "";
});


elements.saveSearchButton.addEventListener("click", async () => {
  const name = elements.search.value.trim() || "Saved search";
  index = addSavedSearch(index, {
    name,
    query: elements.search.value,
    domain: elements.domainFilter.value,
    from: elements.fromDate.value,
    to: elements.toDate.value
  });
  await saveIndexIfPossible();
  renderFacets();
});

function route() {
  const params = new URLSearchParams(location.search);
  const captureId = params.get("capture");
  const compare = params.get("compare");
  document.body.classList.toggle("detail-route", Boolean(captureId));
  elements.libraryView.classList.toggle("hidden", Boolean(captureId || compare));
  elements.detailView.classList.toggle("hidden", !captureId);
  elements.compareView.classList.toggle("hidden", !compare);
  if (captureId) renderDetail(captureId);
  else if (compare) renderCompare(compare);
  else renderList();
}

function renderList() {
  const from = elements.fromDate.value ? `${elements.fromDate.value}T00:00:00.000Z` : "";
  const to = elements.toDate.value ? `${elements.toDate.value}T23:59:59.999Z` : "";
  visibleDocs = searchIndex(index, elements.search.value, elements.domainFilter.value, from, to);
  if (navMode === "favorites") visibleDocs = visibleDocs.filter((doc) => doc.favorite);
  if (tagFilter) visibleDocs = visibleDocs.filter((doc) => doc.tags.includes(tagFilter));
  if (collectionFilter) visibleDocs = visibleDocs.filter((doc) => doc.collectionIds.includes(collectionFilter));
  if (urlFilter) visibleDocs = visibleDocs.filter((doc) => normalizeComparableUrl(doc.normalizedUrl) === urlFilter || normalizeComparableUrl(doc.url) === urlFilter);
  if (elements.sortMode.value === "oldest") visibleDocs.reverse();
  const displayDocs = urlFilter || navMode !== "library" ? visibleDocs : latestCapturePerUrl(visibleDocs);
  if (!urlFilter && navMode === "library" && elements.sortMode.value === "oldest") displayDocs.reverse();
  currentDisplayDocs = displayDocs;
  selectedCaptureIds = new Set(Array.from(selectedCaptureIds).filter((captureId) => index.documents.some((doc) => doc.captureId === captureId)));
  const label = urlFilter ? "current URL version" : navMode === "all" ? "capture" : navMode === "favorites" ? "favorite" : "result";
  elements.resultCount.textContent = `${displayDocs.length} ${label}${displayDocs.length === 1 ? "" : "s"}`;
  syncFilterControls();
  elements.captureList.classList.toggle("capture-list-grid", viewMode === "grid");
  elements.captureList.innerHTML = displayDocs.map(renderCaptureRow).join("") || renderEmptyState();
  elements.captureList.querySelectorAll<HTMLInputElement>("[data-select]").forEach((input) => {
    input.addEventListener("change", () => {
      const ids = captureIdsForRow(input.dataset.select || "");
      selectedCaptureIds = updateSelection(selectedCaptureIds, ids, input.checked);
      syncSelectionControls();
    });
  });
  elements.captureList.querySelectorAll<HTMLButtonElement>("[data-open]").forEach((button) => {
    button.addEventListener("click", () => navigate(`library.html?capture=${encodeURIComponent(button.dataset.open || "")}`));
  });
  elements.captureList.querySelectorAll<HTMLButtonElement>("[data-delete]").forEach((button) => {
    button.addEventListener("click", () => {
      void deleteRows(captureIdsForRow(button.dataset.delete || ""));
    });
  });
  syncSelectionControls();
}

function renderCaptureRow(doc: SearchDocument): string {
  const versions = groupByUrl(index.documents).find((group) => group.normalizedUrl === doc.normalizedUrl)?.captures.length || 1;
  const captureIds = captureIdsForRow(doc.captureId);
  const selected = captureIds.every((captureId) => selectedCaptureIds.has(captureId));
  return `
    <article class="capture-row">
      <label class="row-select" aria-label="Select capture"><input type="checkbox" data-select="${escapeAttr(doc.captureId)}" ${selected ? "checked" : ""}></label>
      <div class="capture-thumb ${captureTheme(doc)}">${renderCaptureVisual(doc)}</div>
      <div class="capture-copy">
        <h2>${escapeHtml(doc.title)} <span class="favorite-mark">${icon("star")}</span></h2>
        <a href="${escapeAttr(doc.url)}" target="_blank" rel="noreferrer">${escapeHtml(doc.url)}</a>
        <p>${escapeHtml(doc.snippet)}</p>
      </div>
      <div class="row-meta">
        <span>${icon("calendar")}${new Date(doc.capturedAt).toLocaleString()}</span>
        <span class="${doc.status === "complete" ? "status-ok" : "status-warn"}">${icon("check-square")}${doc.status === "complete" ? "Capture complete" : "Partial capture"}</span>
        <span>${icon("layers")}${versions} version${versions === 1 ? "" : "s"}</span>
      </div>
      <button class="icon-button row-delete" type="button" data-delete="${escapeAttr(doc.captureId)}" aria-label="Delete saved URL">${icon("trash")}</button>
      <button class="icon-button row-open" type="button" data-open="${escapeAttr(doc.captureId)}" aria-label="Open capture">${icon("chevron-right")}</button>
    </article>`;
}

function renderDetail(captureId: string) {
  const doc = index.documents.find((item) => item.captureId === captureId) || index.documents[0];
  if (!doc) return;
  const versions = groupByUrl(index.documents).find((group) => group.normalizedUrl === doc.normalizedUrl)?.captures || [doc];
  elements.detailView.innerHTML = `
    <p><a class="back-link" href="./library.html">${icon("arrow-left")} Back to library</a></p>
    <div class="detail-grid">
      <section class="detail-hero">
        <div>
          <h1>${escapeHtml(doc.title)} <span class="favorite-mark">${icon("star")}</span></h1>
          <div class="detail-meta">
            <p>${icon("link")}<span>Original URL:</span> <a href="${escapeAttr(doc.url)}" target="_blank" rel="noreferrer">${escapeHtml(doc.url)}</a></p>
            <p>${icon("globe")}<span>Domain:</span> ${escapeHtml(doc.domain)}</p>
            <p>${icon("calendar")}<span>Captured:</span> ${new Date(doc.capturedAt).toLocaleString()}</p>
            <p class="${doc.status === "complete" ? "status-ok" : "status-warn"}">${icon("check-circle")}<span>Status:</span> ${escapeHtml(doc.status)}</p>
          </div>
        </div>
        <div class="detail-actions">
          <a class="secondary-button" href="${escapeAttr(doc.url)}" target="_blank" rel="noreferrer">${icon("external-link")}Open original URL</a>
          <button id="exportCaptureButton" class="secondary-button" type="button">${icon("download")}Export capture</button>
          <button id="toggleFavoriteButton" class="secondary-button" type="button">${icon("star")}${doc.favorite ? "Unfavorite" : "Favorite"}</button>
          ${versions.length > 1 ? `<button id="compareButton" class="secondary-button" type="button">${icon("layers")}Compare versions</button>` : ""}
          <button id="deleteCaptureButton" class="secondary-button danger-button" type="button">${icon("trash")}Delete capture</button>
        </div>
      </section>
      <section class="detail-card screenshot-card">
        <h2>Captured screenshot</h2>
        <button class="floating-icon-button" type="button" aria-label="Open screenshot">${icon("external-link")}</button>
        <div class="detail-screenshot ${captureTheme(doc)}">${renderCaptureVisual(doc, "large")}</div>
      </section>
      <section class="detail-card extracted-card">
        <button class="floating-icon-button" type="button" aria-label="Copy extracted text">${icon("copy")}</button>
        <h2>Extracted text</h2>
        <pre class="extracted-text">${escapeHtml(doc.text)}</pre>
        <div class="metadata-editor">
          <label><span>${icon("tag")}Tags</span><input id="tagEditor" value="${escapeAttr(doc.tags.join(", "))}"></label>
          <label><span>${icon("note")}Notes</span><textarea id="noteEditor">${escapeHtml(doc.notes)}</textarea></label>
          <button id="saveMetadataButton" class="primary-button" type="button">${icon("save")}Save metadata</button>
        </div>
      </section>
    </div>`;
  must<HTMLButtonElement>("exportCaptureButton").addEventListener("click", async () => {
    const handle = await getArchiveHandle();
    const canReadArchive = handle && (await verifyPermission(handle, false)) === "granted";
    const blob = canReadArchive ? await exportZipFromArchive(handle, index, [doc.captureId]) : await exportZipFromIndex(index, [doc.captureId]);
    if (!canReadArchive) setLibraryStatus("Exported the local index. Reconnect the archive folder to include capture files.", true);
    const url = URL.createObjectURL(blob);
    await chrome.downloads.download({ url, filename: `pagebrine-${safeFileName(doc.captureId)}.zip`, saveAs: true });
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  });
  must<HTMLButtonElement>("toggleFavoriteButton").addEventListener("click", async () => {
    index = updateDocument(index, doc.captureId, { favorite: !doc.favorite });
    await saveIndexIfPossible();
    await saveCaptureMetadataIfPossible(doc.captureId);
    renderDetail(doc.captureId);
  });
  must<HTMLButtonElement>("deleteCaptureButton").addEventListener("click", async () => {
    await deleteRows([doc.captureId]);
    navigate("library.html");
  });
  must<HTMLButtonElement>("saveMetadataButton").addEventListener("click", async () => {
    const tags = must<HTMLInputElement>("tagEditor").value.split(",").map((tag) => tag.trim()).filter(Boolean);
    const notes = must<HTMLTextAreaElement>("noteEditor").value;
    index = updateDocument(index, doc.captureId, { tags, notes });
    await saveIndexIfPossible();
    await saveCaptureMetadataIfPossible(doc.captureId);
    renderFacets();
    renderDetail(doc.captureId);
  });
  document.getElementById("compareButton")?.addEventListener("click", () => navigate(`library.html?compare=${encodeURIComponent(doc.normalizedUrl)}`));
}

function renderCompare(normalizedUrl: string) {
  const group = groupByUrl(index.documents).find((item) => item.normalizedUrl === normalizedUrl) || groupByUrl(index.documents)[0];
  if (!group) return;
  const params = new URLSearchParams(location.search);
  const newest = group.captures[0];
  const previous = group.captures[1] || group.captures[0];
  const selectedA = group.captures.find((doc) => doc.captureId === params.get("a")) || newest;
  const selectedB = group.captures.find((doc) => doc.captureId === params.get("b") && doc.captureId !== selectedA.captureId) || (previous.captureId === selectedA.captureId ? newest : previous);
  const a = selectedA;
  const b = selectedB;
  const diff = diffText(b.text, a.text);
  elements.compareView.innerHTML = `
    <div class="compare-layout">
      <aside class="detail-card version-card">
        <h2>Version history</h2>
        <div class="version-list">${group.captures.map((doc) => renderVersionSelector(doc, a, b, group.normalizedUrl)).join("")}</div>
        <a class="secondary-button full" href="./library.html?capture=${escapeAttr(encodeURIComponent(a.captureId))}">${icon("arrow-left")}Back to capture</a>
      </aside>
      <section class="compare-main">
        <div class="compare-actions">
          <h1>Compare Versions</h1>
          <button id="swapVersionsButton" class="secondary-button" type="button">${icon("swap")}Swap versions</button>
          <button id="exportDiffButton" class="secondary-button" type="button">${icon("download")}Export diff</button>
        </div>
        <div class="compare-pair">
          <div class="compare-card"><span>A</span><strong>A ${new Date(a.capturedAt).toLocaleString()}</strong><p>${escapeHtml(shortTitle(a.title))}</p><small>${escapeHtml(a.domain)}</small></div>
          <div class="compare-card"><span>B</span><strong>B ${new Date(b.capturedAt).toLocaleString()}</strong><p>${escapeHtml(shortTitle(b.title))}</p><small>${escapeHtml(b.domain)}</small></div>
        </div>
        <div class="diff-panel">
          <div class="diff-header"><h2>Text diff</h2><span class="legend added"></span>Added <span class="legend removed"></span>Removed</div>
          ${diff.lines.slice(0, 160).map((line) => `<div class="diff-line diff-${line.type}"><span class="line-number">${line.lineNumber || ""}</span><div><strong>${line.type === "added" ? "+" : line.type === "removed" ? "-" : ""}</strong><code>${escapeHtml(line.newLine || line.oldLine || "")}</code></div></div>`).join("")}
        </div>
      </section>
      <aside class="detail-card summary-card">
        <h2>Change summary</h2>
        <div class="change-summary">
          <div class="metric"><strong>+${diff.addedLines}</strong>Added lines</div>
          <div class="metric"><strong>-${diff.removedLines}</strong>Removed lines</div>
          <div class="metric"><strong>${diff.changedWords}</strong>Changed words</div>
          <div class="metric"><strong>${diff.movedLines}</strong>Moved lines</div>
        </div>
        <h2>Screenshots</h2>
        <div class="compare-shot ${captureTheme(a)}">${renderCaptureVisual(a)}</div>
        <div class="compare-shot ${captureTheme(b)}">${renderCaptureVisual(b)}</div>
      </aside>
    </div>`;
  must<HTMLButtonElement>("exportDiffButton").addEventListener("click", async () => {
    const blob = new Blob([JSON.stringify({ a, b, diff }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    await chrome.downloads.download({ url, filename: `pagebrine-diff-${Date.now()}.json`, saveAs: true });
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  });
  must<HTMLButtonElement>("swapVersionsButton").addEventListener("click", () => {
    navigate(compareUrl(group.normalizedUrl, b.captureId, a.captureId));
  });
}

function renderVersionSelector(doc: SearchDocument, a: SearchDocument, b: SearchDocument, normalizedUrl: string): string {
  const selectedAsA = doc.captureId === a.captureId;
  const selectedAsB = doc.captureId === b.captureId;
  const nextAUrl = compareUrl(normalizedUrl, doc.captureId, selectedAsB ? a.captureId : b.captureId);
  const nextBUrl = compareUrl(normalizedUrl, selectedAsA ? b.captureId : a.captureId, doc.captureId);
  return `
    <article class="version-item ${selectedAsA || selectedAsB ? "active" : ""}">
      <span><strong>${selectedAsA ? "A" : selectedAsB ? "B" : ""}</strong> ${new Date(doc.capturedAt).toLocaleString()}</span>
      <small>${escapeHtml(doc.status)}</small>
      <div class="version-chooser" aria-label="Choose comparison side for ${escapeAttr(doc.captureId)}">
        <a class="${selectedAsA ? "selected" : ""}" href="${escapeAttr(nextAUrl)}" aria-label="Use ${escapeAttr(doc.captureId)} as version A">A</a>
        <a class="${selectedAsB ? "selected" : ""}" href="${escapeAttr(nextBUrl)}" aria-label="Use ${escapeAttr(doc.captureId)} as version B">B</a>
      </div>
    </article>`;
}

function compareUrl(normalizedUrl: string, aCaptureId: string, bCaptureId: string): string {
  return `library.html?compare=${encodeURIComponent(normalizedUrl)}&a=${encodeURIComponent(aCaptureId)}&b=${encodeURIComponent(bCaptureId)}`;
}

function renderFacets() {
  const domains = counts(index.documents.map((doc) => doc.domain));
  elements.domainFilter.innerHTML = `<option value="">All domains</option>${domains.map(([domain]) => `<option value="${escapeAttr(domain)}">${escapeHtml(domain)}</option>`).join("")}`;
  elements.domainList.innerHTML = domains.map(([domain, count]) => `<button data-domain="${escapeAttr(domain)}">${icon("globe")}<span>${escapeHtml(domain)}</span><b>${count}</b></button>`).join("");
  elements.tagList.innerHTML = counts(index.documents.flatMap((doc) => doc.tags)).map(([tag, count]) => `<button data-tag="${escapeAttr(tag)}">${icon("tag")}<span>${escapeHtml(tag)}</span><b>${count}</b></button>`).join("");
  elements.collectionList.innerHTML = index.collections.map((collection) => `<button data-collection="${escapeAttr(collection.id)}">${icon("folder")}<span>${escapeHtml(collection.name)}</span><b>${index.documents.filter((doc) => doc.collectionIds.includes(collection.id)).length}</b></button>`).join("");
  elements.sidebarCount.textContent = String(index.documents.length);
  elements.allCount.textContent = String(index.documents.length);
  elements.favoriteCount.textContent = String(index.documents.filter((doc) => doc.favorite).length);
  elements.domainList.querySelectorAll<HTMLButtonElement>("[data-domain]").forEach((button) => {
    button.addEventListener("click", () => {
      elements.domainFilter.value = button.dataset.domain || "";
      renderList();
    });
  });
  elements.tagList.querySelectorAll<HTMLButtonElement>("[data-tag]").forEach((button) => {
    button.addEventListener("click", () => {
      const tag = button.dataset.tag || "";
      tagFilter = tagFilter === tag ? "" : tag;
      collectionFilter = "";
      renderList();
    });
  });
  elements.collectionList.querySelectorAll<HTMLButtonElement>("[data-collection]").forEach((button) => {
    button.addEventListener("click", () => {
      const collectionId = button.dataset.collection || "";
      collectionFilter = collectionFilter === collectionId ? "" : collectionId;
      tagFilter = "";
      renderList();
    });
  });
  syncFilterControls();
}

function syncFilterControls() {
  navButtons.forEach((button) => button.classList.toggle("active", button.dataset.nav === navMode));
  elements.listViewButton.classList.toggle("active", viewMode === "list");
  elements.gridViewButton.classList.toggle("active", viewMode === "grid");
  elements.domainList.querySelectorAll<HTMLButtonElement>("[data-domain]").forEach((button) => {
    button.classList.toggle("active", button.dataset.domain === elements.domainFilter.value);
  });
  elements.tagList.querySelectorAll<HTMLButtonElement>("[data-tag]").forEach((button) => {
    button.classList.toggle("active", button.dataset.tag === tagFilter);
  });
  elements.collectionList.querySelectorAll<HTMLButtonElement>("[data-collection]").forEach((button) => {
    button.classList.toggle("active", button.dataset.collection === collectionFilter);
  });
}

function syncSelectionControls() {
  const selectedCount = selectedCaptureIds.size;
  elements.deleteSelectedButton.disabled = selectedCount === 0;
  elements.deleteSelectedButton.innerHTML = `${icon("trash")}${selectedCount ? `Delete selected (${selectedCount})` : "Delete selected"}`;
}

async function deleteSelectedRows() {
  await deleteRows(Array.from(selectedCaptureIds));
}

async function deleteRows(captureIds: string[]) {
  const uniqueIds = Array.from(new Set(captureIds)).filter((captureId) => index.documents.some((doc) => doc.captureId === captureId));
  if (!uniqueIds.length) return;
  const label = uniqueIds.length === 1 ? "1 capture" : `${uniqueIds.length} captures`;
  if (!window.confirm(`Delete ${label} from PageBrine? Archive files will be deleted when folder permission is available.`)) return;

  const handle = await getArchiveHandle();
  const canWriteArchive = handle && (await verifyPermission(handle)) === "granted";
  if (canWriteArchive) {
    const result = await deleteCapturesFromArchive(handle, index, uniqueIds);
    index = result.index;
    const warning = result.failedFileDeletes ? ` ${result.failedFileDeletes} archive folder${result.failedFileDeletes === 1 ? "" : "s"} could not be deleted.` : "";
    setLibraryStatus(`Deleted ${label}.${warning}`, Boolean(result.failedFileDeletes));
  } else {
    index = removeDocumentsFromIndex(index, uniqueIds);
    await saveCachedIndex(index);
    setLibraryStatus(`Removed ${label} from the local index. Reconnect the archive folder to delete saved files.`, true);
  }

  selectedCaptureIds.clear();
  renderFacets();
  route();
}

function captureIdsForRow(captureId: string): string[] {
  const doc = index.documents.find((item) => item.captureId === captureId);
  if (!doc) return [];
  if (urlFilter || navMode !== "library") return [doc.captureId];
  return index.documents.filter((item) => item.normalizedUrl === doc.normalizedUrl).map((item) => item.captureId);
}

function updateSelection(current: Set<string>, captureIds: string[], selected: boolean): Set<string> {
  const next = new Set(current);
  for (const captureId of captureIds) {
    if (selected) next.add(captureId);
    else next.delete(captureId);
  }
  return next;
}


async function saveIndexIfPossible() {
  await saveCachedIndex(index);
  const handle = await getArchiveHandle();
  if (handle && (await verifyPermission(handle)) === "granted") await saveIndex(handle, index);
}

async function saveCaptureMetadataIfPossible(captureId: string) {
  const doc = index.documents.find((item) => item.captureId === captureId);
  if (!doc) return;
  const handle = await getArchiveHandle();
  if (handle && (await verifyPermission(handle)) === "granted") await updateCaptureMetadataFile(handle, doc);
}

function renderEmptyState(): string {
  return `<div class="detail-card"><h2>No captures found</h2><p>Save a page from the extension popup to start your local archive.</p></div>`;
}

function navigate(url: string) {
  urlFilter = "";
  history.pushState(null, "", url);
  route();
}

function isNavMode(value: string | undefined): value is NavMode {
  return value === "library" || value === "all" || value === "favorites";
}

function setLibraryStatus(message: string, warning = false) {
  elements.importStatus.textContent = message;
  elements.importStatus.classList.toggle("status-warn", warning);
  elements.importStatus.classList.toggle("status-ok", !warning);
}

function counts(values: string[]): Array<[string, number]> {
  const map = new Map<string, number>();
  for (const value of values.filter(Boolean)) map.set(value, (map.get(value) || 0) + 1);
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
}

function latestCapturePerUrl(documents: SearchDocument[]): SearchDocument[] {
  const groups = new Map<string, SearchDocument>();
  for (const doc of documents) {
    const current = groups.get(doc.normalizedUrl);
    if (!current || doc.capturedAt > current.capturedAt) groups.set(doc.normalizedUrl, doc);
  }
  return Array.from(groups.values()).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}

function captureTheme(doc: SearchDocument): string {
  const domain = doc.domain.toLowerCase();
  if (domain.includes("openai.com")) return "theme-openai";
  if (domain.includes("mozilla.org") || domain.includes("mozilla.com")) return "theme-mozilla";
  if (domain.includes("github.com")) return "theme-github";
  if (domain.includes("whatwg.org")) return "theme-whatwg";
  return "theme-default";
}

function renderCaptureVisual(doc: SearchDocument, size: "thumb" | "large" = "thumb"): string {
  const title = escapeHtml(shortTitle(doc.title));
  const domain = escapeHtml(doc.domain);
  const compact = size === "thumb";
  const snippet = escapeHtml((doc.snippet || doc.text || domain).replace(/\s+/g, " ").trim().slice(0, compact ? 64 : 140));
  return `<span class="mini-brand">${domain}</span><strong>${title}</strong><small>${snippet || domain}</small>`;
}

function icon(name: string): string {
  const paths: Record<string, string> = {
    "arrow-left": '<path d="M15 18 9 12l6-6"/><path d="M9 12h12"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M4 10h16"/>',
    "check-circle": '<circle cx="12" cy="12" r="8"/><path d="m8.5 12.3 2.2 2.2 4.8-5"/>',
    "check-square": '<rect x="4.5" y="4.5" width="15" height="15" rx="3"/><path d="m8.5 12.3 2.2 2.2 4.8-5"/>',
    "chevron-right": '<path d="m9 18 6-6-6-6"/>',
    copy: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"/>',
    download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 15v4h14v-4"/>',
    "external-link": '<path d="M14 4h6v6"/><path d="m10 14 10-10"/><path d="M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5"/>',
    folder: '<path d="M3.5 7.5h6l2 2h9v9.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5v-11Z"/><path d="M3.5 7.5V5A1.5 1.5 0 0 1 5 3.5h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v2.5"/>',
    globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16"/><path d="M12 4a12 12 0 0 1 0 16"/><path d="M12 4a12 12 0 0 0 0 16"/>',
    layers: '<path d="m12 3 8 4-8 4-8-4 8-4Z"/><path d="m4 12 8 4 8-4"/><path d="m4 17 8 4 8-4"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.1 0l1.4-1.4a5 5 0 0 0-7.1-7.1l-.8.8"/><path d="M14 11a5 5 0 0 0-7.1 0l-1.4 1.4a5 5 0 0 0 7.1 7.1l.8-.8"/>',
    note: '<path d="M5 4h10l4 4v12H5V4Z"/><path d="M15 4v5h5"/><path d="M8 13h8"/><path d="M8 17h6"/>',
    save: '<path d="M5 4h12l2 2v14H5V4Z"/><path d="M8 4v6h8V4"/><path d="M8 20v-6h8v6"/>',
    star: '<path d="m12 3.8 2.45 4.96 5.47.8-3.96 3.86.93 5.45L12 16.3l-4.89 2.57.93-5.45-3.96-3.86 5.47-.8L12 3.8Z"/>',
    swap: '<path d="M16 3h5v5"/><path d="M21 3 14 10"/><path d="M8 21H3v-5"/><path d="m3 21 7-7"/><path d="M21 16v5h-5"/><path d="m14 14 7 7"/><path d="M3 8V3h5"/><path d="m10 10-7-7"/>',
    tag: '<path d="m20 13-7 7-9-9V4h7l9 9Z"/><path d="M7.5 7.5h.01"/>',
    trash: '<path d="M5 7h14"/><path d="M9 7V5.2c0-.66.54-1.2 1.2-1.2h3.6c.66 0 1.2.54 1.2 1.2V7"/><path d="M8 10v8"/><path d="M12 10v8"/><path d="M16 10v8"/><path d="m6 7 .75 13h10.5L18 7"/>'
  };
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;
}

function shortTitle(title: string): string {
  return title.split(/[|-]/)[0].trim().slice(0, 36);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char] || char);
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/`/g, "&#096;");
}

function safeFileName(value: string): string {
  return value.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 120) || "capture";
}

function must<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}

function normalizeComparableUrl(value: string): string {
  try {
    const parsed = new URL(value);
    parsed.hash = "";
    if (parsed.pathname.endsWith("/") && parsed.pathname !== "/") parsed.pathname = parsed.pathname.slice(0, -1);
    return parsed.toString();
  } catch {
    return value;
  }
}
