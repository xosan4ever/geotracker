# Real API Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace synthetic data generation in GEOtracker with real API calls to ChatGPT, Perplexity, and Gemini, streamed to the frontend via SSE.

**Architecture:** Express backend on port 3001 handles sequential two-step detection (query → parse → check mention) for each platform/query/site combination, streaming results via SSE. Frontend reads the stream incrementally using fetch + ReadableStream and updates the results table in real time.

**Tech Stack:** Node.js + Express (backend), React + Vite (frontend), `openai` npm package (ChatGPT + Perplexity), `@google/generative-ai` (Gemini), SSE for streaming.

**Spec:** `docs/superpowers/specs/2026-03-19-real-api-integration-design.md`

---

## File Map

| Action | Path | Responsibility |
|---|---|---|
| Create | `server/package.json` | Server dependencies and scripts |
| Create | `server/.env.example` | Template for API keys |
| Create | `server/.env` | Actual API keys (git-ignored) |
| Create | `server/index.js` | Express server, SSE endpoint, CORS, startup validation |
| Create | `server/services/openai.js` | ChatGPT API client wrapper |
| Create | `server/services/perplexity.js` | Perplexity API client wrapper (openai-compatible) |
| Create | `server/services/gemini.js` | Gemini API client wrapper |
| Create | `server/utils/detect.js` | Two-step mention detection logic |
| Create | `vite.config.js` | Vite dev server proxy `/api` → port 3001 |
| Modify | `aeo-geo-tracker.jsx` | Replace `runCheck`/`rerunCheck` with SSE-based `executeCheck` |

---

## Task 1: Server scaffold

**Files:**
- Create: `.gitignore`
- Create: `server/package.json`
- Create: `server/.env.example`
- Create: `server/.env`

> **Note:** All shell commands assume Git Bash (not PowerShell/CMD). Use `rm` for deleting files; use forward slashes in paths.

- [ ] **Step 1: Initialize git repository and create `.gitignore`**

Run from project root:
```bash
git init
```

Create `.gitignore`:
```
node_modules/
server/.env
server/node_modules/
```

```bash
git add .gitignore aeo-geo-tracker.jsx
git commit -m "chore: initial commit with existing frontend"
```

- [ ] **Step 2: Create `server/package.json`**

```json
{
  "name": "geotracker-server",
  "version": "1.0.0",
  "type": "commonjs",
  "scripts": {
    "start": "node index.js",
    "dev": "node --watch index.js"
  },
  "dependencies": {
    "cors": "^2.8.5",
    "dotenv": "^16.0.0",
    "express": "^4.18.0",
    "openai": "^4.0.0",
    "@google/generative-ai": "^0.2.0"
  }
}
```

- [ ] **Step 3: Install dependencies**

Run from `server/`:
```bash
cd server && npm install
```
Expected: `node_modules/` created, no errors.

- [ ] **Step 4: Create `server/.env.example`**

```
OPENAI_KEY=sk-...
PERPLEXITY_KEY=pplx-...
GEMINI_KEY=AIza...
CORS_ORIGIN=http://localhost:5173
```

- [ ] **Step 5: Create `server/.env` with real keys**

Copy `.env.example` to `.env` and fill in actual API keys. Do not commit `.env`.

- [ ] **Step 6: Commit scaffold**

From project root:
```bash
git add server/package.json server/package-lock.json server/.env.example
git commit -m "feat: add Express server scaffold with dependencies"
```

---

## Task 2: OpenAI service (ChatGPT)

**Files:**
- Create: `server/services/openai.js`

- [ ] **Step 1: Create `server/services/openai.js`**

```js
const OpenAI = require("openai");

let client = null;

function init(apiKey) {
  client = new OpenAI({ apiKey });
}

async function chat(messages) {
  const res = await client.chat.completions.create({
    model: "gpt-4o-mini",
    messages,
    timeout: 30000,
  });
  return res.choices[0].message.content.trim();
}

module.exports = { init, chat };
```

- [ ] **Step 2: Smoke test manually**

