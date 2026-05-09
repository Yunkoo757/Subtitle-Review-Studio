import { describe, expect, it } from "vitest";
import { parseSrt } from "./parseSrt";
import { serializeSrt } from "./serializeSrt";
import { formatTimestamp, parseTimestamp } from "./timing";

describe("SRT timing", () => {
  it("parses and formats millisecond timestamps", () => {
    expect(parseTimestamp("01:02:03,456")).toBe(3_723_456);
    expect(formatTimestamp(3_723_456)).toBe("01:02:03,456");
  });
});

describe("parseSrt", () => {
  it("parses BOM, CRLF, and multiline cues", () => {
    const result = parseSrt("\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\n第一行\r\n第二行\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\n下一条");
    expect(result.warnings).toEqual([]);
    expect(result.cues).toEqual([
      { index: 1, startMs: 1000, endMs: 2500, text: "第一行\n第二行" },
      { index: 2, startMs: 3000, endMs: 4000, text: "下一条" },
    ]);
  });

  it("skips invalid cue ranges with warnings", () => {
    const result = parseSrt("1\n00:00:02,000 --> 00:00:01,000\n倒退");
    expect(result.cues).toHaveLength(0);
    expect(result.warnings[0]).toContain("Cue end must be after start");
  });
});

describe("serializeSrt", () => {
  it("renumbers output and writes selected variants", () => {
    const output = serializeSrt([
      { index: 9, startMs: 0, endMs: 1500, text: "后会有期", textHant: "後會有期" },
    ], "hant");
    expect(output).toBe("1\n00:00:00,000 --> 00:00:01,500\n後會有期\n");
  });
});
