import { parseYouTubeUrl } from "../../../src/domain/youtube/youtubeUrl";

type Env = {
  YOUTUBE_API_KEY: string;
  YOUTUBE_API_BASE?: string;
};

type YouTubePlaylistItem = {
  snippet?: {
    title?: string;
    position?: number;
    resourceId?: {
      videoId?: string;
    };
    thumbnails?: {
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const requestUrl = new URL(request.url);
  const input = requestUrl.searchParams.get("url") ?? "";
  const parsed = parseYouTubeUrl(input);
  if (!parsed) {
    return json({ message: "Invalid YouTube URL" }, 400);
  }
  if (!env.YOUTUBE_API_KEY) {
    return json({ message: "YOUTUBE_API_KEY is not configured" }, 500);
  }

  if (parsed.kind === "video" && !parsed.playlistId) {
    return json({
      items: [
        {
          id: parsed.videoId,
          source: "youtube",
          title: `YouTube ${parsed.videoId}`,
          order: 1,
          youtubeVideoId: parsed.videoId,
        },
      ],
    });
  }

  const playlistId = parsed.kind === "playlist" ? parsed.playlistId : parsed.playlistId;
  if (!playlistId) {
    return json({ message: "Missing playlist id" }, 400);
  }

  const apiBase = env.YOUTUBE_API_BASE || "https://www.googleapis.com/youtube/v3";
  const items: unknown[] = [];
  let pageToken = "";
  let page = 0;

  do {
    page += 1;
    const apiUrl = new URL(`${apiBase}/playlistItems`);
    apiUrl.searchParams.set("part", "snippet");
    apiUrl.searchParams.set("maxResults", "50");
    apiUrl.searchParams.set("playlistId", playlistId);
    apiUrl.searchParams.set("key", env.YOUTUBE_API_KEY);
    if (pageToken) {
      apiUrl.searchParams.set("pageToken", pageToken);
    }

    const response = await fetch(apiUrl);
    if (!response.ok) {
      return json({ message: "YouTube API request failed" }, response.status);
    }
    const data = await response.json() as { items?: YouTubePlaylistItem[]; nextPageToken?: string };
    for (const [index, item] of (data.items ?? []).entries()) {
      const videoId = item.snippet?.resourceId?.videoId;
      if (!videoId) {
        continue;
      }
      items.push({
        id: videoId,
        source: "youtube",
        title: item.snippet?.title || `YouTube ${videoId}`,
        order: (page - 1) * 50 + index + 1,
        youtubeVideoId: videoId,
        thumbnailUrl: item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url,
      });
    }
    pageToken = data.nextPageToken || "";
  } while (pageToken && page < 20);

  return json({ items });
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
