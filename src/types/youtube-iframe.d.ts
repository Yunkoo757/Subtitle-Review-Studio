declare global {
  interface Window {
    YT?: {
      Player: new (elementId: string, options: YTPlayerOptions) => YTPlayer;
      PlayerState: {
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        ENDED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }

  type YTPlayerOptions = {
    videoId?: string;
    playerVars?: Record<string, string | number>;
    events?: {
      onReady?: () => void;
      onStateChange?: (event: { data: number }) => void;
    };
  };

  type YTPlayer = {
    destroy: () => void;
    getCurrentTime: () => number;
    getVideoData: () => { title?: string; video_id?: string };
    seekTo: (seconds: number, allowSeekAhead: boolean) => void;
    playVideo: () => void;
  };
}

export {};
