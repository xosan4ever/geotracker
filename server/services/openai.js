const OpenAI = require("openai");

let client = null;

function init(apiKey) {
  client = new OpenAI({ apiKey });
}

async function chat(messages) {
  const res = await client.chat.completions.create(
    { model: "gpt-4o-mini", messages },
    { timeout: 30000 }
  );
  return res.choices[0].message.content.trim();
}

module.exports = { init, chat };
