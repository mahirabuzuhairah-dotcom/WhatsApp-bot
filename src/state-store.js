import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const emptyState = () => ({ nextId: 1, todos: [], reminders: [], strikes: {} });

export async function createStateStore(filePath) {
  let state;
  let writeQueue = Promise.resolve();
  try {
    state = JSON.parse(await readFile(filePath, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    state = emptyState();
  }

  if (
    !Number.isSafeInteger(state.nextId) ||
    !Array.isArray(state.todos) ||
    !Array.isArray(state.reminders) ||
    typeof state.strikes !== "object" ||
    state.strikes === null
  ) {
    throw new Error(`Invalid bot state file: ${filePath}`);
  }

  async function save() {
    const snapshot = JSON.stringify(state, null, 2);
    const temporaryPath = `${filePath}.tmp`;
    const write = writeQueue.catch(() => {}).then(async () => {
      await mkdir(dirname(filePath), { recursive: true });
      await writeFile(temporaryPath, snapshot, { mode: 0o600 });
      await rename(temporaryPath, filePath);
    });
    writeQueue = write;
    await write;
  }

  function nextId() {
    const id = state.nextId;
    state.nextId += 1;
    return id;
  }

  return {
    getTodos(chatId) {
      return state.todos.filter((todo) => todo.chatId === chatId);
    },
    async addTodo(chatId, text) {
      const todo = { id: nextId(), chatId, text, done: false };
      state.todos.push(todo);
      await save();
      return todo;
    },
    async completeTodo(chatId, id) {
      const todo = state.todos.find(
        (item) => item.chatId === chatId && item.id === id,
      );
      if (!todo) return false;
      todo.done = true;
      await save();
      return true;
    },
    async addReminder(chatId, dueAt, text) {
      const reminder = { id: nextId(), chatId, dueAt, text };
      state.reminders.push(reminder);
      await save();
      return reminder;
    },
    getDueReminders(now = Date.now()) {
      return state.reminders.filter(
        (reminder) => Date.parse(reminder.dueAt) <= now,
      );
    },
    async removeReminder(id) {
      state.reminders = state.reminders.filter(
        (reminder) => reminder.id !== id,
      );
      await save();
    },
    async recordStrike(chatId, senderId, messageId) {
      const key = `${chatId}:${senderId}`;
      const strike = (state.strikes[key]?.count || 0) + 1;
      state.strikes[key] = { count: strike, lastMessageId: messageId };
      await save();
      return strike;
    },
    async clearStrikes(chatId, senderId) {
      delete state.strikes[`${chatId}:${senderId}`];
      await save();
    },
  };
}
