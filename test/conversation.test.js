import test from "node:test";
import assert from "node:assert/strict";
import {
  appendConversation,
  containsLink,
  extractText,
  isViewOnce,
} from "../src/conversation.js";

test("conversation history keeps only the configured number of messages", () => {
  const history = [
    { role: "user", content: "old" },
    { role: "assistant", content: "older" },
  ];

  assert.deepEqual(
    appendConversation(history, "user", "new", 2),
    [
      { role: "assistant", content: "older" },
      { role: "user", content: "new" },
    ],
  );
  assert.equal(history.length, 2);
});

test("extractText handles supported WhatsApp text and captions", () => {
  assert.equal(extractText({ conversation: "hello" }), "hello");
  assert.equal(extractText({ extendedTextMessage: { text: "reply" } }), "reply");
  assert.equal(extractText({ imageMessage: { caption: "caption" } }), "caption");
  assert.equal(
    extractText({ ephemeralMessage: { message: { conversation: "wrapped" } } }),
    "wrapped",
  );
  assert.equal(extractText({ audioMessage: {} }), null);
});

test("view-once messages are detected without unwrapping their media", () => {
  assert.equal(isViewOnce({ viewOnceMessage: { message: { imageMessage: {} } } }), true);
  assert.equal(
    isViewOnce({
      ephemeralMessage: {
        message: { viewOnceMessageV2: { message: { imageMessage: {} } } },
      },
    }),
    true,
  );
  assert.equal(isViewOnce({ conversation: "hello" }), false);
});

test("detects links for group moderation", () => {
  assert.equal(containsLink("See https://example.test"), true);
  assert.equal(containsLink("Visit www.example.test"), true);
  assert.equal(containsLink("no link here"), false);
});
