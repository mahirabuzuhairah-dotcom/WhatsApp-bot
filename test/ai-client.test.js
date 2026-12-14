import test from "node:test";
import assert from "node:assert/strict";
import { createAiClient } from "../src/ai-client.js";

const config = {
  apiKey: "test-key",
  baseUrl: "https://ai.example/v1/",
  model: "test-model",
  systemPrompt: "Be helpful.",
  maxOutputTokens: 250,
};

test("AI client sends chat history to the configured compatible API", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return Response.json({
      choices: [{ message: { content: "  hello back  " } }],
    });
  };

  try {
    const getReply = createAiClient(config);
    const reply = await getReply([{ role: "user", content: "hello" }]);

    assert.equal(reply, "hello back");
    assert.equal(request.url, "https://ai.example/v1/chat/completions");
    assert.equal(request.options.headers.authorization, "Bearer test-key");
    assert.deepEqual(JSON.parse(request.options.body), {
      model: "test-model",
      messages: [
        { role: "system", content: "Be helpful." },
        { role: "user", content: "hello" },
      ],
      max_tokens: 250,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI client reports provider errors", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("bad request", { status: 400 });

  try {
    await assert.rejects(
      createAiClient(config)([]),
      /AI API returned 400: bad request/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
