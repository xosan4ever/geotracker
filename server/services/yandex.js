let apiKey = null;
let folderId = null;

function init(key) {
  // key format: "apikey:folderid"
  const [k, f] = key.split(":");
  apiKey = k;
  folderId = f;
}

async function chat(messages) {
  const body = {
    modelUri: `gpt://${folderId}/yandexgpt-lite/latest`,
    completionOptions: { stream: false, temperature: 0.6, maxTokens: "2000" },
    messages: messages.map(m => ({ role: m.role, text: m.content })),
  };

  const res = await fetch("https://llm.api.cloud.yandex.net/foundationModels/v1/completion", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Api-Key ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`YandexGPT ${res.status}: ${text}`);
  }

  const data = await res.json();
  return data.result.alternatives[0].message.text.trim();
}

module.exports = { init, chat };
