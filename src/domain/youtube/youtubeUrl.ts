export type ParsedYouTubeUrl =
  | { kind: "video"; videoId: string; playlistId?: string }
  | { kind: "playlist"; playlistId: string };

export function parseYouTubeUrl(value: string): ParsedYouTubeUrl | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, "");
  if (host === "youtu.be") {
    const videoId = url.pathname.split("/").filter(Boolean)[0];
    return videoId ? { kind: "video", videoId, playlistId: url.searchParams.get("list") ?? undefined } : null;
  }

  if (!["youtube.com", "m.youtube.com", "music.youtube.com"].includes(host)) {
    return null;
  }

  const list = url.searchParams.get("list") ?? undefined;
  const videoId = url.searchParams.get("v") ?? undefined;
  if (url.pathname === "/playlist" && list) {
    return { kind: "playlist", playlistId: list };
  }
  if (videoId) {
    return { kind: "video", videoId, playlistId: list };
  }
  if (url.pathname.startsWith("/shorts/")) {
    const id = url.pathname.split("/").filter(Boolean)[1];
    return id ? { kind: "video", videoId: id, playlistId: list } : null;
  }
  return null;
}
