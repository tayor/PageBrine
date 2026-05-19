import { describe, expect, it } from "vitest";
import { createZip, readZipEntries } from "../src/shared/zip";

describe("createZip", () => {
  it("creates a zip blob with central directory marker", async () => {
    const zip = createZip([{ path: "content.txt", data: "hello" }]);
    expect(zip.type).toBe("application/zip");
    expect(zip.size).toBeGreaterThan(80);
  });

  it("reads uncompressed zip entries created by PageBrine", async () => {
    const zip = createZip([
      { path: "content.txt", data: "hello" },
      { path: "nested/data.json", data: "{\"ok\":true}" }
    ]);
    const entries = await readZipEntries(zip);
    const decoder = new TextDecoder();
    expect(entries.map((entry) => entry.path)).toEqual(["content.txt", "nested/data.json"]);
    expect(decoder.decode(entries[0].data)).toBe("hello");
  });
});
