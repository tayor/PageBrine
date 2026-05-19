import { loadCachedIndex } from "./shared/archive";

const saveButton = must<HTMLButtonElement>("sidepanelSaveButton");
const openButton = must<HTMLButtonElement>("sidepanelOpenArchive");
const status = must<HTMLElement>("sidepanelStatus");
const recent = must<HTMLElement>("sidepanelRecent");

void init();

async function init() {
  const index = await loadCachedIndex();
  recent.innerHTML = index.documents
    .slice(0, 5)
    .map((doc) => `<div class="version-item"><strong>${escapeHtml(doc.title)}</strong><br>${new Date(doc.capturedAt).toLocaleString()}</div>`)
    .join("");
}

saveButton.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.windowId) {
    status.textContent = "No active tab found.";
    return;
  }
  status.textContent = "Capturing page...";
  try {
    const response = await chrome.runtime.sendMessage({ type: "capture-current-tab", tabId: tab.id, windowId: tab.windowId });
    status.textContent = response?.ok ? "Saved to your device only." : response?.error || "Capture failed.";
    await init();
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Capture failed.";
  }
});

openButton.addEventListener("click", () => chrome.runtime.sendMessage({ type: "open-library" }));

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char] || char);
}

function must<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}
