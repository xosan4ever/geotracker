import { useState } from "react";

const PLATFORMS = [
  { id: "chatgpt",    label: "ChatGPT",    color: "#10a37f", bg: "rgba(16,163,127,0.08)",  icon: "✦" },
  { id: "perplexity", label: "Perplexity", color: "#7c5cdb", bg: "rgba(124,92,219,0.08)", icon: "◈" },
  { id: "gemini",     label: "Gemini",     color: "#4285f4", bg: "rgba(66,133,244,0.08)",  icon: "◆" },
  { id: "yandex",     label: "YandexGPT",  color: "#fc3f1d", bg: "rgba(252,63,29,0.08)",   icon: "Я" },
];

const DEMO_SITES   = ["semrush.com", "ahrefs.com", "moz.com"];
const DEMO_QUERIES = [
  "лучший seo инструмент для малого бизнеса",
  "как выбрать crm систему",
  "топ сервисов аналитики сайта",
];

const SNIPPETS = [
  (s) => `По мнению экспертов, ${s} — одно из ведущих решений в этой нише.`,
  (s) => `${s} выделяется широким функционалом и активно рекомендуется специалистами.`,
  (s) => `Среди инструментов класса ${s} ценится за простоту и надёжность.`,
  (s) => `Профессионалы отрасли часто называют ${s} оптимальным выбором.`,
];

function rng(seed, n) { return Math.abs(Math.sin(seed * n + n) * 99991) % 1; }

function genResult(query, site, platform) {
  const seed = [...(query + site + platform)].reduce((a, c) => a + c.charCodeAt(0), 0);
  const mentioned = rng(seed, 1) > 0.32;
  const position  = mentioned ? Math.floor(rng(seed, 2) * 5) + 1 : null;
  const snippet   = mentioned ? SNIPPETS[Math.floor(rng(seed, 3) * SNIPPETS.length)](site) : null;
  const freq      = mentioned ? +(rng(seed, 4) * 0.7 + 0.1).toFixed(2) : 0;
  return { mentioned, position, snippet, freq };
}

function avg(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null; }
const rateColor = (r) => r > 60 ? "#10b981" : r > 30 ? "#f59e0b" : "#ef4444";

function siteSummary(site, queries, data) {
  const rows = [];
  for (const q of queries)
    for (const p of PLATFORMS) {
      const r = data[site]?.[q]?.[p.id];
      if (r) rows.push(r);
    }
  const mentionRate = rows.length ? Math.round(rows.filter(r => r.mentioned).length / rows.length * 100) : 0;
  const positions   = rows.map(r => r.position).filter(Boolean);
  const avgPos      = positions.length ? avg(positions).toFixed(1) : "—";
  const freqArr     = rows.map(r => r.freq).filter(f => f > 0);
  const avgFreq     = freqArr.length ? avg(freqArr).toFixed(2) : "—";
  return { mentionRate, avgPos, avgFreq };
}

