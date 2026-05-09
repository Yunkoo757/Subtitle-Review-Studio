import { Download, FilePlus2, FolderOpen, Link, Lock, Save, Search, Subtitles, Trash2, Unlock, Upload, Video, Youtube } from "lucide-react";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { convertTextToHans, convertTextToHant, withScriptVariants } from "../domain/chinese/convertScript";
import { createExportPlan, type ExportVariant } from "../domain/export/exportPlan";
import { defaultZipName, buildSrtZip } from "../domain/export/zipExport";
import { createEmptyProject, type StudioProject, type SubtitleCue, type SubtitleTrack, type VideoItem } from "../domain/project/projectTypes";
import { clearProjects, listProjects, saveProject } from "../domain/project/indexedDbProjectRepo";
import { parseSrt } from "../domain/srt/parseSrt";
import { formatTimestamp } from "../domain/srt/timing";
import { fetchChannelPlaylists, type ChannelPlaylist } from "../domain/youtube/youtubeChannel";
import { fetchYouTubeCaptions } from "../domain/youtube/youtubeCaptionsClient";
import { fetchPlaylist } from "../domain/youtube/youtubePlaylistClient";
import { parseYouTubeUrl } from "../domain/youtube/youtubeUrl";

type LocalVideoUrl = {
  videoId: string;
  objectUrl: string;
};

type SourceMode = "channel" | "youtube" | "local";
type ReviewScriptMode = "hans" | "hant";
const DEFAULT_PLAYLIST_URL = "https://www.youtube.com/watch?v=-zANaW1MCpk&list=PLAay5lFfszkX0K_MUT7D89zIcChAyQEAY";
const CUE_ROW_HEIGHT = 104;
const CUE_OVERSCAN = 8;

