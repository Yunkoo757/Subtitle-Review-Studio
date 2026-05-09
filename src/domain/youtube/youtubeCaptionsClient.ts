export type YouTubeCaptionTrack = {
  languageCode: string;
  languageName: string;
  name: string;
  kind: string;
  isDefault: boolean;
};

export type CaptionsResponse = {
  tracks: YouTubeCaptionTrack[];
  selectedTrack?: YouTubeCaptionTrack;
  srt: string;
};

export async function fetchYouTubeCaptions(videoId: string): Promise<CaptionsResponse> {
  const response = await fetch(`/api/youtube/captions?videoId=${encodeURIComponent(videoId)}`);
  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: "YouTube captions import failed" }));
    throw new Error(error.message || "YouTube captions import failed");
  }
  return response.json();
}