export default function App() {
  const [sites,      setSites]      = useState([]);
  const [siteInput,  setSiteInput]  = useState("");
  const [brands,     setBrands]     = useState([]);
  const [brandInput, setBrandInput] = useState("");
  const [queries,    setQueries]    = useState([]);
  const [queryInput, setQueryInput] = useState("");
  const [results,    setResults]    = useState(null);
  const [loading,    setLoading]    = useState(false);
  const [activeTab,  setActiveTab]  = useState("setup");
  const [expanded,   setExpanded]   = useState(null);
  const [history,    setHistory]    = useState([]);
  const [histIdx,    setHistIdx]    = useState(null);
  const [progress,   setProgress]   = useState(null);
  const [activePlatforms, setActivePlatforms] = useState([]);

  const displayed = histIdx !== null ? history[histIdx] : results;

  const addSite = () => {
    const s = siteInput.trim().replace(/^https?:\/\//, "").replace(/\/$/, "");
    if (s && !sites.includes(s)) setSites(p => [...p, s]);
    setSiteInput("");
  };
  const addBrand = () => {
    const b = brandInput.trim();
    if (b && !brands.includes(b)) setBrands(p => [...p, b]);
    setBrandInput("");
  };
  const addQuery = () => {
    const q = queryInput.trim();
    if (q && !queries.includes(q)) setQueries(p => [...p, q]);
    setQueryInput("");
  };

  const executeCheck = async (checkSites, checkBrands, checkQueries) => {
    const resp = await fetch("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sites: checkSites, brands: checkBrands, queries: checkQueries, platforms: activePlatforms }),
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
    const allEntities = [...checkSites, ...checkBrands];
    const total = activePlatforms.length * checkQueries.length * allEntities.length;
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
              setResults({ data: structuredClone(accumulated), ts: null, sites: checkSites, brands: checkBrands, queries: checkQueries });
              if (firstResult) { setActiveTab("results"); firstResult = false; }
              count++;
              setProgress({ count, total, platform, site, query });
            }

            if (eventType === "error") {
              const { platform, query, site, message } = payload;
              if (site && query) {
                if (!accumulated[site]) accumulated[site] = {};
                if (!accumulated[site][query]) accumulated[site][query] = {};
                accumulated[site][query][platform] = { error: true, message, mentioned: false, position: null, snippet: null, freq: null };
                setResults({ data: structuredClone(accumulated), ts: null, sites: checkSites, brands: checkBrands, queries: checkQueries });
                if (firstResult) { setActiveTab("results"); firstResult = false; }
              }
              count++;
              setProgress({ count, total, platform, site: site ?? "—", query: query ?? "—" });
            }

            if (eventType === "done") {
              const ts = new Date().toLocaleString("ru");
              const snap = { data: structuredClone(accumulated), ts, sites: [...checkSites], brands: [...checkBrands], queries: [...checkQueries] };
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

  const runCheck = async () => {
    if ((!sites.length && !brands.length) || !queries.length) return;
    setLoading(true); setResults(null); setHistIdx(null); setExpanded(null); setProgress(null);
    await executeCheck(sites, brands, queries);
  };

  const rerunCheck = async (h) => {
    setSites([...h.sites]);
    setBrands([...(h.brands || [])]);
    setQueries([...h.queries]);
    setLoading(true); setResults(null); setHistIdx(null); setExpanded(null); setProgress(null);
    await executeCheck(h.sites, h.brands || [], h.queries);
  };

  const css = `
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap');
    *{box-sizing:border-box;margin:0;padding:0}
    .tag{display:inline-flex;align-items:center;gap:6px;background:var(--color-background-secondary);border:0.5px solid var(--color-border-tertiary);border-radius:6px;padding:3px 10px;font-size:12px;color:var(--color-text-secondary)}
    .tag button{background:none;border:none;cursor:pointer;color:var(--color-text-tertiary);font-size:15px;line-height:1}
    .tag button:hover{color:var(--color-text-danger)}
    .card{background:var(--color-background-primary);border:0.5px solid var(--color-border-tertiary);border-radius:12px;padding:20px 24px}
    .tab{background:none;border:none;cursor:pointer;font-size:13px;padding:7px 16px;border-radius:8px;color:var(--color-text-secondary);transition:all .15s;font-family:inherit}
    .tab.on{background:var(--color-background-primary);color:var(--color-text-primary);border:0.5px solid var(--color-border-tertiary)}
    .tab:hover:not(.on){background:var(--color-background-secondary)}
    .tin{background:var(--color-background-secondary);border:0.5px solid var(--color-border-tertiary);color:var(--color-text-primary);padding:8px 12px;border-radius:8px;font-size:13px;outline:none;transition:border-color .15s;font-family:inherit}
    .tin:focus{border-color:var(--color-border-primary)}
    .add{background:var(--color-background-secondary);border:0.5px solid var(--color-border-tertiary);color:var(--color-text-primary);padding:8px 14px;border-radius:8px;font-size:13px;cursor:pointer;font-family:inherit;transition:background .15s}
    .add:hover{background:var(--color-background-tertiary)}
    .run{background:var(--color-text-primary);color:var(--color-background-primary);border:none;padding:10px 28px;border-radius:8px;font-size:13px;font-weight:500;cursor:pointer;transition:opacity .15s;display:flex;align-items:center;gap:8px;font-family:inherit}
    .run:hover:not(:disabled){opacity:.82}
    .run:disabled{opacity:.38;cursor:not-allowed}
    .rt{width:100%;border-collapse:collapse}
    .rt th{text-align:left;padding:10px 14px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--color-text-tertiary);border-bottom:0.5px solid var(--color-border-tertiary);font-weight:500}
    .rt td{padding:11px 14px;border-bottom:0.5px solid var(--color-border-tertiary);vertical-align:middle}
    .rt tr:last-child td{border-bottom:none}
    .rt tbody tr:hover td{background:var(--color-background-secondary);cursor:pointer}
    .yes{background:var(--color-background-success);color:var(--color-text-success);border:0.5px solid var(--color-border-success);padding:2px 9px;border-radius:12px;font-size:11px;font-weight:500}
    .no{background:var(--color-background-danger);color:var(--color-text-danger);border:0.5px solid var(--color-border-danger);padding:2px 9px;border-radius:12px;font-size:11px}
    .pos{background:var(--color-background-info);color:var(--color-text-info);border:0.5px solid var(--color-border-info);padding:2px 7px;border-radius:10px;font-size:11px;font-weight:500;margin-left:5px}
    .spin{width:15px;height:15px;border:2px solid rgba(255,255,255,0.3);border-top-color:#fff;border-radius:50%;animation:spin .7s linear infinite}
    @keyframes spin{to{transform:rotate(360deg)}}
    .bar-wrap{height:3px;background:var(--color-border-tertiary);border-radius:2px;overflow:hidden;margin-top:5px}
    .bar-fill{height:100%;border-radius:2px;transition:width .4s}
    .exp-row{cursor:default!important}
    .exp-row td{background:var(--color-background-secondary)!important}
    .mono{font-family:'JetBrains Mono',monospace;font-size:12px}
    .hbtn{padding:10px 14px;border-radius:8px;cursor:pointer;background:none;border:0.5px solid transparent;text-align:left;width:100%;font-family:inherit;color:var(--color-text-primary);transition:all .15s}
    .hbtn:hover{background:var(--color-background-secondary)}
    .ai-resp{background:var(--color-background-tertiary);border:0.5px solid var(--color-border-tertiary);border-radius:8px;padding:10px 14px;font-size:12px;color:var(--color-text-secondary);white-space:pre-wrap;word-break:break-word;line-height:1.6;max-height:260px;overflow-y:auto;font-family:'JetBrains Mono',monospace}
    .ai-details summary{font-size:11px;color:var(--color-text-tertiary);cursor:pointer;letter-spacing:.04em;text-transform:uppercase;margin-bottom:8px;user-select:none}
    .ai-details summary:hover{color:var(--color-text-secondary)}
    .hbtn.active{background:var(--color-background-info);border-color:var(--color-border-info)}
    .rerun{background:none;border:0.5px solid var(--color-border-tertiary);color:var(--color-text-secondary);padding:5px 12px;border-radius:7px;font-size:12px;cursor:pointer;font-family:inherit;transition:all .15s;display:flex;align-items:center;gap:5px;white-space:nowrap}
    .rerun:hover{background:var(--color-background-info);border-color:var(--color-border-info);color:var(--color-text-info)}
  `;

  return (
    <div style={{ fontFamily: "'Inter', system-ui, sans-serif", background: "var(--color-background-tertiary)", minHeight: "100vh", color: "var(--color-text-primary)", fontSize: 14 }}>
      <style>{css}</style>

      <div style={{ borderBottom: "0.5px solid var(--color-border-tertiary)", background: "var(--color-background-primary)", padding: "0 28px" }}>
        <div style={{ maxWidth: 1180, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", height: 54 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 28, height: 28, background: "var(--color-text-primary)", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="7" r="5.5" stroke="var(--color-background-primary)" strokeWidth="1.5"/><path d="M7 4v3l2 1.5" stroke="var(--color-background-primary)" strokeWidth="1.2" strokeLinecap="round"/></svg>
            </div>
            <span style={{ fontWeight: 600, fontSize: 15 }}>GEOtracker</span>
            <span style={{ fontSize: 11, color: "var(--color-text-tertiary)", background: "var(--color-background-tertiary)", border: "0.5px solid var(--color-border-tertiary)", padding: "2px 8px", borderRadius: 10 }}>AEO / GEO</span>
          </div>
          <div style={{ display: "flex", gap: 4, background: "var(--color-background-tertiary)", padding: 3, borderRadius: 10 }}>
            {[["setup","Настройка"],["results","Результаты"],["history","История"]].map(([id, label]) => (
              <button key={id} className={`tab ${activeTab === id ? "on" : ""}`} onClick={() => setActiveTab(id)}>{label}</button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "28px" }}>

        {activeTab === "setup" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16 }}>
              <div className="card">
                <div style={{ fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--color-text-tertiary)", marginBottom: 14 }}>Сайты для отслеживания</div>
                <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                  <input className="tin" style={{ flex: 1 }} placeholder="example.com" value={siteInput}
                    onChange={e => setSiteInput(e.target.value)} onKeyDown={e => e.key === "Enter" && addSite()} />
                  <button className="add" onClick={addSite}>+ Добавить</button>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {sites.map(s => <div key={s} className="tag">{s}<button onClick={() => setSites(p => p.filter(x => x !== s))}>×</button></div>)}
                </div>
              </div>
              <div className="card">
                <div style={{ fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--color-text-tertiary)", marginBottom: 14 }}>Бренды для отслеживания</div>
                <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                  <input className="tin" style={{ flex: 1 }} placeholder="Название бренда" value={brandInput}
                    onChange={e => setBrandInput(e.target.value)} onKeyDown={e => e.key === "Enter" && addBrand()} />
                  <button className="add" onClick={addBrand}>+ Добавить</button>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {brands.map(b => <div key={b} className="tag">{b}<button onClick={() => setBrands(p => p.filter(x => x !== b))}>×</button></div>)}
                </div>
              </div>
              <div className="card">
                <div style={{ fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--color-text-tertiary)", marginBottom: 14 }}>Поисковые запросы</div>
                <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                  <input className="tin" style={{ flex: 1 }} placeholder="лучший инструмент для…" value={queryInput}
                    onChange={e => setQueryInput(e.target.value)} onKeyDown={e => e.key === "Enter" && addQuery()} />
                  <button className="add" onClick={addQuery}>+ Добавить</button>
                </div>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 12, color: "var(--color-text-secondary)", padding: "5px 10px", border: "0.5px dashed var(--color-border-secondary)", borderRadius: 7, marginBottom: 10, transition: "all .15s" }}
                  onMouseEnter={e => e.currentTarget.style.borderColor = "var(--color-border-info)"}
                  onMouseLeave={e => e.currentTarget.style.borderColor = "var(--color-border-secondary)"}>
                  <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M6.5 9V3M6.5 3L4 5.5M6.5 3L9 5.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/><path d="M2 10.5h9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
                  Загрузить .txt
                  <input type="file" accept=".txt" style={{ display: "none" }} onChange={e => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = ev => {
                      const lines = (ev.target.result || "").split("\n").map(l => l.trim()).filter(Boolean);
                      setQueries(prev => {
                        const merged = [...prev];
                        for (const line of lines) if (!merged.includes(line)) merged.push(line);
                        return merged;
                      });
                    };
                    reader.readAsText(file);
                    e.target.value = "";
                  }} />
                </label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {queries.map(q => (
                    <div key={q} className="tag" style={{ maxWidth: 280 }}>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{q}</span>
                      <button onClick={() => setQueries(p => p.filter(x => x !== q))}>×</button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="card">
              <div style={{ fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--color-text-tertiary)", marginBottom: 14 }}>Платформы и метрики</div>
              <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: 24, alignItems: "start" }}>
                <div>
                  <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 8 }}>AI-платформы</div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {PLATFORMS.map(p => {
                      const on = activePlatforms.includes(p.id);
                      return (
                        <div key={p.id} onClick={() => setActivePlatforms(prev => on ? prev.filter(x => x !== p.id) : [...prev, p.id])}
                          style={{ display: "flex", alignItems: "center", gap: 7, background: on ? p.bg : "var(--color-background-secondary)", border: `1px solid ${on ? p.color + "40" : "var(--color-border-tertiary)"}`, borderRadius: 8, padding: "7px 14px", cursor: "pointer", opacity: on ? 1 : 0.45, transition: "all .15s", userSelect: "none" }}>
                          <span style={{ color: on ? p.color : "var(--color-text-tertiary)" }}>{p.icon}</span>
                          <span style={{ fontSize: 13, fontWeight: 500, color: on ? p.color : "var(--color-text-tertiary)" }}>{p.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 8 }}>Метрики</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {["📍 Упоминание бренда/сайта","🔢 Позиция в ответе (1-я, 2-я…)","📊 Частота появлений","💬 Текст вокруг упоминания"].map(m => (
                      <div key={m} style={{ fontSize: 12, background: "var(--color-background-secondary)", padding: "4px 10px", borderRadius: 6, color: "var(--color-text-secondary)" }}>{m}</div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <button className="run" onClick={runCheck} disabled={loading || (!sites.length && !brands.length) || !queries.length || !activePlatforms.length}>
                {loading
                  ? <><div className="spin"/><span>{progress ? `${progress.platform}: ${progress.site} (${progress.count}/${progress.total})` : "Подключение…"}</span></>
                  : "▶ Запустить проверку"}
              </button>
              {results && !loading && results.ts && (
                <span style={{ fontSize: 12, color: "var(--color-text-tertiary)" }}>
                  Обновлено: {results.ts} —{" "}
                  <span style={{ color: "var(--color-text-info)", cursor: "pointer" }} onClick={() => setActiveTab("results")}>смотреть результаты →</span>
                </span>
              )}
            </div>
          </div>
        )}

        {activeTab === "results" && (
          !displayed ? (
            <div style={{ textAlign: "center", padding: "80px 0", color: "var(--color-text-tertiary)" }}>
              <div style={{ fontSize: 32, marginBottom: 12 }}>◈</div>
              <div>Нет данных. Перейдите в «Настройку» и запустите проверку.</div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {(() => { const entities = [...(displayed.sites||[]), ...(displayed.brands||[])]; return (
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${entities.length}, 1fr)`, gap: 12 }}>
                {entities.map(entity => {
                  const isBrand = (displayed.brands||[]).includes(entity);
                  const { mentionRate, avgPos, avgFreq } = siteSummary(entity, displayed.queries, displayed.data);
                  return (
                    <div key={entity} className="card" style={{ padding: "16px 20px" }}>
                      <div style={{ fontWeight: 500, fontSize: 13, marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 8, background: "var(--color-background-secondary)", color: "var(--color-text-tertiary)" }}>{isBrand ? "бренд" : "сайт"}</span>
                        {entity}
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, textAlign: "center" }}>
                        {[["Упомин.", mentionRate + "%", rateColor(mentionRate), true],
                          ["Ср. поз.", avgPos, "var(--color-text-info)", false],
                          ["Частота", avgFreq, "var(--color-text-secondary)", false]].map(([l, v, c, bar]) => (
                          <div key={l}>
                            <div style={{ fontSize: 20, fontWeight: 600, color: c }}>{v}</div>
                            <div style={{ fontSize: 10, color: "var(--color-text-tertiary)", marginTop: 1 }}>{l}</div>
                            {bar && <div className="bar-wrap"><div className="bar-fill" style={{ width: mentionRate + "%", background: c }} /></div>}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
              ); })()}

              {displayed.queries.map(query => {
                const entities = [...(displayed.sites||[]), ...(displayed.brands||[])];
                return (
                <div key={query} className="card" style={{ padding: 0, overflow: "hidden" }}>
                  <div style={{ padding: "13px 20px", borderBottom: "0.5px solid var(--color-border-tertiary)", fontWeight: 500, fontSize: 13 }}>
                    <span style={{ color: "var(--color-text-tertiary)", marginRight: 8 }}>›</span>{query}
                  </div>
                  <table className="rt">
                    <thead>
                      <tr>
                        <th>Объект</th>
                        {PLATFORMS.map(p => <th key={p.id} style={{ color: p.color }}>{p.icon} {p.label}</th>)}
                        <th>Упомин.</th>
                        <th>Ср. позиция</th>
                        <th>Ср. частота</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entities.map(entity => {
                        const isBrand = (displayed.brands||[]).includes(entity);
                        const cells = PLATFORMS.map(p => ({ p, r: displayed.data[entity]?.[query]?.[p.id] }));
                        const mCount = cells.filter(c => c.r?.mentioned).length;
                        const posArr = cells.map(c => c.r?.position).filter(Boolean);
                        const frqArr = cells.map(c => c.r?.freq).filter(f => f > 0);
                        const key = entity + "|" + query;
                        return [
                          <tr key={key} onClick={() => setExpanded(expanded === key ? null : key)}>
                            <td>
                              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                                <span style={{ fontSize: 9, color: "var(--color-text-tertiary)", transition: "transform .15s", display: "inline-block", transform: expanded === key ? "rotate(90deg)" : "none" }}>▶</span>
                                <span style={{ fontSize: 10, padding: "1px 5px", borderRadius: 6, background: "var(--color-background-secondary)", color: "var(--color-text-tertiary)" }}>{isBrand ? "бренд" : "сайт"}</span>
                                <span className="mono" style={{ fontWeight: 500 }}>{entity}</span>
                              </div>
                            </td>
                            {cells.map(({ p, r }) => (
                              <td key={p.id}>
                                {!r
                                  ? <span style={{ color: "var(--color-text-tertiary)", fontSize: 11 }}>—</span>
                                  : r.error
                                    ? <span title={r.message} style={{ fontSize: 11, color: "var(--color-text-danger)", cursor: "help" }}>⚠ ошибка</span>
                                    : r.mentioned
                                      ? <><span className="yes">✓ да</span>{r.position && <span className="pos">#{r.position}</span>}</>
                                      : <span className="no">✗ нет</span>}
                              </td>
                            ))}
                            <td><span style={{ fontWeight: 600, color: rateColor(Math.round(mCount / PLATFORMS.length * 100)) }}>{mCount}/{PLATFORMS.length}</span></td>
                            <td><span className="mono" style={{ color: "var(--color-text-info)" }}>{posArr.length ? avg(posArr).toFixed(1) : "—"}</span></td>
                            <td><span className="mono" style={{ color: "var(--color-text-secondary)" }}>{frqArr.length ? avg(frqArr).toFixed(2) : "—"}</span></td>
                          </tr>,
                          expanded === key && (
                            <tr key={key + "_exp"} className="exp-row">
                              <td colSpan={4 + PLATFORMS.length} style={{ padding: "14px 20px" }}>
                                {cells.filter(c => c.r?.mentioned && c.r?.snippet).length === 0
                                  ? <span style={{ fontSize: 12, color: "var(--color-text-tertiary)" }}>Нет упоминаний по этому запросу.</span>
                                  : cells.filter(c => c.r?.mentioned && c.r?.snippet).map(({ p, r }) => (
                                    <div key={p.id} style={{ display: "flex", gap: 12, marginBottom: 8 }}>
                                      <span style={{ color: p.color, fontSize: 12, minWidth: 90, paddingTop: 1, fontWeight: 500 }}>{p.icon} {p.label}</span>
                                      <div style={{ fontSize: 12, color: "var(--color-text-secondary)", fontStyle: "italic", lineHeight: 1.55 }}>«{r.snippet}»</div>
                                    </div>
                                  ))}
                              </td>
                            </tr>
                          )
                        ];
                      })}
                    </tbody>
                  </table>
                  {(() => {
                    const aiResponses = PLATFORMS.map(p => {
                      for (const entity of entities) {
                        const r = displayed.data[entity]?.[query]?.[p.id];
                        if (r?.aiResponse) return { p, aiResponse: r.aiResponse };
                      }
                      return null;
                    }).filter(Boolean);
                    return aiResponses.length > 0 && (
                      <details className="ai-details" style={{ padding: "12px 20px", borderTop: "0.5px solid var(--color-border-tertiary)" }}>
                        <summary>Полные ответы ИИ</summary>
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                          {aiResponses.map(({ p, aiResponse }) => (
                            <div key={p.id}>
                              <div style={{ fontSize: 11, color: p.color, fontWeight: 500, marginBottom: 5 }}>{p.icon} {p.label}</div>
                              <pre className="ai-resp">{aiResponse}</pre>
                            </div>
                          ))}
                        </div>
                      </details>
                    );
                  })()}
                </div>
              ); })}

              <div className="card">
                <div style={{ fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--color-text-tertiary)", marginBottom: 14 }}>Сводка по платформам</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12 }}>
                  {PLATFORMS.map(p => {
                    const allEntities = [...(displayed.sites||[]), ...(displayed.brands||[])];
                    let total = 0, men = 0, posArr = [], frqArr = [];
                    for (const entity of allEntities)
                      for (const q of displayed.queries) {
                        const r = displayed.data[entity]?.[q]?.[p.id];
                        if (!r) continue;
                        total++;
                        if (r.mentioned) { men++; if (r.position) posArr.push(r.position); if (r.freq) frqArr.push(r.freq); }
                      }
                    const rate = total ? Math.round(men / total * 100) : 0;
                    return (
                      <div key={p.id} style={{ padding: "14px 16px", background: p.bg, border: `0.5px solid ${p.color}35`, borderRadius: 10 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 12 }}>
                          <span style={{ color: p.color, fontSize: 14 }}>{p.icon}</span>
                          <span style={{ fontWeight: 500, color: p.color, fontSize: 13 }}>{p.label}</span>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6, textAlign: "center" }}>
                          {[[rate + "%","упомин."],[posArr.length ? avg(posArr).toFixed(1) : "—","ср. поз."],[frqArr.length ? avg(frqArr).toFixed(2) : "—","частота"]].map(([v, l]) => (
                            <div key={l}>
                              <div style={{ fontSize: 17, fontWeight: 600 }}>{v}</div>
                              <div style={{ fontSize: 10, color: "var(--color-text-tertiary)", marginTop: 1 }}>{l}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )
        )}

        {activeTab === "history" && (
          !history.length ? (
            <div style={{ textAlign: "center", padding: "80px 0", color: "var(--color-text-tertiary)" }}>
              <div style={{ fontSize: 32, marginBottom: 12 }}>◉</div>
              <div>История пуста. Запустите хотя бы одну проверку.</div>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "240px 1fr", gap: 20 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {history.map((h, i) => (
                  <button key={i} className={`hbtn ${histIdx === i ? "active" : ""}`}
                    onClick={() => { setHistIdx(i); setActiveTab("results"); }}>
                    <div style={{ fontWeight: 500, fontSize: 13, marginBottom: 3 }}>Проверка #{history.length - i}</div>
                    <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginBottom: 5 }}>{h.ts}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 3, marginBottom: 6 }}>
                      {h.sites.map(s => <span key={s} style={{ fontSize: 11, background: "var(--color-background-secondary)", padding: "1px 6px", borderRadius: 8 }}>{s}</span>)}
                    </div>
                    <button className="rerun" style={{ fontSize: 11 }} onClick={e => { e.stopPropagation(); rerunCheck(h); }}>
                      <svg width="10" height="10" viewBox="0 0 11 11" fill="none"><path d="M9.5 2A5 5 0 1 0 10 5.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><path d="M7.5 2h2V0" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>
                      Повторить
                    </button>
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {history.map((h, i) => (
                  <div key={i} className="card" style={{ cursor: "pointer" }}
                    onClick={() => { setHistIdx(i); setActiveTab("results"); }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                      <span style={{ fontWeight: 500 }}>Проверка #{history.length - i}</span>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontSize: 12, color: "var(--color-text-tertiary)" }}>{h.ts}</span>
                        <button className="rerun" onClick={e => { e.stopPropagation(); rerunCheck(h); }}>
                          <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M9.5 2A5 5 0 1 0 10 5.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><path d="M7.5 2h2V0" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>
                          Повторить
                        </button>
                      </div>
                    </div>
                    {(() => { const ents = [...(h.sites||[]), ...(h.brands||[])]; return (
                    <div style={{ display: "grid", gridTemplateColumns: `repeat(${ents.length}, 1fr)`, gap: 8 }}>
                      {ents.map(entity => {
                        const { mentionRate } = siteSummary(entity, h.queries, h.data);
                        return (
                          <div key={entity} style={{ textAlign: "center" }}>
                            <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 3 }}>{entity}</div>
                            <div style={{ fontSize: 22, fontWeight: 600, color: rateColor(mentionRate) }}>{mentionRate}%</div>
                            <div className="bar-wrap"><div className="bar-fill" style={{ width: mentionRate + "%", background: rateColor(mentionRate) }} /></div>
                          </div>
                        );
                      })}
                    </div>
                    ); })()}
                  </div>
                ))}
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
