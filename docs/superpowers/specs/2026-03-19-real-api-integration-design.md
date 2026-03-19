# Design: Real API Integration for GEOtracker

**Date:** 2026-03-19
**Status:** Approved

## Overview

Replace synthetic data generation in GEOtracker with real API calls to ChatGPT, Perplexity, and Gemini. Results stream to the frontend in real-time via Server-Sent Events as sequential detection completes.

## Architecture

### Project Structure

```
d:\Projects\claude_aeo_geo\
├── server/
│   ├── index.js              # Express server, port 3001
│   ├── services/
│   │   ├── openai.js         # ChatGPT via openai npm package (gpt-4o-mini)
│   │   ├── perplexity.js     # Perplexity via openai-compatible API
│   │   └── gemini.js         # Gemini via @google/generative-ai (gemini-1.5-flash)
│   ├── utils/
│   │   └── detect.js         # Two-step mention detection logic
│   ├── .env                  # OPENAI_KEY, PERPLEXITY_KEY, GEMINI_KEY
│   └── package.json
└── src/
    └── aeo-geo-tracker.jsx   # Frontend — minimal changes to runCheck only
```

Frontend and backend live in the same repository. Frontend runs separately (Vite, port 5173), server runs on port 3001. In development, Vite proxies `/api` to the server via `vite.config.js`.

### server/package.json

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

## Backend

### Endpoint

`POST /api/check`
Body: `{ sites: string[], queries: string[] }`
Response: SSE stream (`Content-Type: text/event-stream`)

### CORS

Express uses the `cors` npm package. In development, allow `http://localhost:5173`. Origin is configurable via `CORS_ORIGIN` env var (defaults to `http://localhost:5173`).

### API Key Validation

API keys are validated at server startup (before accepting any requests). For each platform, if the key is missing:
- Log a warning: `"WARN: PERPLEXITY_KEY not set — Perplexity platform disabled"`
- Mark that platform as disabled
- When a check request arrives, emit error events for all disabled platform results immediately rather than attempting API calls

### Processing Order

Sequential, in this order:

```
for each platform (chatgpt → perplexity → gemini):
  if platform disabled → emit error events for all (query, site) pairs, continue
  for each query:
    for each site:
      step 1: send query to platform → get response text
      step 2: ask model: is {site} mentioned in this text?
      → emit SSE result event
```

### Two-Step Detection (detect.js)

**Step 1** — send the user query verbatim to the platform model.

**Step 2** — send a detection prompt to the **same model** as step 1. For Perplexity's online model, this means step 2 also hits the web — this overhead is accepted.

Step 2 prompt:
```
Here is an AI response text:
"""<step 1 response text>"""

Is the site or brand "<site>" mentioned in this text?
Reply with JSON only, no markdown fences:
{"mentioned": true/false, "position": N or null, "snippet": "quote" or null}

"position" is your best-effort estimate of the ordinal rank of this site/brand among all tools, services, or sources named in the text (1 = first mentioned). Return null if no clear ranking is discernible.
```

**JSON parsing fallback:** If the step 2 response cannot be parsed as valid JSON, `detect.js` strips backtick fences and retries `JSON.parse`. If still invalid, returns `{ mentioned: false, position: null, snippet: null }` and logs a warning. Does not emit an error event for parse failures — result is treated as "not mentioned."

**`position` semantics:** Best-effort LLM estimate. Acceptable values are `null` when the model cannot determine a clear rank.

The detect function signature:
```js
async function detect(service, query, site)
// returns { mentioned, position, snippet, freq: null }
```

`freq` is always `null` for real results (synthetic metric removed).

### API Clients

| Platform | Package | Step 1 model | Step 2 model |
|---|---|---|---|
| ChatGPT | `openai` | `gpt-4o-mini` | same |
| Perplexity | `openai` (custom baseURL: `https://api.perplexity.ai`) | `llama-3.1-sonar-small-128k-online` | same |
| Gemini | `@google/generative-ai` | `gemini-1.5-flash` | same |

### SSE Event Format

Two error subtypes:

```
# Platform-level error (e.g., missing API key, network failure for entire platform)
event: error
data: {"platform":"perplexity","query":null,"site":null,"message":"API key missing"}

# Result-level error (e.g., single request failed)
event: error
data: {"platform":"chatgpt","query":"best seo tool","site":"example.com","message":"rate limit exceeded"}

# Successful result
event: result
data: {"platform":"chatgpt","query":"best seo tool","site":"example.com","mentioned":true,"position":2,"snippet":"...","freq":null}

# Stream complete
event: done
data: {}
```

