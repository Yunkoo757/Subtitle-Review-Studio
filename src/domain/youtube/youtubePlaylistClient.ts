import type { VideoItem } from "../project/projectTypes";

export type PlaylistResponse = {
  items: VideoItem[];
  nextPageToken?: string;
};

export async function fetchPlaylist(url: string): Promise<PlaylistResponse> {
  const response = await fetch(`/api/youtube/playlist?url=${encodeURIComponent(url)}`);
  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: "YouTube playlist import failed" }));
    throw new Error(error.message || "YouTube playlist import failed");
  }
  return response.json();
}
