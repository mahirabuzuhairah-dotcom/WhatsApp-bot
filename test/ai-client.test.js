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
    const client = createAiClient(config);
    const reply = await client.getReply([{ role: "user", content: "hello" }]);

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
      createAiClient(config).getReply([]),
      /AI API returned 400: bad request/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("group link moderation uses visible text only and classifies labels", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return Response.json({
      choices: [{ message: { content: "UNHELPFUL_LINK" } }],
    });
  };

  try {
    const result = await createAiClient(config).classifyGroupMessage(
      "check this https://example.test",
      true,
    );
    const payload = JSON.parse(request.options.body);

    assert.deepEqual(result, { badLanguage: false, unhelpfulLink: true });
    assert.equal(request.url, "https://ai.example/v1/chat/completions");
    assert.match(payload.messages[0].content, /never open or visit a link/);
    assert.equal(payload.messages[1].content, "check this https://example.test");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("image generation accepts base64 image data", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json({ data: [{ b64_json: Buffer.from("image").toString("base64") }] });

  try {
    const client = createAiClient({ ...config, imageModel: "image-model" });
    const image = await client.generateImage("a small cat");
    assert.equal(image.buffer.toString(), "image");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
