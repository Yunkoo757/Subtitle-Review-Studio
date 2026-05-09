import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
    plugins: [react()],
    server: {
      proxy: {
        "/api/youtube/captions": {
          target: "http://localhost:8789",
          changeOrigin: true,
        },
        "/api/youtube/playlist": {
          target: "http://localhost:8789",
          changeOrigin: true,
        },
        "/api/youtube/channel-playlists": {
          target: "http://localhost:8789",
          changeOrigin: true,
        },
      },
    },
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: "./src/test/setup.ts",
    },
});
