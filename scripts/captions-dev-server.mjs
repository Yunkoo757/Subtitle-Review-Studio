import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { vttToSrt } from "../src/domain/youtube/captionsService.ts";
import { parseYouTubeUrl } from "../src/domain/youtube/youtubeUrl.ts";

const execFileAsync = promisify(execFile);
const port = Number(process.env.CAPTIONS_DEV_PORT || 8789);

createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://localhost:${port}`);

  if (url.pathname === "/api/youtube/captions") {
    const videoId = url.searchParams.get("videoId")?.trim();
    if (!videoId || !/^[\w-]{6,}$/.test(videoId)) {
      json(res, { message: "Invalid YouTube video id" }, 400);
      return;
    }
    try {
      json(res, await getCaptionsWithYtDlp(videoId));
    } catch (error) {
      json(res, { message: error instanceof Error ? error.message : "YouTube captions import failed" }, 404);
    }
    return;
  }

  if (url.pathname === "/api/youtube/playlist") {
    try {
      json(res, await getPlaylistWithYtDlp(url.searchParams.get("url") || ""));
    } catch (error) {
      json(res, { message: error instanceof Error ? error.message : "YouTube playlist import failed" }, 404);
    }
    return;
  }

  if (url.pathname === "/api/youtube/channel-playlists") {
    try {
      json(res, await getChannelPlaylistsWithYtDlp(url.searchParams.get("input") || ""));
    } catch (error) {
      json(res, { message: error instanceof Error ? error.message : "Channel playlist scan failed" }, 404);
    }
    return;
  }

  json(res, { message: "Not found" }, 404);
}).listen(port, () => {
  console.log(`youtube helper dev server listening on http://localhost:${port}`);
});

function json(res, body, status = 200) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
  });
  res.end(JSON.stringify(body));
}

