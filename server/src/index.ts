import { existsSync } from "node:fs";
import { resolve } from "node:path";
import dotenv from "dotenv";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createGroqAdvisor } from "./llm/groq.js";
import { createOwmClient } from "./weather/owm.js";

// Single .env at the repo root. In Docker the variables come from compose instead.
dotenv.config({ path: resolve(import.meta.dirname, "../../.env"), quiet: true });

let config;
try {
  config = loadConfig(process.env);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

// Same relative path from src/ (dev) and dist/ (production build).
const webDist = resolve(import.meta.dirname, "../../web/dist");

const app = createApp({
  weather: createOwmClient({ apiKey: config.OPENWEATHER_API_KEY }),
  advisor: createGroqAdvisor({ apiKey: config.GROQ_API_KEY, model: config.GROQ_MODEL }),
  staticDir: existsSync(webDist) ? webDist : undefined,
});

app.listen(config.PORT, () => {
  console.log(`Server listening on http://localhost:${config.PORT} (Groq model: ${config.GROQ_MODEL})`);
});
