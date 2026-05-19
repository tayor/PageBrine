import { describe, expect, it } from "vitest";
import { deriveArchiveKey, decryptText, encryptText, randomSalt } from "../src/shared/crypto";

describe("local encryption helpers", () => {
  it("encrypts and decrypts text with AES-GCM", async () => {
    const key = await deriveArchiveKey("passphrase", randomSalt());
    const encrypted = await encryptText("private archive text", key);
    expect(encrypted.ciphertext).not.toContain("private archive text");
    await expect(decryptText(encrypted, key)).resolves.toBe("private archive text");
  });

  it("encrypts large text without overflowing base64 conversion", async () => {
    const text = "large private archive text\n".repeat(6000);
    const key = await deriveArchiveKey("passphrase", randomSalt());
    const encrypted = await encryptText(text, key);
    await expect(decryptText(encrypted, key)).resolves.toBe(text);
  });
});
