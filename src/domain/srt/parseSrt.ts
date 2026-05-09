import type { SubtitleCue } from "../project/projectTypes";
import { parseTimestamp } from "./timing";

const TIMING_LINE_RE = /(?<start>\d{2,}:\d{2}:\d{2},\d{3})\s*-->\s*(?<end>\d{2,}:\d{2}:\d{2},\d{3})/;

export type ParseSrtResult = {
  cues: SubtitleCue[];
  warnings: string[];
};

export function parseSrt(content: string): ParseSrtResult {
  const normalized = content
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim();

  if (!normalized) {
    return { cues: [], warnings: [] };
  }

  const cues: SubtitleCue[] = [];
  const warnings: string[] = [];
  const blocks = normalized.split(/\n{2,}/);

  for (const block of blocks) {
    const lines = block.split("\n").map((line) => line.trimEnd()).filter(Boolean);
    const timingIndex = lines.findIndex((line) => TIMING_LINE_RE.test(line));
    if (timingIndex === -1) {
      warnings.push(`Skipped block without timing: ${block.slice(0, 80)}`);
      continue;
    }

    const indexLine = timingIndex > 0 ? lines[timingIndex - 1] : "";
    const parsedIndex = Number(indexLine);
    const timing = TIMING_LINE_RE.exec(lines[timingIndex]);
    if (!timing?.groups) {
      warnings.push(`Skipped block with invalid timing: ${lines[timingIndex]}`);
      continue;
    }

    try {
      const startMs = parseTimestamp(timing.groups.start);
      const endMs = parseTimestamp(timing.groups.end);
      const text = lines.slice(timingIndex + 1).join("\n").trim();
      if (!text) {
        warnings.push(`Skipped empty cue at ${timing.groups.start}`);
        continue;
      }
      if (endMs <= startMs) {
        warnings.push(`Cue end must be after start at ${timing.groups.start}`);
        continue;
      }
      cues.push({
        index: Number.isFinite(parsedIndex) && parsedIndex > 0 ? parsedIndex : cues.length + 1,
        startMs,
        endMs,
        text,
      });
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : "Unknown SRT parse error");
    }
  }

  return {
    cues: cues.map((cue, index) => ({ ...cue, index: index + 1 })),
    warnings,
  };
}
