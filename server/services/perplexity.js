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
