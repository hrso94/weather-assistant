import express from "express";

/**
 * Builds the Express app without starting a server, so integration tests can
 * exercise it in-process (with mocked external APIs) without binding a port.
 */
export function createApp() {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  return app;
}
