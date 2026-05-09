import { convertTextToHans, convertTextToHant } from "../chinese/convertScript";
import type { StudioProject, SubtitleTrack, VideoItem } from "../project/projectTypes";
import { safeFileName, uniqueFileName } from "./safeFileName";

export type ExportVariant = "hans" | "hant" | "both";

export type ExportFilePlan = {
  track: SubtitleTrack;
  video: VideoItem;
  variant: "hans" | "hant";
  fileName: string;
};

export function createExportPlan(project: StudioProject, variant: ExportVariant): ExportFilePlan[] {
  const videosById = new Map(project.videos.map((video) => [video.id, video]));
  const used = new Set<string>();
  const files: ExportFilePlan[] = [];

  for (const track of project.tracks) {
    const video = videosById.get(track.videoId);
    if (!video || track.cues.length === 0) {
      continue;
    }
    const variants: Array<"hans" | "hant"> = variant === "both" ? ["hans", "hant"] : [variant];
    for (const item of variants) {
      const suffix = item === "hans" ? "zh-Hans" : "zh-Hant";
      const baseTitle = video.title || track.originalFileName || "untitled";
      const localizedBase = item === "hans" ? convertTextToHans(baseTitle) : convertTextToHant(baseTitle);
      const base = safeFileName(localizedBase);
      files.push({
        track,
        video,
        variant: item,
        fileName: uniqueFileName(`${base}.${suffix}.srt`, used),
      });
    }
  }

  return files;
}
