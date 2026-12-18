import { resolve } from "node:path";
import vue from "@vitejs/plugin-vue";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // Reads PORT from the same root .env as the backend. Only the proxy target
  // uses it; no variable from that file is exposed to the browser.
  const { PORT = "3000" } = loadEnv(mode, resolve(import.meta.dirname, ".."), "");
  return {
    plugins: [vue()],
    server: {
      // The browser only ever talks to our backend, so API keys never reach it.
      proxy: { "/api": `http://localhost:${PORT}` },
    },
  };
});
