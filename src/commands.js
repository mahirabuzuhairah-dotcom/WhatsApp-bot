export function parseReminder(input, now = Date.now()) {
  const match = input.match(/^(\d+)(s|m|h|d)\s+(.+)$/is);
  if (!match) return null;

  const value = Number(match[1]);
  const multipliers = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  const delay = value * multipliers[match[2].toLowerCase()];
  if (!Number.isSafeInteger(delay) || delay < 1_000 || delay > 365 * 86_400_000) {
    return null;
  }

  return { dueAt: new Date(now + delay).toISOString(), text: match[3].trim() };
}

export function formatTodos(todos) {
  if (!todos.length) return "Your to-do list is empty.";
  return todos
    .map((todo) => `${todo.done ? "✓" : "•"} ${todo.id}. ${todo.text}`)
    .join("\n");
}
