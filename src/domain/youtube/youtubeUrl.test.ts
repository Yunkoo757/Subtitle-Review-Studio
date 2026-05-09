import { describe, expect, it } from "vitest";
import { parseYouTubeUrl } from "./youtubeUrl";

describe("parseYouTubeUrl", () => {
  it("parses playlist urls", () => {
    expect(parseYouTubeUrl("https://www.youtube.com/playlist?list=PL123")).toEqual({
      kind: "playlist",
      playlistId: "PL123",
    });
  });

  it("parses video urls with playlist context", () => {
    expect(parseYouTubeUrl("https://www.youtube.com/watch?v=abc123&list=PL123")).toEqual({
      kind: "video",
      videoId: "abc123",
      playlistId: "PL123",
    });
  });

  it("rejects non-YouTube urls", () => {
    expect(parseYouTubeUrl("https://example.com/watch?v=abc123")).toBeNull();
  });
});
