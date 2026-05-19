import { describe, expect, it } from "vitest";
import { sanitizeHtml, textSnippet } from "../src/shared/sanitize";

describe("sanitizeHtml", () => {
  it("removes scripts, handlers, and javascript URLs", () => {
    const html = sanitizeHtml('<html><body><script>alert(1)</script><a href="javascript:alert(1)" onclick="x()">Open</a></body></html>');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("Open");
  });

  it("removes unsafe srcset candidates", () => {
    const html = sanitizeHtml('<html><body><img src="safe.png" srcset="safe.png 1x, javascript:alert(1) 2x"></body></html>');
    expect(html).toContain('src="safe.png"');
    expect(html).not.toContain("srcset");
    expect(html).not.toContain("javascript:");
  });

  it("removes data, blob, filesystem, and obfuscated script URLs", () => {
    const html = sanitizeHtml(`
      <html><body>
        <a href="java
        script:alert(1)">bad</a>
        <img src="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+" />
        <a href="blob:https://example.com/id">blob</a>
        <a href="filesystem:https://example.com/temporary/file">fs</a>
        <a href="/relative">ok</a>
      </body></html>
    `);
    expect(html).not.toContain("script:alert");
    expect(html).not.toContain("data:image");
    expect(html).not.toContain("blob:https");
    expect(html).not.toContain("filesystem:");
    expect(html).toContain('href="/relative"');
  });

  it("returns query-centered snippets", () => {
    expect(textSnippet("alpha beta gamma delta", "gamma")).toContain("gamma");
  });
});
