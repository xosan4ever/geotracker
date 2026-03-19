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
  const step2Prompt = `Here is an AI response text:\n"""\n${step1Response}\n"""\n\nIs the site or brand "${site}" mentioned in this text? Check case-insensitively (e.g. "demis", "Demis", "DEMIS" all count as a match).\nReply with JSON only, no markdown fences:\n{"mentioned": true/false, "position": N or null, "snippet": "quote" or null}\n\n"position" is your best-effort estimate of the ordinal rank of this site/brand among all tools, services, or sources named in the text (1 = first mentioned). Return null if no clear ranking is discernible.`;

  const step2Response = await service.chat([
    { role: "user", content: step2Prompt },
  ]);

  const parsed = parseDetectionResponse(step2Response, site);
  return { ...parsed, freq: null, aiResponse: step1Response };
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
