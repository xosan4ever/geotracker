const { GoogleGenerativeAI } = require("@google/generative-ai");

let model = null;

function init(apiKey) {
  const genAI = new GoogleGenerativeAI(apiKey);
  model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
}

async function chat(messages) {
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
