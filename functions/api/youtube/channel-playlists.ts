import { parseChannelInput } from "../../../src/domain/youtube/youtubeChannel";

type Env = {
  YOUTUBE_API_KEY: string;
  YOUTUBE_API_BASE?: string;
};

type ChannelApiItem = {
  id: string;
  snippet?: {
    title?: string;
  };
};

type PlaylistApiItem = {
  id: {
    playlistId?: string;
  } | string;
  snippet?: {
    title?: string;
    description?: string;
    thumbnails?: {
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const requestUrl = new URL(request.url);
  const input = requestUrl.searchParams.get("input") ?? "";
  const parsed = parseChannelInput(input);
  if (!parsed) {
    return json({ message: "Invalid channel input" }, 400);
  }
  if (!env.YOUTUBE_API_KEY) {
    return json({ message: "YOUTUBE_API_KEY is not configured" }, 500);
  }

  const apiBase = env.YOUTUBE_API_BASE || "https://www.googleapis.com/youtube/v3";
  const channel = await resolveChannel(apiBase, env.YOUTUBE_API_KEY, parsed);
  if (!channel) {
    return json({ message: "Could not resolve YouTube channel" }, 404);
  }

  const playlists = await listPlaylists(apiBase, env.YOUTUBE_API_KEY, channel.id);
  return json({
    channelId: channel.id,
    channelTitle: channel.snippet?.title,
    playlists,
  });
};

async function resolveChannel(apiBase: string, key: string, parsed: ReturnType<typeof parseChannelInput>): Promise<ChannelApiItem | undefined> {
  if (!parsed) {
    return undefined;
  }
  if (parsed.kind === "channelId") {
    const url = new URL(`${apiBase}/channels`);
    url.searchParams.set("part", "snippet");
    url.searchParams.set("id", parsed.channelId);
    url.searchParams.set("key", key);
    const data = await fetchJson<{ items?: ChannelApiItem[] }>(url);
    return data.items?.[0];
  }

  const byHandle = new URL(`${apiBase}/channels`);
  byHandle.searchParams.set("part", "snippet");
  byHandle.searchParams.set("forHandle", parsed.handle);
  byHandle.searchParams.set("key", key);
  const handleData = await fetchJson<{ items?: ChannelApiItem[] }>(byHandle);
  if (handleData.items?.[0]) {
    return handleData.items[0];
  }

  const search = new URL(`${apiBase}/search`);
  search.searchParams.set("part", "snippet");
  search.searchParams.set("type", "channel");
  search.searchParams.set("q", parsed.handle);
  search.searchParams.set("maxResults", "1");
  search.searchParams.set("key", key);
  const searchData = await fetchJson<{ items?: Array<{ id?: { channelId?: string }; snippet?: { title?: string } }> }>(search);
  const found = searchData.items?.[0];
  return found?.id?.channelId ? { id: found.id.channelId, snippet: found.snippet } : undefined;
}

async function listPlaylists(apiBase: string, key: string, channelId: string) {
  const playlists = [];
  let pageToken = "";
  let page = 0;
  do {
    page += 1;
    const url = new URL(`${apiBase}/search`);
    url.searchParams.set("part", "snippet");
    url.searchParams.set("channelId", channelId);
    url.searchParams.set("type", "playlist");
    url.searchParams.set("maxResults", "50");
    url.searchParams.set("order", "date");
    url.searchParams.set("key", key);
    if (pageToken) {
      url.searchParams.set("pageToken", pageToken);
    }
    const data = await fetchJson<{ items?: PlaylistApiItem[]; nextPageToken?: string }>(url);
    for (const item of data.items ?? []) {
      const id = typeof item.id === "string" ? item.id : item.id.playlistId;
      if (!id) {
        continue;
      }
      playlists.push({
        id,
        title: item.snippet?.title || id,
        description: item.snippet?.description,
        thumbnailUrl: item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url,
      });
    }
    pageToken = data.nextPageToken || "";
  } while (pageToken && page < 10);
  return playlists;
}

async function fetchJson<T>(url: URL): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("YouTube API request failed");
  }
  return response.json() as Promise<T>;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
