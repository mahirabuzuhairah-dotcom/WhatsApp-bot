import test from "node:test";
import assert from "node:assert/strict";
import { formatTodos, parseReminder } from "../src/commands.js";

test("parses supported reminder durations and rejects invalid input", () => {
  assert.deepEqual(parseReminder("10m call home", 0), {
    dueAt: "1970-01-01T00:10:00.000Z",
    text: "call home",
  });
  assert.equal(parseReminder("2d take a break", 0).dueAt, "1970-01-03T00:00:00.000Z");
  assert.equal(parseReminder("0m now", 0), null);
  assert.equal(parseReminder("2w someday", 0), null);
  assert.equal(parseReminder("10m", 0), null);
});

test("formats to-do items and empty lists", () => {
  assert.equal(formatTodos([]), "Your to-do list is empty.");
  assert.equal(
    formatTodos([{ id: 2, text: "Buy milk", done: false }]),
    "• 2. Buy milk",
  );
});
