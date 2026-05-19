import { describe, expect, it } from "vitest";
import { diffText } from "../src/shared/diff";

describe("diffText", () => {
  it("reports additions and removals", () => {
    const diff = diffText("one\ntwo\nthree", "one\ntwo changed\nthree\nfour");
    expect(diff.addedLines).toBeGreaterThan(0);
    expect(diff.removedLines).toBeGreaterThan(0);
    expect(diff.changedWords).toBeGreaterThan(0);
    expect(diff.lines.some((line) => line.type === "added")).toBe(true);
  });
});