All fields are always present. `query` and `site` are `null` for platform-level errors.

### Timeouts

- **Per API request:** 30 seconds
- **Total stream:** 10 minutes. If the stream is still open after 10 minutes, the server emits `event: done` and closes the connection.

### SSE Payload Sanitization

Before emitting any `event: result`, the `snippet` field is sanitized: newlines (`\n`, `\r`) are replaced with a space. This prevents a multi-line snippet from splitting the JSON `data:` payload across SSE lines and breaking the frontend parser.

### Error Handling

- Per-result errors emit `event: error` and do not abort the stream
- Stream always ends with `event: done`

## Frontend Changes

`runCheck` and `rerunCheck` are both updated — they share the same internal `executeCheck(sites, queries)` helper. All other components (result tables, history, `siteSummary`, cards) are unchanged because `results.data` structure stays identical: `data[site][query][platform]`.

`step` integer state, `STEPS` array, and `timer` ref are removed. `progress` state replaces them.

### New state

```js
const [progress, setProgress] = useState(null);
// shape: { count: number, total: number, platform: string, site: string, query: string }
```

### runCheck and rerunCheck

`rerunCheck` no longer calls `setActiveTab("setup")` — that line is removed. Both functions delegate to `executeCheck`:

```js
const runCheck = async () => {
  if (!sites.length || !queries.length) return;
  setLoading(true); setResults(null); setHistIdx(null); setExpanded(null); setProgress(null);
  await executeCheck(sites, queries);
};

const rerunCheck = async (h) => {
  setSites([...h.sites]);
  setQueries([...h.queries]);
  setLoading(true); setResults(null); setHistIdx(null); setExpanded(null); setProgress(null);
  await executeCheck(h.sites, h.queries);
};
```

### executeCheck(sites, queries)

Defined inside the component, closing over all state setters. Uses a plain mutable `accumulated` object to collect results — React state is only updated via snapshots, not per-field merges, to avoid stale closure issues.

```js
const executeCheck = async (sites, queries) => {
  const resp = await fetch('/api/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sites, queries }),
  });
  if (!resp.ok) {
    const msg = await resp.text();
    setLoading(false);
    alert(`Ошибка сервера: ${msg}`);
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let firstResult = true;
  let count = 0;
  const total = PLATFORMS.length * queries.length * sites.length;
  const accumulated = {}; // plain object, mutated directly

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();

      let eventType = null;
      for (const line of lines) {
        if (line.startsWith('event:')) { eventType = line.slice(6).trim(); continue; }
        if (line.startsWith('data:') && eventType) {
          const payload = JSON.parse(line.slice(5).trim());

          if (eventType === 'result') {
            const { platform, query, site, ...data } = payload;
            if (!accumulated[site]) accumulated[site] = {};
            if (!accumulated[site][query]) accumulated[site][query] = {};
            accumulated[site][query][platform] = data;
            setResults({ data: structuredClone(accumulated), ts: null, sites, queries });
            if (firstResult) { setActiveTab('results'); firstResult = false; }
            count++;
            setProgress({ count, total, platform, site, query });
          }

          if (eventType === 'error') {
            count++;
            setProgress({ count, total,
              platform: payload.platform,
              site: payload.site ?? '—',
              query: payload.query ?? '—' });
            console.warn('Check error:', payload.message);
          }

          if (eventType === 'done') {
            const ts = new Date().toLocaleString('ru');
            const snap = { data: structuredClone(accumulated), ts, sites: [...sites], queries: [...queries] };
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
    alert('Соединение прервано. Показаны частичные результаты.');
  }
};
```

### Progress Indicator (run button)

```jsx
{loading
  ? `${progress?.platform ?? '…'}: ${progress?.site ?? ''} (${progress?.count ?? 0} / ${progress?.total ?? '?'})`
  : "▶ Запустить проверку"}
```

### Vite Proxy (vite.config.js)

```js
export default {
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      }
    }
  }
}
```

Vite correctly streams `text/event-stream` responses without buffering.

## Data Model Compatibility

`freq` field changes from a synthetic float to `null` — the "Avg Frequency" column will display "—" for all real results. Acceptable; the field can be populated later if a real frequency metric is defined.

## Out of Scope

- Authentication / multi-user support
- Result persistence (database)
- Parallel request mode
- Frontend API key management UI
