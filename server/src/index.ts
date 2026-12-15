import { resolve } from "node:path";
import dotenv from "dotenv";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

// Single .env at the repo root, shared by local dev and docker compose.
dotenv.config({ path: resolve(import.meta.dirname, "../../.env"), quiet: true });

let config;
try {
  config = loadConfig(process.env);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

createApp().listen(config.PORT, () => {
  console.log(`Server listening on http://localhost:${config.PORT}`);
});
