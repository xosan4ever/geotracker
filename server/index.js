require("dotenv").config();
const express = require("express");
const cors = require("cors");
const openaiSvc = require("./services/openai");
const perplexitySvc = require("./services/perplexity");
const geminiSvc = require("./services/gemini");
const yandexSvc = require("./services/yandex");
const { detect } = require("./utils/detect");

const app = express();
app.use(express.json());
app.use(cors({ origin: process.env.CORS_ORIGIN || "http://localhost:5173" }));

const PLATFORMS = [
  { id: "chatgpt",    label: "ChatGPT",    envKey: "OPENAI_KEY",      svc: openaiSvc },
  { id: "perplexity", label: "Perplexity", envKey: "PERPLEXITY_KEY",  svc: perplexitySvc },
  { id: "gemini",     label: "Gemini",     envKey: "GEMINI_KEY",      svc: geminiSvc },
  { id: "yandex",     label: "YandexGPT",  envKey: "YANDEX_KEY",      svc: yandexSvc },
];

const disabled = new Set();

for (const p of PLATFORMS) {
  const key = process.env[p.envKey];
  if (!key || key.includes("...")) {
    console.warn(`WARN: ${p.envKey} not set — ${p.label} platform disabled`);
    disabled.add(p.id);
  } else {
    p.svc.init(key);
  }
}

function sseWrite(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

app.post("/api/check", async (req, res) => {
  const { sites = [], brands = [], queries, platforms: requestedPlatforms } = req.body;
  if (!Array.isArray(sites) || !Array.isArray(brands) || !Array.isArray(queries) || (!sites.length && !brands.length) || !queries.length) {
    return res.status(400).send("queries and at least one site or brand must be provided");
  }
  const allEntities = [...sites, ...brands];
  const activePlatforms = Array.isArray(requestedPlatforms) && requestedPlatforms.length
    ? PLATFORMS.filter(p => requestedPlatforms.includes(p.id))
    : PLATFORMS;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const streamTimeout = setTimeout(() => {
    sseWrite(res, "done", {});
    res.end();
  }, 10 * 60 * 1000);

  try {
    for (const platform of activePlatforms) {
      if (disabled.has(platform.id)) {
        for (const query of queries) {
          for (const site of allEntities) {
            sseWrite(res, "error", {
              platform: platform.id, query, site,
              message: `${platform.label} API key not configured`,
            });
          }
        }
        continue;
      }

      for (const query of queries) {
        for (const site of allEntities) {
          try {
            const result = await detect(platform.svc, query, site);
            if (result.snippet) {
              result.snippet = result.snippet.replace(/[\r\n]+/g, " ");
            }
            sseWrite(res, "result", { platform: platform.id, query, site, ...result });
          } catch (err) {
            sseWrite(res, "error", {
              platform: platform.id, query, site,
              message: err.message || "Unknown error",
            });
          }
        }
      }
    }
  } finally {
    clearTimeout(streamTimeout);
    sseWrite(res, "done", {});
    res.end();
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`GEOtracker server running on port ${PORT}`));
