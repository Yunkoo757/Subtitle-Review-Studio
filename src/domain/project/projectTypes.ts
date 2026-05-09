export type VideoSource = "youtube" | "local";

export type VideoItem = {
  id: string;
  source: VideoSource;
  title: string;
  order: number;
  durationSeconds?: number;
  youtubeVideoId?: string;
  localFileName?: string;
  thumbnailUrl?: string;
};

export type SubtitleStatus = "unmatched" | "matched" | "reviewing" | "approved";

export type SubtitleCue = {
  index: number;
  startMs: number;
  endMs: number;
  text: string;
  textHans?: string;
  textHant?: string;
  notes?: string;
};

export type SubtitleTrack = {
  id: string;
  videoId: string;
  originalFileName?: string;
  cues: SubtitleCue[];
  status: SubtitleStatus;
  updatedAt: string;
};

export type StudioProject = {
  id: string;
  name: string;
  videos: VideoItem[];
  tracks: SubtitleTrack[];
  selectedVideoId?: string;
  createdAt: string;
  updatedAt: string;
};

export function createEmptyProject(): StudioProject {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name: "字幕校对项目",
    videos: [],
    tracks: [],
    createdAt: now,
    updatedAt: now,
  };
}
