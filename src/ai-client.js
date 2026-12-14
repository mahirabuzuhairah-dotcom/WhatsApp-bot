export function createAiClient({
  apiKey,
  baseUrl,
  model,
  systemPrompt,
  maxOutputTokens,
}) {
  if (!apiKey) {
    throw new Error("AI_API_KEY is required. Set it in your .env file.");
  }

  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;

  return async function getAiReply(messages) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: systemPrompt }, ...messages],
        max_tokens: maxOutputTokens,
      }),
      signal: AbortSignal.timeout(45_000),
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`AI API returned ${response.status}: ${detail}`);
    }

    const data = await response.json();
    const reply = data.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      throw new Error("AI API response did not contain a text reply.");
    }

    return reply.trim();
  };
}