async function getCaptionsWithYtDlp(videoId) {
  const tempDir = await mkdtemp(join(tmpdir(), "srs-captions-"));
  try {
    await execFileAsync("yt-dlp", [
      "--skip-download",
      "--write-subs",
      "--write-auto-subs",
      "--sub-langs",
      "zh-Hans,zh-CN,zh,zh-Hant,zh-TW,en.*",
      "--sub-format",
      "vtt/srv3/best",
      "-o",
      join(tempDir, "%(id)s.%(ext)s"),
      `https://www.youtube.com/watch?v=${videoId}`,
    ], { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 }).catch(async (error) => {
      const files = await readdir(tempDir).catch(() => []);
      if (!files.some((file) => /\.vtt$/i.test(file))) {
        throw error;
      }
    });

    const files = await readdir(tempDir);
    const subtitles = files.filter((file) => /\.vtt$/i.test(file));
    const preference = ["zh-Hans", "zh-CN", ".zh.", "zh-Hant", "zh-TW", "en-GB", "en"];
    const subtitle = preference
      .map((lang) => subtitles.find((file) => file.includes(lang)))
      .find(Boolean)
      ?? subtitles[0];
    if (!subtitle) {
      throw new Error("这个视频可能没有公开字幕，或字幕无法被下载");
    }

    const content = await readFile(join(tempDir, subtitle), "utf8");
    const srt = vttToSrt(content);
    if (!srt.trim()) {
      throw new Error("已找到字幕文件，但无法转换为 SRT");
    }
    const languageCode = subtitle.split(".").at(-2) || "unknown";

    return {
      tracks: [{ languageCode, languageName: subtitle, name: subtitle, kind: "yt-dlp", isDefault: true }],
      selectedTrack: { languageCode, languageName: subtitle, name: subtitle, kind: "yt-dlp", isDefault: true },
      srt,
    };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function getPlaylistWithYtDlp(inputUrl) {
  const parsed = parseYouTubeUrl(inputUrl);
  if (!parsed) {
    throw new Error("Invalid YouTube playlist/video URL");
  }
  if (parsed.kind === "video" && !parsed.playlistId) {
    return {
      items: [{
        id: parsed.videoId,
        source: "youtube",
        title: `YouTube ${parsed.videoId}`,
        order: 1,
        youtubeVideoId: parsed.videoId,
      }],
    };
  }

  const playlistUrl = parsed.kind === "playlist"
    ? `https://www.youtube.com/playlist?list=${parsed.playlistId}`
    : `https://www.youtube.com/playlist?list=${parsed.playlistId}`;

  const { stdout } = await execFileAsync("yt-dlp", [
    "--flat-playlist",
    "--dump-single-json",
    playlistUrl,
  ], { timeout: 120_000, maxBuffer: 20 * 1024 * 1024 });
  const data = firstJsonLine(stdout);
  const entries = Array.isArray(data.entries) ? data.entries : [];
  return {
    items: entries.map((entry, index) => ({
      id: String(entry.id || entry.url || `video-${index + 1}`),
      source: "youtube",
      title: String(entry.title || `YouTube ${entry.id || index + 1}`),
      order: index + 1,
      youtubeVideoId: String(entry.id || entry.url || ""),
      durationSeconds: typeof entry.duration === "number" ? entry.duration : undefined,
      thumbnailUrl: Array.isArray(entry.thumbnails) ? entry.thumbnails.at(-1)?.url : undefined,
    })).filter((item) => item.youtubeVideoId),
  };
}

async function getChannelPlaylistsWithYtDlp(input) {
  const channelUrl = normalizeChannelInput(input);
  const { stdout } = await execFileAsync("yt-dlp", [
    "--flat-playlist",
    "--dump-single-json",
    channelUrl,
  ], { timeout: 120_000, maxBuffer: 20 * 1024 * 1024 });
  const data = firstJsonLine(stdout);
  const entries = Array.isArray(data.entries) ? data.entries : [];
  const playlists = entries
    .filter((entry) => String(entry.url || entry.id || "").includes("list=") || String(entry.ie_key || "").toLowerCase().includes("playlist"))
    .map((entry) => {
      const id = playlistIdFromValue(String(entry.url || entry.id || ""));
      return id ? {
        id,
        title: String(entry.title || id),
        description: typeof entry.description === "string" ? entry.description : undefined,
        thumbnailUrl: Array.isArray(entry.thumbnails) ? entry.thumbnails.at(-1)?.url : undefined,
      } : undefined;
    })
    .filter(Boolean);

  return {
    channelId: String(data.channel_id || data.uploader_id || channelUrl),
    channelTitle: String(data.channel || data.uploader || data.title || channelUrl),
    playlists,
  };
}

function normalizeChannelInput(input) {
  const value = input.trim();
  if (!value) {
    throw new Error("Missing channel input");
  }
  if (/^https?:\/\//i.test(value)) {
    return value.endsWith("/playlists") ? value : `${value.replace(/\/$/, "")}/playlists`;
  }
  if (value.startsWith("@")) {
    return `https://www.youtube.com/${value}/playlists`;
  }
  if (/^UC[\w-]{20,}$/.test(value)) {
    return `https://www.youtube.com/channel/${value}/playlists`;
  }
  return `https://www.youtube.com/@${value.replace(/^@/, "")}/playlists`;
}

function playlistIdFromValue(value) {
  try {
    const url = value.startsWith("http") ? new URL(value) : new URL(`https://www.youtube.com/playlist?list=${value}`);
    return url.searchParams.get("list") || (/^PL|^UU|^OLAK/.test(value) ? value : "");
  } catch {
    return /^PL|^UU|^OLAK/.test(value) ? value : "";
  }
}

function firstJsonLine(stdout) {
  const line = stdout.split(/\r?\n/).find((item) => item.trim().startsWith("{"));
  if (!line) {
    throw new Error("yt-dlp did not return JSON");
  }
  return JSON.parse(line);
}