Create a temporary `server/test-openai.js`:
```js
require("dotenv").config();
const svc = require("./services/openai");
svc.init(process.env.OPENAI_KEY);
svc.chat([{ role: "user", content: "Say hello in one word." }])
  .then(r => { console.log("OK:", r); process.exit(0); })
  .catch(e => { console.error("FAIL:", e.message); process.exit(1); });
```
Run: `node server/test-openai.js`
Expected: prints `OK: Hello` (or similar).

- [ ] **Step 3: Delete test file, commit service**

```bash
rm server/test-openai.js
git add server/services/
git commit -m "feat: add OpenAI (ChatGPT) service wrapper"
```

---

## Task 3: Perplexity service

**Files:**
- Create: `server/services/perplexity.js`

- [ ] **Step 1: Create `server/services/perplexity.js`**

```js
const OpenAI = require("openai");

let client = null;

function init(apiKey) {
  client = new OpenAI({
    apiKey,
    baseURL: "https://api.perplexity.ai",
    timeout: 30000,
  });
}

async function chat(messages) {
  const res = await client.chat.completions.create({
    model: "llama-3.1-sonar-small-128k-online",
    messages,
  });
  return res.choices[0].message.content.trim();
}

module.exports = { init, chat };
```

- [ ] **Step 2: Smoke test manually**

Create `server/test-perplexity.js`:
```js
require("dotenv").config();
const svc = require("./services/perplexity");
svc.init(process.env.PERPLEXITY_KEY);
svc.chat([{ role: "user", content: "Say hello in one word." }])
  .then(r => { console.log("OK:", r); process.exit(0); })
  .catch(e => { console.error("FAIL:", e.message); process.exit(1); });
```
Run: `node server/test-perplexity.js`
Expected: prints `OK: ...`

- [ ] **Step 3: Delete test file, commit**

```bash
rm server/test-perplexity.js
git add server/services/perplexity.js
git commit -m "feat: add Perplexity service wrapper"
```



---

## Task 4: Gemini service

**Files:**
- Create: `server/services/gemini.js`

- [ ] **Step 1: Create `server/services/gemini.js`**

```js
const { GoogleGenerativeAI } = require("@google/generative-ai");

let model = null;

function init(apiKey) {
  const genAI = new GoogleGenerativeAI(apiKey);
  model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
}

async function chat(messages) {
  // Convert OpenAI-style messages to Gemini format
  // Gemini expects: history (prior turns) + current message
  const history = messages.slice(0, -1).map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const lastMessage = messages[messages.length - 1].content;

  const chatSession = model.startChat({ history });
  const result = await chatSession.sendMessage(lastMessage);
  return result.response.text().trim();
}

module.exports = { init, chat };
```

- [ ] **Step 2: Smoke test manually**

Create `server/test-gemini.js`:
```js
require("dotenv").config();
const svc = require("./services/gemini");
svc.init(process.env.GEMINI_KEY);
svc.chat([{ role: "user", content: "Say hello in one word." }])
  .then(r => { console.log("OK:", r); process.exit(0); })
  .catch(e => { console.error("FAIL:", e.message); process.exit(1); });
```
Run: `node server/test-gemini.js`
Expected: prints `OK: ...`

- [ ] **Step 3: Delete test file, commit**

```bash
rm server/test-gemini.js
git add server/services/gemini.js
git commit -m "feat: add Gemini service wrapper"
```



---

## Task 5: Two-step mention detection

**Files:**
- Create: `server/utils/detect.js`

- [ ] **Step 1: Create `server/utils/detect.js`**

