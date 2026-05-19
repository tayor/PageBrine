import { describe, expect, it } from "vitest";
import { captureFolderParts, createCaptureId, domainFromUrl, normalizeUrl, safePathSegment } from "../src/shared/url";

describe("url helpers", () => {
  it("normalizes tracking params and fragments", () => {
    expect(normalizeUrl("https://Example.com/path/?utm_source=x&a=1#section")).toBe("https://example.com/path?a=1");
  });

  it("extracts domains and safe path segments", () => {
    expect(domainFromUrl("https://www.example.com/a")).toBe("example.com");
    expect(safePathSegment("https://Example.com/Some Page!")).toBe("example.com-some-page");
  });

  it("creates stable folder parts", () => {
    const id = createCaptureId(new Date("2026-05-15T08:30:22Z"), new Uint32Array([1, 2]));
    expect(id).toContain("2026-05-15T08-30-22-000Z");
    expect(captureFolderParts("example.com", "2026-05-15T08:30:22Z", id)).toEqual(["captures", "example.com", "2026", "05", id]);
  });
});
