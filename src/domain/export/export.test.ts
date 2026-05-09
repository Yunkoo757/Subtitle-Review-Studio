import { describe, expect, it } from "vitest";
import { createExportPlan } from "./exportPlan";
import { safeFileName, uniqueFileName } from "./safeFileName";
import type { StudioProject } from "../project/projectTypes";

describe("safeFileName", () => {
  it("removes illegal filename characters and reserved names", () => {
    expect(safeFileName('CON')).toBe("CON_");
    expect(safeFileName('A/B:C*D?"E<F>G|')).toBe("A B C D E F G");
  });

  it("deduplicates with suffixes", () => {
    const used = new Set<string>();
    expect(uniqueFileName("视频.zh-Hans.srt", used)).toBe("视频.zh-Hans.srt");
    expect(uniqueFileName("视频.zh-Hans.srt", used)).toBe("视频.zh-Hans (2).srt");
  });
});

describe("createExportPlan", () => {
  it("uses video titles and emits both simplified and traditional filenames", () => {
    const project: StudioProject = {
      id: "p1",
      name: "demo",
      createdAt: "",
      updatedAt: "",
      videos: [
        { id: "v1", source: "youtube", title: "第一课/介绍", order: 1, youtubeVideoId: "abc" },
        { id: "v2", source: "youtube", title: "第一课/介绍", order: 2, youtubeVideoId: "def" },
      ],
      tracks: [
        { id: "t1", videoId: "v1", status: "matched", updatedAt: "", cues: [{ index: 1, startMs: 0, endMs: 1, text: "a" }] },
        { id: "t2", videoId: "v2", status: "matched", updatedAt: "", cues: [{ index: 1, startMs: 0, endMs: 1, text: "b" }] },
      ],
    };

    expect(createExportPlan(project, "both").map((file) => file.fileName)).toEqual([
      "第一课 介绍.zh-Hans.srt",
      "第一課 介紹.zh-Hant.srt",
      "第一课 介绍.zh-Hans (2).srt",
      "第一課 介紹.zh-Hant (2).srt",
    ]);
  });

  it("localizes exported filenames to match the selected script variant", () => {
    const project: StudioProject = {
      id: "p1",
      name: "demo",
      createdAt: "",
      updatedAt: "",
      videos: [
        { id: "v1", source: "youtube", title: "開啟第五印 聽到殉道者的吶喊", order: 1, youtubeVideoId: "abc" },
      ],
      tracks: [
        { id: "t1", videoId: "v1", status: "matched", updatedAt: "", cues: [{ index: 1, startMs: 0, endMs: 1, text: "a" }] },
      ],
    };

    expect(createExportPlan(project, "both").map((file) => file.fileName)).toEqual([
      "开启第五印 听到殉道者的呐喊.zh-Hans.srt",
      "開啟第五印 聽到殉道者的吶喊.zh-Hant.srt",
    ]);
  });
});
