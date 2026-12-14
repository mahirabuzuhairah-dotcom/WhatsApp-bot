import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStateStore } from "../src/state-store.js";

test("persists todos, reminders, and moderation strikes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "whatsapp-bot-"));
  const path = join(directory, "state.json");

  try {
    const store = await createStateStore(path);
    const todo = await store.addTodo("chat", "Test");
    await store.addReminder("chat", new Date(10).toISOString(), "Wake up");
    assert.equal(await store.completeTodo("chat", todo.id), true);
    assert.equal(await store.recordStrike("group", "user", "message"), 1);
    assert.equal(store.getDueReminders(11).length, 1);

    const restored = await createStateStore(path);
    assert.equal(restored.getTodos("chat")[0].done, true);
    assert.equal(restored.getDueReminders(11)[0].text, "Wake up");
    assert.equal(await restored.recordStrike("group", "user", "next"), 2);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
