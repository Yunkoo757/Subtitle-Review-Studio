export type ParsedChannelInput =
  | { kind: "channelId"; channelId: string }
  | { kind: "handle"; handle: string };

export type ChannelPlaylist = {
  id: string;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  videoCount?: number;
};

export type ChannelPlaylistsResponse = {
  channelId: string;
  channelTitle?: string;
  playlists: ChannelPlaylist[];
};

export function parseChannelInput(value: string): ParsedChannelInput | null {
  const input = value.trim();
  if (!input) {
    return null;
  }
  if (/^UC[\w-]{20,}$/.test(input)) {
    return { kind: "channelId", channelId: input };
  }
  if (/^@[\w.-]+$/.test(input)) {
    return { kind: "handle", handle: input.slice(1) };
  }

  try {
    const url = new URL(input);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0]?.startsWith("@")) {
      return { kind: "handle", handle: parts[0].slice(1) };
    }
    if (parts[0] === "channel" && parts[1]) {
      return { kind: "channelId", channelId: parts[1] };
    }
    if (parts[0] === "c" && parts[1]) {
      return { kind: "handle", handle: parts[1] };
    }
  } catch {
    return { kind: "handle", handle: input.replace(/^@/, "") };
  }

  return null;
}

export async function fetchChannelPlaylists(input: string): Promise<ChannelPlaylistsResponse> {
  const response = await fetch(`/api/youtube/channel-playlists?input=${encodeURIComponent(input)}`);
  if (!response.ok) {
    const error = await response.json().catch((): { message: string } => ({ message: "Channel playlist scan failed" })) as { message?: string };
    throw new Error(error.message || "Channel playlist scan failed");
  }
  return response.json();
}
