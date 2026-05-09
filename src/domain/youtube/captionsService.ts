export type CaptionTrack = {
  languageCode: string;
  languageName: string;
  name: string;
  kind: string;
  isDefault: boolean;
  baseUrl?: string;
};

export type CaptionsPayload = {
  tracks: CaptionTrack[];
  selectedTrack?: CaptionTrack;
  srt: string;
};

export async function getPublicYouTubeCaptions(videoId: string): Promise<CaptionsPayload> {
  const tracks = await listCaptionTracks(videoId);
  if (!tracks.length) {
    throw new Error("No public caption tracks found for this video");
  }

  const selectedTrack = chooseTrack(tracks);
  const vtt = await fetchCaptionVtt(videoId, selectedTrack);
  const srt = vttToSrt(vtt);
  if (!srt.trim()) {
    throw new Error("Caption track was empty or could not be converted");
  }

  return { tracks, selectedTrack, srt };
}

async function listCaptionTracks(videoId: string): Promise<CaptionTrack[]> {
  const fromWatchPage = await listCaptionTracksFromWatchPage(videoId);
  if (fromWatchPage.length) {
    return fromWatchPage;
  }

  const url = new URL("https://video.google.com/timedtext");
  url.searchParams.set("type", "list");
  url.searchParams.set("v", videoId);
  const response = await fetch(url, {
    headers: {
      "user-agent": "SubtitleReviewStudio/0.1",
    },
  });
  if (!response.ok) {
    return [];
  }

  const xml = await response.text();
  return Array.from(xml.matchAll(/<track\b([^>]*)\/?>/g)).map((match) => {
    const attrs = parseAttrs(match[1]);
    return {
      languageCode: attrs.lang_code || "",
      languageName: decodeEntity(attrs.lang_translated || attrs.lang_original || attrs.lang_code || ""),
      name: decodeEntity(attrs.name || ""),
      kind: attrs.kind || "",
      isDefault: attrs.lang_default === "true",
    };
  }).filter((track) => track.languageCode);
}

async function listCaptionTracksFromWatchPage(videoId: string): Promise<CaptionTrack[]> {
  const url = new URL("https://www.youtube.com/watch");
  url.searchParams.set("v", videoId);
  url.searchParams.set("hl", "zh-CN");
  const response = await fetch(url, {
    headers: {
      "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
      "user-agent": "Mozilla/5.0 SubtitleReviewStudio/0.1",
    },
  });
  if (!response.ok) {
    return [];
  }

  const html = await response.text();
  const playerResponse = extractPlayerResponse(html);
  const tracks = playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  return tracks.map((track) => ({
    languageCode: String(track.languageCode || ""),
    languageName: track.name?.simpleText || track.name?.runs?.map((run) => run.text).join("") || String(track.languageCode || ""),
    name: String(track.trackName || ""),
    kind: String(track.kind || ""),
    isDefault: Boolean(track.isDefault),
    baseUrl: typeof track.baseUrl === "string" ? track.baseUrl : undefined,
  })).filter((track) => track.languageCode && track.baseUrl);
}

function chooseTrack(tracks: CaptionTrack[]): CaptionTrack {
  const preferredLanguages = ["zh-Hans", "zh-CN", "zh", "zh-Hant", "zh-TW", "en"];
  const manualTracks = tracks.filter((track) => track.kind !== "asr");
  for (const lang of preferredLanguages) {
    const match = manualTracks.find((track) => track.languageCode === lang)
      || tracks.find((track) => track.languageCode === lang);
    if (match) {
      return match;
    }
  }
  return manualTracks.find((track) => track.isDefault) || manualTracks[0] || tracks[0];
}

async function fetchCaptionVtt(videoId: string, track: CaptionTrack): Promise<string> {
  const url = track.baseUrl ? new URL(track.baseUrl) : new URL("https://video.google.com/timedtext");
  if (!track.baseUrl) {
    url.searchParams.set("v", videoId);
    url.searchParams.set("lang", track.languageCode);
    if (track.name) {
      url.searchParams.set("name", track.name);
    }
    if (track.kind) {
      url.searchParams.set("kind", track.kind);
    }
  }
  url.searchParams.set("fmt", "vtt");
  const response = await fetch(url, {
    headers: {
      "user-agent": "SubtitleReviewStudio/0.1",
    },
  });
  if (!response.ok) {
    throw new Error("Caption track request failed");
  }
  return response.text();
}

type PlayerResponse = {
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: Array<{
        baseUrl?: string;
        languageCode?: string;
        kind?: string;
        isDefault?: boolean;
        trackName?: string;
        name?: {
          simpleText?: string;
          runs?: Array<{ text: string }>;
        };
      }>;
    };
  };
};

function extractPlayerResponse(html: string): PlayerResponse | undefined {
  const marker = "ytInitialPlayerResponse = ";
  const start = html.indexOf(marker);
  if (start === -1) {
    return undefined;
  }
  const jsonStart = start + marker.length;
  const jsonEnd = findJsonObjectEnd(html, jsonStart);
  if (jsonEnd === -1) {
    return undefined;
  }
  try {
    return JSON.parse(html.slice(jsonStart, jsonEnd + 1)) as PlayerResponse;
  } catch {
    return undefined;
  }
}

function findJsonObjectEnd(value: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < value.length; index += 1) {
    const char = value[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === "\"") {
        inString = false;
      }
      continue;
    }
    if (char === "\"") {
      inString = true;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return -1;
}

export function vttToSrt(vtt: string): string {
  const normalized = vtt.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  const blocks = normalized.split(/\n{2,}/);
  const srtBlocks: string[] = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
    const timingIndex = lines.findIndex((line) => line.includes("-->"));
    if (timingIndex === -1) {
      continue;
    }

    const timing = lines[timingIndex].split(/\s+-->\s+/);
    if (timing.length !== 2) {
      continue;
    }
    const start = normalizeVttTimestamp(timing[0]);
    const end = normalizeVttTimestamp(timing[1].split(/\s+/)[0]);
    const text = lines
      .slice(timingIndex + 1)
      .join("\n")
      .replace(/<\d{2}:\d{2}:\d{2}\.\d{3}>/g, "")
      .replace(/<[^>]+>/g, "")
      .split("\n")
      .map((line) => decodeEntity(line).trim())
      .filter(Boolean)
      .join("\n");

    if (!start || !end || !text) {
      continue;
    }

    srtBlocks.push([String(srtBlocks.length + 1), `${start} --> ${end}`, text].join("\n"));
  }

  return srtBlocks.length ? `${srtBlocks.join("\n\n")}\n` : "";
}

function normalizeVttTimestamp(value: string): string {
  const clean = value.trim();
  const parts = clean.split(":");
  const withHours = parts.length === 2 ? `00:${clean}` : clean;
  if (!/^\d{2,}:\d{2}:\d{2}\.\d{3}$/.test(withHours)) {
    return "";
  }
  return withHours.replace(".", ",");
}

function parseAttrs(value: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of value.matchAll(/([\w:-]+)="([^"]*)"/g)) {
    attrs[match[1]] = decodeEntity(match[2]);
  }
  return attrs;
}

function decodeEntity(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
