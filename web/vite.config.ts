import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue()],
  server: {
    // The browser only ever talks to our backend, so API keys never reach it.
    // Port 3000 matches PORT in .env.example.
    proxy: { "/api": "http://localhost:3000" },
  },
});
