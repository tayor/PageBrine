import type { EncryptionConfig, SettingsState } from "./types";

export const defaultEncryption: EncryptionConfig = {
  enabled: false,
  algorithm: "none",
  kdf: "none"
};

export const defaultSettings: SettingsState = {
  screenshotMode: "full-page-beta",
  assetCapture: "references-only",
  encryption: defaultEncryption,
  ocrMode: "local-when-available",
  archiveFolderName: "",
  folderPermission: "unknown"
};

const SETTINGS_KEY = "pagebrine-settings";

export async function loadSettings(): Promise<SettingsState> {
  const data = await chrome.storage.local.get(SETTINGS_KEY);
  return { ...defaultSettings, ...(data[SETTINGS_KEY] || {}) };
}

export async function saveSettings(settings: Partial<SettingsState>): Promise<SettingsState> {
  const current = await loadSettings();
  const next = { ...current, ...settings };
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}
