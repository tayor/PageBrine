const PASSPHRASE_KEY = "pagebrine-session-passphrase";

export async function setSessionPassphrase(passphrase: string): Promise<void> {
  await chrome.storage.session.set({ [PASSPHRASE_KEY]: passphrase });
}

export async function getSessionPassphrase(): Promise<string> {
  const data = await chrome.storage.session.get(PASSPHRASE_KEY);
  return typeof data[PASSPHRASE_KEY] === "string" ? data[PASSPHRASE_KEY] : "";
}

export async function clearSessionPassphrase(): Promise<void> {
  await chrome.storage.session.remove(PASSPHRASE_KEY);
}
