import test from "node:test";
import assert from "node:assert/strict";
import { appendConversation, extractText } from "../src/conversation.js";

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