export function App() {
  const [project, setProject] = useState<StudioProject>(() => createEmptyProject());
  const [youtubeUrl, setYoutubeUrl] = useState(DEFAULT_PLAYLIST_URL);
  const [sourceMode, setSourceMode] = useState<SourceMode>("youtube");
  const [message, setMessage] = useState("已预填默认播放列表。请点击输入框右侧的导入按钮开始导入视频队列。");
  const [query, setQuery] = useState("");
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [selectedCueKey, setSelectedCueKey] = useState("");
  const [followPlayback, setFollowPlayback] = useState(true);
  const [reviewScript, setReviewScript] = useState<ReviewScriptMode>("hans");
  const [autosaveStatus, setAutosaveStatus] = useState("自动保存准备就绪");
  const [autoFetchCaptions, setAutoFetchCaptions] = useState(false);
  const [captionsBusy, setCaptionsBusy] = useState(false);
  const [channelInput, setChannelInput] = useState("");
  const [channelPlaylists, setChannelPlaylists] = useState<ChannelPlaylist[]>([]);
  const [channelTitle, setChannelTitle] = useState("");
  const [channelBusy, setChannelBusy] = useState(false);
  const [localVideoUrls, setLocalVideoUrls] = useState<LocalVideoUrl[]>([]);
  const deferredQuery = useDeferredValue(query);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const srtInputRef = useRef<HTMLInputElement>(null);
  const localPlayerRef = useRef<HTMLVideoElement>(null);
  const youtubePlayerRef = useRef<YTPlayer | null>(null);
  const youtubePollRef = useRef<number | undefined>(undefined);
  const cueTableRef = useRef<HTMLDivElement>(null);
  const cueRowRefs = useRef(new Map<string, HTMLElement>());
  const autosaveTimerRef = useRef<number | undefined>(undefined);
  const hydratedRef = useRef(false);
  const [cueViewport, setCueViewport] = useState({ height: 640, scrollTop: 0 });

  const selectedVideo = project.videos.find((video) => video.id === project.selectedVideoId) ?? project.videos[0];
  const selectedTrack = selectedVideo ? project.tracks.find((track) => track.videoId === selectedVideo.id) : undefined;
  const readyVideoCount = project.videos.filter((video) => project.tracks.some((track) => track.videoId === video.id)).length;
  const timeCueIndex = selectedTrack?.cues.findIndex((cue) => currentTimeMs >= cue.startMs && currentTimeMs < cue.endMs) ?? -1;
  const selectedCueIndex = selectedTrack?.cues.findIndex((cue) => selectedCueKey === cueKey(selectedTrack.id, cue.index)) ?? -1;
  const activeCueIndex = followPlayback ? timeCueIndex : selectedCueIndex >= 0 ? selectedCueIndex : timeCueIndex;
  const liveCueText = timeCueIndex >= 0 ? cueTextForReview(selectedTrack?.cues[timeCueIndex], reviewScript) : undefined;
  const visibleCues = useMemo(() => {
    const cues = selectedTrack?.cues ?? [];
    const normalized = deferredQuery.trim().toLowerCase();
    return normalized ? cues.filter((cue) => cueTextForReview(cue, reviewScript).toLowerCase().includes(normalized)) : cues;
  }, [deferredQuery, reviewScript, selectedTrack]);
  const virtualStart = Math.max(0, Math.floor(cueViewport.scrollTop / CUE_ROW_HEIGHT) - CUE_OVERSCAN);
  const virtualEnd = Math.min(
    visibleCues.length,
    Math.ceil((cueViewport.scrollTop + cueViewport.height) / CUE_ROW_HEIGHT) + CUE_OVERSCAN,
  );
  const virtualCues = visibleCues.slice(virtualStart, virtualEnd);
  const cueTopSpacer = virtualStart * CUE_ROW_HEIGHT;
  const cueBottomSpacer = Math.max(0, (visibleCues.length - virtualEnd) * CUE_ROW_HEIGHT);

  function updateProject(next: StudioProject) {
    setProject({ ...next, updatedAt: new Date().toISOString() });
  }

  useEffect(() => {
    let cancelled = false;
    listProjects()
      .then((projects) => {
        if (cancelled) {
          return;
        }
        const latest = projects
          .filter((item) => item.videos.length || item.tracks.length)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
        if (latest) {
          setProject(latest);
          setMessage(`已恢复最近的本地草稿：${latest.name}`);
        }
      })
      .finally(() => {
        hydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) {
      return;
    }
    window.clearTimeout(autosaveTimerRef.current);
    setAutosaveStatus("正在等待自动保存...");
    autosaveTimerRef.current = window.setTimeout(() => {
      saveProject(project)
        .then(() => setAutosaveStatus(`已自动保存 ${new Date().toLocaleTimeString()}`))
        .catch(() => setAutosaveStatus("自动保存失败，请手动保存"));
    }, 1500);
    return () => window.clearTimeout(autosaveTimerRef.current);
  }, [project]);

  useEffect(() => {
    if (selectedVideo?.source !== "youtube" || !selectedVideo.youtubeVideoId) {
      window.clearInterval(youtubePollRef.current);
      youtubePlayerRef.current?.destroy();
      youtubePlayerRef.current = null;
      return;
    }

    let disposed = false;
    const containerId = "youtube-player";
    loadYouTubeApi().then(() => {
      if (disposed || !window.YT) {
        return;
      }
      youtubePlayerRef.current?.destroy();
      youtubePlayerRef.current = new window.YT.Player(containerId, {
        videoId: selectedVideo.youtubeVideoId,
        playerVars: {
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            syncYouTubeTitle();
            startYouTubePolling();
          },
          onStateChange: (event) => {
            if (event.data === window.YT?.PlayerState.PLAYING || event.data === window.YT?.PlayerState.BUFFERING) {
              startYouTubePolling();
            } else if (event.data === window.YT?.PlayerState.PAUSED || event.data === window.YT?.PlayerState.ENDED) {
              stopYouTubePolling();
            }
          },
        },
      });
    });

    return () => {
      disposed = true;
      stopYouTubePolling();
      youtubePlayerRef.current?.destroy();
      youtubePlayerRef.current = null;
    };
  }, [selectedVideo?.id, selectedVideo?.youtubeVideoId, selectedVideo?.source]);

  useEffect(() => {
    if (!followPlayback || !selectedTrack || activeCueIndex < 0) {
      return;
    }
    const cue = selectedTrack.cues[activeCueIndex];
    const node = cueRowRefs.current.get(cueKey(selectedTrack.id, cue.index));
    if (node) {
      node.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    const visibleIndex = visibleCues.findIndex((item) => item.index === cue.index);
    if (visibleIndex >= 0 && cueTableRef.current) {
      cueTableRef.current.scrollTo({
        top: Math.max(0, visibleIndex * CUE_ROW_HEIGHT - cueViewport.height / 2),
        behavior: "smooth",
      });
    }
  }, [activeCueIndex, cueViewport.height, followPlayback, selectedTrack?.id, visibleCues]);

  useEffect(() => {
    const node = cueTableRef.current;
    if (!node) {
      return;
    }
    const updateViewport = () => setCueViewport({ height: node.clientHeight, scrollTop: node.scrollTop });
    updateViewport();
    const observer = new ResizeObserver(updateViewport);
    observer.observe(node);
    return () => observer.disconnect();
  }, [selectedTrack?.id]);

  async function importYouTube() {
    const parsed = parseYouTubeUrl(youtubeUrl);
    if (!parsed) {
      if (youtubeUrl.includes("/playlists") || youtubeUrl.includes("@")) {
        setSourceMode("channel");
        setChannelInput(youtubeUrl);
        setMessage("这是频道播放列表页，请在频道入口扫描播放列表。");
        return;
      }
      setMessage("请输入有效的 YouTube 视频或播放列表链接。");
      return;
    }

    if (parsed.kind === "video" && !parsed.playlistId) {
      const video: VideoItem = {
        id: crypto.randomUUID(),
        source: "youtube",
        title: `YouTube ${parsed.videoId}`,
        youtubeVideoId: parsed.videoId,
        order: project.videos.length + 1,
      };
      updateProject({
        ...project,
        videos: [...project.videos, video],
        selectedVideoId: video.id,
      });
      setMessage("已导入单个 YouTube 视频。标题可在绑定字幕后继续整理。");
      if (autoFetchCaptions) {
        void importYouTubeCaptions(video, project);
      }
      return;
    }

    try {
      setMessage("正在读取 YouTube 播放列表 metadata...");
      const response = await fetchPlaylist(youtubeUrl);
      const offset = project.videos.length;
      const videos = response.items.map((item, index) => ({
        ...item,
        id: crypto.randomUUID(),
        order: offset + index + 1,
      }));
      updateProject({
        ...project,
        videos: [...project.videos, ...videos],
        selectedVideoId: videos[0]?.id ?? project.selectedVideoId,
      });
      setMessage(`已导入 ${videos.length} 个 YouTube 视频 metadata。`);
      if (autoFetchCaptions && videos[0]) {
        void importYouTubeCaptions(videos[0], { ...project, videos: [...project.videos, ...videos] });
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "YouTube 导入失败。");
    }
  }

  async function scanChannelPlaylists() {
    if (!channelInput.trim()) {
      setMessage("请输入频道链接、@handle 或频道 ID。");
      return;
    }
    setChannelBusy(true);
    try {
      const result = await fetchChannelPlaylists(channelInput);
      setChannelPlaylists(result.playlists);
      setChannelTitle(result.channelTitle || result.channelId);
      setMessage(`已扫描频道：${result.channelTitle || result.channelId}，找到 ${result.playlists.length} 个播放列表。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "频道播放列表扫描失败。");
    } finally {
      setChannelBusy(false);
    }
  }

  async function importPlaylistShortcut(playlist: ChannelPlaylist) {
    setYoutubeUrl(`https://www.youtube.com/playlist?list=${playlist.id}`);
    const response = await fetchPlaylist(`https://www.youtube.com/playlist?list=${playlist.id}`);
    const offset = project.videos.length;
    const videos = response.items.map((item, index) => ({
      ...item,
      id: crypto.randomUUID(),
      order: offset + index + 1,
    }));
    updateProject({
      ...project,
      videos: [...project.videos, ...videos],
      selectedVideoId: videos[0]?.id ?? project.selectedVideoId,
    });
    setMessage(`已导入播放列表「${playlist.title}」的 ${videos.length} 个视频。`);
  }

  function importLocalVideos(files: FileList | null) {
    if (!files?.length) {
      return;
    }
    const offset = project.videos.length;
    const nextUrls: LocalVideoUrl[] = [];
    const videos: VideoItem[] = Array.from(files).map((file, index) => {
      const id = crypto.randomUUID();
      nextUrls.push({ videoId: id, objectUrl: URL.createObjectURL(file) });
      return {
        id,
        source: "local",
        title: file.name.replace(/\.[^.]+$/, ""),
        localFileName: file.name,
        order: offset + index + 1,
      };
    });
    setLocalVideoUrls((current) => [...current, ...nextUrls]);
    updateProject({
      ...project,
      videos: [...project.videos, ...videos],
      selectedVideoId: videos[0]?.id ?? project.selectedVideoId,
    });
    setMessage(`已导入 ${videos.length} 个本地视频。文件不会上传。`);
  }

  async function importSrtFiles(files: FileList | null) {
    if (!files?.length) {
      return;
    }

    if (!project.videos.length) {
      setMessage("请先导入或选择一个视频，再上传 SRT。");
      return;
    }

    const srtFiles = Array.from(files);
    const tracks: SubtitleTrack[] = [];
    for (const [index, file] of srtFiles.entries()) {
      const text = await file.text();
      const result = parseSrt(text);
      const video = resolveSrtTargetVideo(file, index, srtFiles.length);
      if (!video) {
        continue;
      }
      tracks.push({
        id: crypto.randomUUID(),
        videoId: video.id,
        originalFileName: file.name,
        cues: withScriptVariants(result.cues),
        status: "matched",
        updatedAt: new Date().toISOString(),
      });
      if (result.warnings.length) {
        setMessage(`已导入字幕，但 ${file.name} 有 ${result.warnings.length} 条解析警告。`);
      }
    }

    if (!tracks.length) {
      setMessage("没有成功绑定 SRT。请先选中目标视频，或确认 SRT 文件内容有效。");
      return;
    }

    const trackVideoIds = new Set(tracks.map((track) => track.videoId));
    updateProject({
      ...project,
      tracks: [...project.tracks.filter((track) => !trackVideoIds.has(track.videoId)), ...tracks],
      selectedVideoId: tracks[0]?.videoId ?? project.selectedVideoId,
    });
    if (srtInputRef.current) {
      srtInputRef.current.value = "";
    }
    setMessage(`已绑定 ${tracks.length} 个 SRT 文件。`);
  }

  function resolveSrtTargetVideo(file: File, index: number, totalFiles: number): VideoItem | undefined {
    if (totalFiles === 1 && selectedVideo) {
      return selectedVideo;
    }
    const stem = file.name.replace(/\.[^.]+$/, "").toLowerCase();
    return project.videos.find((item) => item.title.toLowerCase() === stem)
      ?? project.videos.find((item) => item.localFileName?.replace(/\.[^.]+$/, "").toLowerCase() === stem)
      ?? project.videos[index]
      ?? selectedVideo;
  }

  async function importYouTubeCaptions(video = selectedVideo, baseProject = project) {
    if (!video?.youtubeVideoId) {
      setMessage("当前视频不是 YouTube 视频，无法拉取 YouTube 自带字幕。");
      return;
    }
    setCaptionsBusy(true);
    try {
      const response = await fetchYouTubeCaptions(video.youtubeVideoId);
      const parsed = parseSrt(response.srt);
      if (!parsed.cues.length) {
        setMessage("已找到 YouTube 字幕，但转换后没有可用字幕。");
        return;
      }
      const track: SubtitleTrack = {
        id: crypto.randomUUID(),
        videoId: video.id,
        originalFileName: `${video.title}.${response.selectedTrack?.languageCode || "youtube"}.srt`,
        cues: withScriptVariants(parsed.cues),
        status: "matched",
        updatedAt: new Date().toISOString(),
      };
      updateProject({
        ...baseProject,
        tracks: [...baseProject.tracks.filter((item) => item.videoId !== video.id), track],
        selectedVideoId: video.id,
      });
      const lang = response.selectedTrack?.languageName || response.selectedTrack?.languageCode || "默认";
      setMessage(`已拉取 YouTube 自带字幕：${lang}，${track.cues.length} 条。`);
    } catch (error) {
      setMessage(formatCaptionImportError(error));
    } finally {
      setCaptionsBusy(false);
    }
  }

  const updateCue = useCallback((index: number, patch: Partial<SubtitleCue>) => {
    if (!selectedTrack) {
      return;
    }
    const currentCue = selectedTrack.cues.find((cue) => cue.index === index);
    if (patch.text !== undefined && currentCue?.text === patch.text) {
      return;
    }
    const now = new Date().toISOString();
    const tracks = project.tracks.map((track) =>
      track.id === selectedTrack.id
        ? {
            ...track,
            cues: track.cues.map((cue) => {
              if (cue.index !== index) {
                return cue;
              }
              const nextCue = { ...cue, ...patch };
              if (patch.text === undefined) {
                return nextCue;
              }
              return {
                ...nextCue,
                textHans: convertTextToHans(nextCue.text),
                textHant: convertTextToHant(nextCue.text),
              };
            }),
            status: "reviewing" as const,
            updatedAt: now,
          }
        : track,
    );
    updateProject({ ...project, tracks });
  }, [project, selectedTrack]);

  const registerCueRow = useCallback((key: string, node: HTMLElement | null) => {
    if (node) {
      cueRowRefs.current.set(key, node);
    } else {
      cueRowRefs.current.delete(key);
    }
  }, []);

  const seekToCue = useCallback((cue: SubtitleCue) => {
    const seconds = cue.startMs / 1000;
    if (selectedTrack) {
      setSelectedCueKey(cueKey(selectedTrack.id, cue.index));
    }
    setCurrentTimeMs(cue.startMs);
    if (selectedVideo?.source === "local" && localPlayerRef.current) {
      localPlayerRef.current.currentTime = seconds;
      void localPlayerRef.current.play().catch(() => undefined);
      return;
    }
    if (selectedVideo?.source === "youtube" && youtubePlayerRef.current) {
      youtubePlayerRef.current.seekTo(seconds, true);
      youtubePlayerRef.current.playVideo();
      startYouTubePolling();
    }
  }, [selectedTrack, selectedVideo?.source]);

  function startYouTubePolling() {
    window.clearInterval(youtubePollRef.current);
    youtubePollRef.current = window.setInterval(() => {
      const seconds = youtubePlayerRef.current?.getCurrentTime();
      if (typeof seconds === "number" && Number.isFinite(seconds)) {
        setCurrentTimeMs(seconds * 1000);
      }
    }, 500);
  }

  function toggleFollowPlayback() {
    setFollowPlayback((current) => {
      const next = !current;
      if (!next && selectedTrack && timeCueIndex >= 0) {
        setSelectedCueKey(cueKey(selectedTrack.id, selectedTrack.cues[timeCueIndex].index));
      }
      return next;
    });
  }

  function stopYouTubePolling() {
    window.clearInterval(youtubePollRef.current);
    youtubePollRef.current = undefined;
  }

  function syncYouTubeTitle() {
    const title = youtubePlayerRef.current?.getVideoData().title?.trim();
    if (!title || !selectedVideo?.youtubeVideoId) {
      return;
    }
    const fallbackTitle = `YouTube ${selectedVideo.youtubeVideoId}`;
    if (selectedVideo.title !== fallbackTitle && selectedVideo.title !== selectedVideo.youtubeVideoId) {
      return;
    }
    updateProject({
      ...project,
      videos: project.videos.map((video) => (video.id === selectedVideo.id ? { ...video, title } : video)),
    });
  }

  async function saveLocalDraft() {
    await saveProject(project);
    setMessage("已保存到浏览器本地 IndexedDB。建议重要项目同时导出项目包。");
  }

  function clearCurrentVideoSubtitles() {
    if (!selectedVideo) {
      setMessage("当前没有选中的视频。");
      return;
    }
    updateProject({
      ...project,
      tracks: project.tracks.filter((track) => track.videoId !== selectedVideo.id),
    });
    setSelectedCueKey("");
    setMessage("已清空当前视频的字幕。");
  }

  async function clearLocalCache() {
    await clearProjects();
    for (const item of localVideoUrls) {
      URL.revokeObjectURL(item.objectUrl);
    }
    setLocalVideoUrls([]);
    setSelectedCueKey("");
    setCurrentTimeMs(0);
    setProject(createEmptyProject());
    setMessage("已清空本地缓存和当前项目。");
    setAutosaveStatus("缓存已清空");
  }

  async function exportZip(variant: ExportVariant) {
    const files = createExportPlan(project, variant);
    if (!files.length) {
      setMessage("没有可导出的已绑定字幕。");
      return;
    }
    const blob = await buildSrtZip(files);
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = defaultZipName();
    anchor.click();
    URL.revokeObjectURL(href);
    setMessage(`已生成 ${files.length} 个 SRT 文件。`);
  }

  const localObjectUrl = selectedVideo ? localVideoUrls.find((item) => item.videoId === selectedVideo.id)?.objectUrl : undefined;
  const exportPreview = useMemo(() => createExportPlan(project, "both"), [project.tracks.length, project.videos]);
  const selectedTrackId = selectedTrack?.id ?? "";
  const selectCue = useCallback((cueIndex: number) => {
    if (selectedTrackId) {
      setSelectedCueKey(cueKey(selectedTrackId, cueIndex));
    }
  }, [selectedTrackId]);
  const changeCueText = useCallback((cueIndex: number, text: string) => updateCue(cueIndex, { text }), [updateCue]);

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <h1>Subtitle Review Studio</h1>
          <p>批量字幕校对、简繁转换与按视频标题交付。</p>
        </div>
        <div className="topbar-actions">
          <button className="icon-button" onClick={saveLocalDraft} title="保存草稿">
            <Save size={18} />
            保存
          </button>
          <button className="primary-button" onClick={() => exportZip("both")}>
            <Download size={18} />
            导出双版本 ZIP
          </button>
        </div>
      </header>

      <section className="workspace">
        <aside className="sidebar">
          <input ref={videoInputRef} hidden multiple type="file" accept="video/*" onChange={(event) => importLocalVideos(event.target.files)} />
          <input ref={srtInputRef} hidden multiple type="file" accept=".srt,text/plain" onChange={(event) => importSrtFiles(event.target.files)} />

          <div className="workflow-card">
            <div className="step-heading">
              <span>1</span>
              <div>
                <h2>选择视频来源</h2>
                <p>先把要校对的视频放进队列。</p>
              </div>
            </div>
            <div className="source-tabs" role="tablist" aria-label="视频来源">
              <button className={sourceMode === "youtube" ? "active" : ""} onClick={() => setSourceMode("youtube")} type="button">
                <Youtube size={16} />
                链接
              </button>
              <button className={sourceMode === "channel" ? "active" : ""} onClick={() => setSourceMode("channel")} type="button">
                <Search size={16} />
                频道
              </button>
              <button className={sourceMode === "local" ? "active" : ""} onClick={() => setSourceMode("local")} type="button">
                <Video size={16} />
                本地
              </button>
            </div>

            {sourceMode === "youtube" && (
              <div className="mode-panel">
                <label className="input-label">YouTube 视频或播放列表</label>
                <div className="inline-input">
                  <input value={youtubeUrl} onChange={(event) => setYoutubeUrl(event.target.value)} placeholder="粘贴视频或播放列表链接" />
                  <button className="import-button" onClick={importYouTube} title="导入视频队列">
                    <Link size={18} />
                    导入
                  </button>
                </div>
                <div className="import-callout">
                  下一步：点击右侧「导入」按钮，把默认播放列表加入项目队列。
                </div>
                <label className="setting-row">
                  <input type="checkbox" checked={autoFetchCaptions} onChange={(event) => setAutoFetchCaptions(event.target.checked)} />
                  导入后自动尝试拉取字幕
                </label>
              </div>
            )}

            {sourceMode === "channel" && (
              <div className="mode-panel">
                <label className="input-label">频道快捷区</label>
                <div className="inline-input">
                  <input value={channelInput} onChange={(event) => setChannelInput(event.target.value)} placeholder="@channel 或频道链接" />
                  <button onClick={scanChannelPlaylists} disabled={channelBusy} title="扫描频道播放列表">
                    <Search size={18} />
                    扫描
                  </button>
                </div>
                {channelPlaylists.length > 0 ? (
                  <div className="playlist-shortcuts">
                    <strong>{channelTitle || "可导入的播放列表"}</strong>
                    {channelPlaylists.map((playlist) => (
                      <button key={playlist.id} onClick={() => importPlaylistShortcut(playlist)}>
                        <span>{playlist.title}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="muted">扫描后可直接点播放列表导入视频队列。</p>
                )}
              </div>
            )}

            {sourceMode === "local" && (
              <div className="mode-panel">
                <button className="wide-button primary-soft" onClick={() => videoInputRef.current?.click()}>
                  <Video size={18} />
                  选择本地视频
                </button>
                <p className="muted">本地视频只保留在当前浏览器，不上传到云端。</p>
              </div>
            )}
          </div>

          <div className="tool-block video-list">
            <div className="section-title">
              <h2>项目队列</h2>
              <span>{readyVideoCount}/{project.videos.length} 已有字幕</span>
            </div>
            <div className="video-list-scroll">
              {project.videos.length === 0 ? (
                <p className="muted">还没有视频。先从上方选择来源。</p>
              ) : (
                project.videos.map((video) => {
                  const hasTrack = project.tracks.some((track) => track.videoId === video.id);
                  return (
                    <button
                      key={video.id}
                      className={video.id === selectedVideo?.id ? "video-item active" : "video-item"}
                      onClick={() => updateProject({ ...project, selectedVideoId: video.id })}
                    >
                      <span>{video.order}. {video.title}</span>
                      <strong>{hasTrack ? "已绑定" : "待字幕"}</strong>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="workflow-card">
            <div className="step-heading">
              <span>2</span>
              <div>
                <h2>准备字幕</h2>
                <p>字幕默认绑定到当前选中的视频。</p>
              </div>
            </div>
            <div className="button-row">
              <button className="subtitle-primary-button" onClick={() => srtInputRef.current?.click()}>
                <FilePlus2 size={18} />
                上传 SRT
              </button>
              <button disabled={!selectedVideo?.youtubeVideoId || captionsBusy} onClick={() => importYouTubeCaptions()}>
                <Subtitles size={18} />
                {captionsBusy ? "拉取中" : "拉取字幕"}
              </button>
            </div>
            <p className="subtitle-helper">选中项目队列中的视频后，上传的 SRT 会绑定到当前视频。</p>
            <div className="button-row stacked-actions">
              <button onClick={clearCurrentVideoSubtitles} disabled={!selectedVideo || !selectedTrack}>
                <Trash2 size={16} />
                清空当前字幕
              </button>
              <button onClick={clearLocalCache}>
                <Trash2 size={16} />
                清空本地缓存
              </button>
            </div>
          </div>

          <div className="workflow-card">
            <div className="step-heading">
              <span>3</span>
              <div>
                <h2>导出交付</h2>
                <p>按视频标题生成简体/繁体文件名。</p>
              </div>
            </div>
            <div className="export-actions">
              <button onClick={() => exportZip("hans")}>简体 ZIP</button>
              <button onClick={() => exportZip("hant")}>繁体 ZIP</button>
              <button onClick={() => exportZip("both")}>双版本 ZIP</button>
            </div>
            <div className="preview-list">
              {exportPreview.slice(0, 8).map((file) => (
                <span key={`${file.track.id}-${file.fileName}`}>{file.fileName}</span>
              ))}
              {exportPreview.length > 8 && <span>还有 {exportPreview.length - 8} 个文件...</span>}
            </div>
          </div>
        </aside>

        <section className="main-panel">
          <div className="player-panel">
            <div className="video-context">
              <div>
                <span className="eyebrow">当前视频</span>
                <h2>{selectedVideo?.title ?? "等待导入视频"}</h2>
              </div>
              <div className="context-actions">
                <span>{selectedTrack ? `${selectedTrack.cues.length} 条字幕` : "未绑定字幕"}</span>
                <span>{autosaveStatus}</span>
              </div>
            </div>
            <div className="player-frame">
              {selectedVideo?.source === "youtube" && selectedVideo.youtubeVideoId ? (
                <div id="youtube-player" className="youtube-player" />
              ) : selectedVideo?.source === "local" && localObjectUrl ? (
                <video ref={localPlayerRef} src={localObjectUrl} controls onTimeUpdate={(event) => setCurrentTimeMs(event.currentTarget.currentTime * 1000)} />
              ) : (
                <div className="empty-player">
                  <Upload size={36} />
                  <span>选择一个视频开始校对</span>
                </div>
              )}
            </div>
            <div className="now-cue">
              <span>当前时间 {formatTimestamp(currentTimeMs)}</span>
              <strong>{liveCueText ?? "没有匹配字幕"}</strong>
            </div>
          </div>

          <div className="editor-panel">
            <div className="editor-toolbar">
              <div>
                <h2>{selectedVideo?.title ?? "字幕编辑"}</h2>
                <p>{selectedTrack ? `${selectedTrack.cues.length} 条字幕` : "等待绑定 SRT"}</p>
              </div>
              <div className="editor-actions">
                <div className="script-toggle" aria-label="校对字形">
                  <button
                    className={reviewScript === "hans" ? "active" : ""}
                    onClick={() => setReviewScript("hans")}
                    type="button"
                  >
                    简体
                  </button>
                  <button
                    className={reviewScript === "hant" ? "active" : ""}
                    onClick={() => setReviewScript("hant")}
                    type="button"
                  >
                    繁体
                  </button>
                </div>
                <button
                  className={followPlayback ? "follow-toggle active" : "follow-toggle"}
                  onClick={toggleFollowPlayback}
                  title={followPlayback ? "锁定字幕列表，编辑时不自动滚动" : "恢复跟随播放时间自动滚动"}
                  type="button"
                >
                  {followPlayback ? <Unlock size={17} /> : <Lock size={17} />}
                  {followPlayback ? "跟随播放" : "已锁定"}
                </button>
                <label className="search-box">
                  <Search size={18} />
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索字幕" />
                </label>
              </div>
            </div>

            {!selectedTrack ? (
              <div className="empty-editor">
                <FolderOpen size={34} />
                <span>{project.videos.length ? "上传 SRT 或点击拉取字幕后即可开始校对。" : "先点击左侧第 1 步里的「导入」按钮，把视频加入项目队列。"}</span>
              </div>
            ) : (
              <div
                ref={cueTableRef}
                className="cue-table"
                onScroll={(event) => {
                  const node = event.currentTarget;
                  setCueViewport({ height: node.clientHeight, scrollTop: node.scrollTop });
                }}
              >
                <div style={{ height: cueTopSpacer }} />
                {virtualCues.map((cue) => (
                  <CueRow
                    key={cue.index}
                    cue={cue}
                    editText={cueTextForReview(cue, reviewScript)}
                    trackId={selectedTrack.id}
                    active={cue.index === activeCueIndex + 1}
                    onRegisterRow={registerCueRow}
                    onSeek={seekToCue}
                    onSelect={selectCue}
                    onTextChange={changeCueText}
                  />
                ))}
                <div style={{ height: cueBottomSpacer }} />
              </div>
            )}
          </div>
        </section>
      </section>

      <footer className="statusbar">{message}</footer>
      <div className="autosave-indicator">{autosaveStatus}</div>
    </main>
  );
}

function cueKey(trackId: string, cueIndex: number): string {
  return `${trackId}:${cueIndex}`;
}

function cueTextForReview(cue: SubtitleCue | undefined, mode: ReviewScriptMode): string {
  if (!cue) {
    return "";
  }
  return mode === "hans" ? cue.textHans || cue.text : cue.textHant || cue.text;
}

function formatCaptionImportError(error: unknown): string {
  const rawMessage = error instanceof Error ? error.message : String(error || "");
  const message = rawMessage.toLowerCase();
  if (
    message.includes("could not find downloadable captions")
    || message.includes("no public caption")
    || message.includes("no subtitles")
    || message.includes("no caption")
    || message.includes("not find downloadable captions")
    || message.includes("没有公开字幕")
    || message.includes("字幕无法被下载")
  ) {
    return "拉取字幕失败：这个视频可能原本就没有公开字幕，或字幕被作者关闭。你可以手动上传 SRT。";
  }
  if (message.includes("429") || message.includes("too many requests")) {
    return "拉取字幕失败：YouTube 暂时限制了请求频率。请稍后再试，或手动上传 SRT。";
  }
  if (message.includes("invalid youtube video id")) {
    return "拉取字幕失败：当前视频 ID 无效，请重新导入视频。";
  }
  if (message.includes("converted") || message.includes("empty") || message.includes("无法转换")) {
    return "拉取字幕失败：找到了字幕轨道，但内容为空或无法转换成 SRT。你可以手动上传 SRT。";
  }
  if (message.includes("failed to fetch") || message.includes("network") || message.includes("timeout")) {
    return "拉取字幕失败：网络或本地字幕助手暂时不可用。请确认本地 helper 正在运行，或稍后再试。";
  }
  if (message.includes("yt-dlp")) {
    return "拉取字幕失败：本地字幕工具没有成功取得字幕。可能是视频没有公开字幕，也可能是 YouTube 临时限制。你可以手动上传 SRT。";
  }
  return "拉取字幕失败：暂时无法取得这个视频的字幕。可能是视频没有字幕，也可能是网络、权限或 YouTube 限制导致。你可以手动上传 SRT。";
}

type CueRowProps = {
  cue: SubtitleCue;
  editText: string;
  trackId: string;
  active: boolean;
  onRegisterRow: (key: string, node: HTMLElement | null) => void;
  onSeek: (cue: SubtitleCue) => void;
  onSelect: (cueIndex: number) => void;
  onTextChange: (cueIndex: number, text: string) => void;
};

const CueRow = memo(function CueRow({ cue, editText, trackId, active, onRegisterRow, onSeek, onSelect, onTextChange }: CueRowProps) {
  const rowKey = cueKey(trackId, cue.index);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const commitTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (textareaRef.current && textareaRef.current.value !== editText) {
      textareaRef.current.value = editText;
    }
  }, [editText]);

  useEffect(() => () => {
    window.clearTimeout(commitTimerRef.current);
    const latestText = textareaRef.current?.value;
    if (latestText !== undefined && latestText !== editText) {
      onTextChange(cue.index, latestText);
    }
  }, [cue.index, editText, onTextChange]);

  function scheduleCommit(nextText: string) {
    window.clearTimeout(commitTimerRef.current);
    commitTimerRef.current = window.setTimeout(() => {
      onTextChange(cue.index, nextText);
    }, 500);
  }

  function commitNow() {
    window.clearTimeout(commitTimerRef.current);
    onTextChange(cue.index, textareaRef.current?.value ?? cue.text);
  }

  return (
    <article
      ref={(node) => onRegisterRow(rowKey, node)}
      className={active ? "cue-row active" : "cue-row"}
      onClick={() => onSeek(cue)}
    >
      <button
        className="cue-time"
        onClick={(event) => {
          event.stopPropagation();
          onSeek(cue);
        }}
        title="跳转到此字幕时间"
      >
        <span>{formatTimestamp(cue.startMs)}</span>
        <span>{formatTimestamp(cue.endMs)}</span>
      </button>
      <textarea
        ref={textareaRef}
        defaultValue={editText}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(cue.index);
          onSeek(cue);
        }}
        onMouseDown={(event) => event.stopPropagation()}
        onFocus={() => {
          onSelect(cue.index);
          onSeek(cue);
        }}
        onChange={(event) => {
          scheduleCommit(event.currentTarget.value);
        }}
        onBlur={commitNow}
      />
      <div className="cue-variants">
        <span>简 {cue.textHans}</span>
        <span>繁 {cue.textHant}</span>
      </div>
    </article>
  );
});

function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previousReady?.();
      resolve();
    };
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(script);
    }
  });
}
