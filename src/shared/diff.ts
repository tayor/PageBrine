import type { DiffResult } from "./types";

export function diffText(oldText: string, newText: string): DiffResult {
  const oldLines = normalizeLines(oldText);
  const newLines = normalizeLines(newText);
  const rows = lcsRows(oldLines, newLines);
  const lines: DiffResult["lines"] = [];
  let addedLines = 0;
  let removedLines = 0;

  for (const row of rows) {
    if (row.type === "unchanged") {
      lines.push({ type: "unchanged", oldLine: row.oldLine, newLine: row.newLine, lineNumber: lines.length + 1 });
    } else if (row.type === "removed") {
      removedLines += 1;
      lines.push({ type: "removed", oldLine: row.oldLine, lineNumber: lines.length + 1 });
    } else {
      addedLines += 1;
      lines.push({ type: "added", newLine: row.newLine, lineNumber: lines.length + 1 });
    }
  }

  return {
    addedLines,
    removedLines,
    changedWords: Math.abs(wordCount(newText) - wordCount(oldText)) + countChangedWords(oldText, newText),
    movedLines: 0,
    lines
  };
}

function normalizeLines(text: string): string[] {
  return text.replace(/\r\n/g, "\n").split("\n").map((line) => line.trimEnd());
}

function wordCount(text: string): number {
  return (text.match(/\S+/g) || []).length;
}

function countChangedWords(oldText: string, newText: string): number {
  const oldWords = new Set((oldText.toLowerCase().match(/[a-z0-9]+/g) || []));
  const newWords = new Set((newText.toLowerCase().match(/[a-z0-9]+/g) || []));
  let changed = 0;
  for (const word of newWords) if (!oldWords.has(word)) changed += 1;
  for (const word of oldWords) if (!newWords.has(word)) changed += 1;
  return changed;
}

function lcsRows(oldLines: string[], newLines: string[]) {
  const m = oldLines.length;
  const n = newLines.length;
  const dp = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] = oldLines[i] === newLines[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const rows: Array<{ type: "unchanged" | "added" | "removed"; oldLine?: string; newLine?: string }> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      rows.push({ type: "unchanged", oldLine: oldLines[i], newLine: newLines[j] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ type: "removed", oldLine: oldLines[i] });
      i += 1;
    } else {
      rows.push({ type: "added", newLine: newLines[j] });
      j += 1;
    }
  }
  while (i < m) rows.push({ type: "removed", oldLine: oldLines[i++] });
  while (j < n) rows.push({ type: "added", newLine: newLines[j++] });
  return rows;
}
