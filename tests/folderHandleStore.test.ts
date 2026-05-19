import { describe, expect, it } from "vitest";
import { verifyPermission } from "../src/shared/folderHandleStore";

describe("folder handle permissions", () => {
  it("can check permission state without prompting", async () => {
    let requested = false;
    const handle = {
      queryPermission: async () => "prompt",
      requestPermission: async () => {
        requested = true;
        return "granted";
      }
    } as unknown as FileSystemDirectoryHandle;

    await expect(verifyPermission(handle, false, false)).resolves.toBe("prompt");
    expect(requested).toBe(false);
  });

  it("requests permission when explicitly allowed", async () => {
    let requested = false;
    const handle = {
      queryPermission: async () => "prompt",
      requestPermission: async () => {
        requested = true;
        return "granted";
      }
    } as unknown as FileSystemDirectoryHandle;

    await expect(verifyPermission(handle)).resolves.toBe("granted");
    expect(requested).toBe(true);
  });
});
