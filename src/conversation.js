export function appendConversation(history, role, content, maxMessages) {
  const updated = [...history, { role, content }];
  const limit = Math.max(2, maxMessages);

  if (updated.length > limit) {
    updated.splice(0, updated.length - limit);
  }

  return updated;
}

export function extractText(message) {
  let content = message;

  for (let depth = 0; depth < 4; depth += 1) {
    if (content?.ephemeralMessage?.message) {
      content = content.ephemeralMessage.message;
    } else if (content?.viewOnceMessage?.message) {
      content = content.viewOnceMessage.message;
    } else if (content?.viewOnceMessageV2?.message) {
      content = content.viewOnceMessageV2.message;
    } else {
      break;
    }
  }

  return (
    content?.conversation ??
    content?.extendedTextMessage?.text ??
    content?.imageMessage?.caption ??
    content?.videoMessage?.caption ??
    null
  );
}