```js
/**
 * Two-step mention detection.
 * @param {object} service - { chat: async (messages) => string }
 * @param {string} query   - User search query (step 1 prompt)
 * @param {string} site    - Domain to check for mention
 * @returns {{ mentioned: boolean, position: number|null, snippet: string|null, freq: null }}
 */
async function detect(service, query, site) {
  // Step 1: get the AI's response to the query
  const step1Response = await service.chat([
    { role: "user", content: query },
  ]);

  // Step 2: ask the same model if site is mentioned
  const step2Prompt = `Here is an AI response text:\n"""\n${step1Response}\n"""\n\nIs the site or brand "${site}" mentioned in this text?\nReply with JSON only, no markdown fences:\n{"mentioned": true/false, "position": N or null, "snippet": "quote" or null}\n\n"position" is your best-effort estimate of the ordinal rank of this site/brand among all tools, services, or sources named in the text (1 = first mentioned). Return null if no clear ranking is discernible.`;

  const step2Response = await service.chat([
    { role: "user", content: step2Prompt },
  ]);

  const parsed = parseDetectionResponse(step2Response, site);
  return { ...parsed, freq: null };
}

function parseDetectionResponse(raw, site) {
  let text = raw.trim();
  // Strip markdown fences if present
  text = text.replace(/^```json?\s*/i, "").replace(/\s*```$/, "").trim();

  try {
    const obj = JSON.parse(text);
    return {
      mentioned: Boolean(obj.mentioned),
      position: typeof obj.position === "number" ? obj.position : null,
      snippet: typeof obj.snippet === "string" && obj.snippet ? obj.snippet : null,
    };
  } catch {
    console.warn(`[detect] JSON parse failed for site "${site}". Raw: ${raw.slice(0, 120)}`);
    return { mentioned: false, position: null, snippet: null };
  }
}

module.exports = { detect };
```

- [ ] **Step 2: Smoke test detect with a real service**

Create `server/test-detect.js`:
```js
require("dotenv").config();
const openaiSvc = require("./services/openai");
const { detect } = require("./utils/detect");
openaiSvc.init(process.env.OPENAI_KEY);

detect(openaiSvc, "best seo tools for small business", "ahrefs.com")
  .then(r => { console.log("OK:", JSON.stringify(r, null, 2)); process.exit(0); })
  .catch(e => { console.error("FAIL:", e.message); process.exit(1); });
```
Run: `node server/test-detect.js`
Expected: prints JSON with `mentioned`, `position`, `snippet`, `freq` fields. No crash.

- [ ] **Step 3: Delete test file, commit**

```bash
rm server/test-detect.js
git add server/utils/
git commit -m "feat: add two-step mention detection utility"
```

---

## Task 6: Express server with SSE endpoint

**Files:**
- Create: `server/index.js`

- [ ] **Step 1: Create `server/index.js`**

```js
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const openaiSvc = require("./services/openai");
const perplexitySvc = require("./services/perplexity");
const geminiSvc = require("./services/gemini");
const { detect } = require("./utils/detect");

const app = express();
app.use(express.json());
app.use(cors({ origin: process.env.CORS_ORIGIN || "http://localhost:5173" }));

// --- Platform setup & startup validation ---
const PLATFORMS = [
  { id: "chatgpt",    label: "ChatGPT",    envKey: "OPENAI_KEY",      svc: openaiSvc },
  { id: "perplexity", label: "Perplexity", envKey: "PERPLEXITY_KEY",  svc: perplexitySvc },
  { id: "gemini",     label: "Gemini",     envKey: "GEMINI_KEY",      svc: geminiSvc },
];

const disabled = new Set();

for (const p of PLATFORMS) {
  const key = process.env[p.envKey];
  if (!key) {
    console.warn(`WARN: ${p.envKey} not set — ${p.label} platform disabled`);
    disabled.add(p.id);
  } else {
    p.svc.init(key);
  }
}

// --- SSE helpers ---
function sseWrite(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// --- /api/check endpoint ---
app.post("/api/check", async (req, res) => {
  const { sites, queries } = req.body;
  if (!Array.isArray(sites) || !Array.isArray(queries) || !sites.length || !queries.length) {
    return res.status(400).send("sites and queries must be non-empty arrays");
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  // Total stream timeout: 10 minutes
  const streamTimeout = setTimeout(() => {
    sseWrite(res, "done", {});
    res.end();
  }, 10 * 60 * 1000);

  try {
    for (const platform of PLATFORMS) {
      if (disabled.has(platform.id)) {
        // Emit platform-level error for all (query, site) pairs
        for (const query of queries) {
          for (const site of sites) {
            sseWrite(res, "error", {
              platform: platform.id, query, site,
              message: `${platform.label} API key not configured`,
            });
          }
        }
        continue;
      }

      for (const query of queries) {
        for (const site of sites) {
          try {
            const result = await detect(platform.svc, query, site);
            // Sanitize snippet: remove newlines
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
```

- [ ] **Step 2: Start server and verify it boots**

```bash
cd server && npm run dev
```
Expected output:
```
GEOtracker server running on port 3001
```
(WARN lines for any missing API keys are expected if not all keys are set.)

- [ ] **Step 3: Test endpoint with curl**

In a separate terminal:
```bash
curl -N -X POST http://localhost:3001/api/check \
  -H "Content-Type: application/json" \
  -d '{"sites":["ahrefs.com"],"queries":["best seo tool"]}' \
  --no-buffer
```
Expected: SSE events stream in, ending with `event: done`.

- [ ] **Step 4: Commit**

```bash
git add server/index.js
git commit -m "feat: add Express SSE endpoint for AI mention checking"
```

---

## Task 7: Vite proxy configuration

**Files:**
- Create: `vite.config.js` (at project root)

- [ ] **Step 1: Check if `package.json` exists at root**

If there is no `package.json` at the project root, the frontend needs to be initialised. Run:
```bash
ls d:/Projects/claude_aeo_geo/package.json 2>/dev/null && echo EXISTS || echo MISSING
```

If MISSING, create a minimal frontend package.json:
```json
{
  "name": "geotracker-frontend",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build"
  },
  "dependencies": {
    "react": "^18.0.0",
    "react-dom": "^18.0.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.0.0",
    "vite": "^5.0.0"
  }
}
```
Then run `npm install` at project root.

- [ ] **Step 2: Create `vite.config.js`**

```js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
});
```

- [ ] **Step 3: Commit**

```bash
git add vite.config.js
git commit -m "feat: add Vite proxy for /api → Express server"
```

---

## Task 8: Update `aeo-geo-tracker.jsx`

**Files:**
- Modify: `aeo-geo-tracker.jsx`

> **Important:** Steps 1 and 5 must be applied in the **same editing session** — Step 1 removes `STEPS`/`step` from state, and Step 5 removes the `STEPS` reference from JSX. If only Step 1 is applied and saved, the component will throw a `ReferenceError` on `STEPS` until Step 5 is also done.

- [ ] **Step 1: Remove `step`, `STEPS`, `timer` — add `progress`**

Find and remove these lines:
```js
const [step, setStep] = useState(0);
const timer = useRef(null);
```
```js
const STEPS = ["Запрашиваем ChatGPT…", "Запрашиваем Perplexity…", "Запрашиваем Gemini…", "Анализируем ответы…", "Готово"];
```

Add after the `const [history, setHistory] = useState([]);` line:
```js
const [progress, setProgress] = useState(null);
// shape: { count, total, platform, site, query }
```

- [ ] **Step 2: Add `executeCheck` function**

Add after the existing `addQuery` function and before `runCheck`:

```js
const executeCheck = async (checkSites, checkQueries) => {
  const resp = await fetch("/api/check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sites: checkSites, queries: checkQueries }),
  });
  if (!resp.ok) {
    const msg = await resp.text();
    setLoading(false);
    alert(`Ошибка сервера: ${msg}`);
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let firstResult = true;
  let count = 0;
  const total = PLATFORMS.length * checkQueries.length * checkSites.length;
  const accumulated = {};

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();

      let eventType = null;
      for (const line of lines) {
        if (line.startsWith("event:")) { eventType = line.slice(6).trim(); continue; }
        if (line.startsWith("data:") && eventType) {
          const payload = JSON.parse(line.slice(5).trim());

          if (eventType === "result") {
            const { platform, query, site, ...data } = payload;
            if (!accumulated[site]) accumulated[site] = {};
            if (!accumulated[site][query]) accumulated[site][query] = {};
            accumulated[site][query][platform] = data;
            setResults({ data: structuredClone(accumulated), ts: null, sites: checkSites, queries: checkQueries });
            if (firstResult) { setActiveTab("results"); firstResult = false; }
            count++;
            setProgress({ count, total, platform, site, query });
          }

          if (eventType === "error") {
            count++;
            setProgress({ count, total,
              platform: payload.platform,
              site: payload.site ?? "—",
              query: payload.query ?? "—" });
            console.warn("Check error:", payload.message);
          }

          if (eventType === "done") {
            const ts = new Date().toLocaleString("ru");
            const snap = { data: structuredClone(accumulated), ts, sites: [...checkSites], queries: [...checkQueries] };
            setResults(snap);
            setHistory(h => [snap, ...h].slice(0, 10));
            setLoading(false);
          }

          eventType = null;
        }
      }
    }
  } catch (err) {
    setLoading(false);
    alert("Соединение прервано. Показаны частичные результаты.");
  }
};
```

- [ ] **Step 3: Replace `runCheck`**

Replace the entire `runCheck` function with:
```js
const runCheck = async () => {
  if (!sites.length || !queries.length) return;
  setLoading(true); setResults(null); setHistIdx(null); setExpanded(null); setProgress(null);
  await executeCheck(sites, queries);
};
```

- [ ] **Step 4: Replace `rerunCheck`**

Replace the entire `rerunCheck` function with:
```js
const rerunCheck = async (h) => {
  setSites([...h.sites]);
  setQueries([...h.queries]);
  setLoading(true); setResults(null); setHistIdx(null); setExpanded(null); setProgress(null);
  await executeCheck(h.sites, h.queries);
};
```

- [ ] **Step 5: Update run button JSX — do this in the same edit session as Step 1**

Find the run button JSX:
```jsx
{loading ? <><div className="spin"/><span>{STEPS[Math.min(step, STEPS.length-1)]}</span></> : "▶ Запустить проверку"}
```

Replace with:
```jsx
{loading
  ? <><div className="spin"/><span>{progress ? `${progress.platform}: ${progress.site} (${progress.count}/${progress.total})` : "Подключение…"}</span></>
  : "▶ Запустить проверку"}
```

- [ ] **Step 6: Guard the timestamp display against null `ts` during streaming**

Find:
```jsx
{results && !loading && (
  <span style={{ fontSize: 12, color: "var(--color-text-tertiary)" }}>
    Обновлено: {results.ts} —{" "}
```

Replace with:
```jsx
{results && !loading && results.ts && (
  <span style={{ fontSize: 12, color: "var(--color-text-tertiary)" }}>
    Обновлено: {results.ts} —{" "}
```

- [ ] **Step 7: Commit**

```bash
git add aeo-geo-tracker.jsx
git commit -m "feat: replace synthetic data with real SSE-based executeCheck"
```

---

## Task 9: End-to-end smoke test

- [ ] **Step 1: Start the backend**

```bash
cd server && npm run dev
```
Confirm: `GEOtracker server running on port 3001`

- [ ] **Step 2: Start the frontend**

In a new terminal at project root:
```bash
npm run dev
```
Confirm: Vite dev server starts, opens `http://localhost:5173`

- [ ] **Step 3: Run a check in the browser**

1. Open `http://localhost:5173`
2. The demo sites (`semrush.com`, `ahrefs.com`, `moz.com`) and queries should be pre-filled
3. Click "▶ Запустить проверку"
4. Confirm:
   - Button shows `ChatGPT: semrush.com (1/9)` style progress
   - Tab switches to "Результаты" after first result arrives
   - Table populates incrementally as results stream in
   - After ~1-3 minutes, all 9 cells are filled (3 platforms × 3 sites × 1 query, or however many queries)
   - Timestamp appears in the setup tab after completion
   - History tab shows the completed check

- [ ] **Step 4: Verify error handling**

Temporarily remove one API key from `server/.env`, restart server. Run a check. Confirm the disabled platform's cells show `✗ нет` or remain empty without crashing the app.

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "feat: GEOtracker real API integration complete"
```
