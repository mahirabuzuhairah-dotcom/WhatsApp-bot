import "dotenv/config";
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import pino from "pino";
import qrcode from "qrcode-terminal";
import { createAiClient } from "./ai-client.js";
import { formatTodos, parseReminder } from "./commands.js";
import {
  appendConversation,
  containsLink,
  extractText,
  isViewOnce,
} from "./conversation.js";
import { createStateStore } from "./state-store.js";

const logger = pino({ level: process.env.LOG_LEVEL || "info" });
const maxHistoryMessages = Math.max(
  2,
  Number.parseInt(process.env.MAX_HISTORY_MESSAGES || "12", 10) || 12,
);
const ownerNumber = (process.env.OWNER_NUMBER || process.env.PHONE_NUMBER || "")
  .replace(/\D/g, "");
const phoneNumber = (process.env.PHONE_NUMBER || "").replace(/\D/g, "");
if (phoneNumber && (phoneNumber.length < 8 || phoneNumber.length > 15)) {
  throw new Error("PHONE_NUMBER must be 8-15 digits, including country code.");
}
const ai = createAiClient({
  apiKey: process.env.AI_API_KEY,
  baseUrl: process.env.AI_BASE_URL || "https://api.openai.com/v1",
  model: process.env.AI_MODEL || "gpt-4o-mini",
  imageModel: process.env.AI_IMAGE_MODEL,
  systemPrompt:
    process.env.SYSTEM_PROMPT ||
    "You are a friendly, playful assistant chatting on WhatsApp.",
  maxOutputTokens:
    Number.parseInt(process.env.MAX_OUTPUT_TOKENS || "500", 10) || 500,
});
const storePromise = createStateStore("data/state.json");
const conversations = new Map();
let activeSocket;
let reconnectScheduled = false;
let pairingCodeRequested = false;
let reminderDeliveryRunning = false;

function isOwner(message) {
  if (message.key.fromMe) return true;
  if (!ownerNumber) return false;
  const sender = message.key.participant || message.key.remoteJid || "";
  const senderNumber = sender.split("@")[0].split(":")[0].replace(/\D/g, "");
  return senderNumber === ownerNumber;
}

function senderId(message) {
  return message.key.participant || message.key.remoteJid;
}

function getCommandTarget(message) {
  const context = message.message?.extendedTextMessage?.contextInfo;
  return context?.mentionedJid?.[0] || context?.participant;
}

async function groupParticipant(socket, chatId, jid) {
  const metadata = await socket.groupMetadata(chatId);
  return metadata.participants.find((participant) => participant.id === jid);
}

async function botIsGroupAdmin(socket, chatId) {
  const metadata = await socket.groupMetadata(chatId);
  const botIds = new Set(
    [socket.user?.id, socket.user?.lid]
      .filter(Boolean)
      .map((id) => id.split(":")[0]),
  );
  const self = metadata.participants.find((participant) =>
    botIds.has(participant.id.split(":")[0]),
  );
  return Boolean(self?.admin);
}

async function kickParticipant(socket, chatId, jid) {
  const target = await groupParticipant(socket, chatId, jid);
  if (!target) {
    await socket.sendMessage(chatId, { text: "I couldn't find that member." });
    return false;
  }
  if (target.admin) {
    await socket.sendMessage(chatId, {
      text: "I won't remove a group admin.",
    });
    return false;
  }
  if (!(await botIsGroupAdmin(socket, chatId))) {
    await socket.sendMessage(chatId, {
      text: "I need to be a group admin to remove members.",
    });
    return false;
  }

  await socket.groupParticipantsUpdate(chatId, [jid], "remove");
  return true;
}

async function handleOwnerCommand(socket, message, text, store) {
  const chatId = message.key.remoteJid;
  const lower = text.toLowerCase();

  if (lower === "!help") {
    await socket.sendMessage(chatId, {
      text: [
        "AI chat: send me a message in a direct chat.",
        "!image <prompt> — generate an image",
        "!todo add <task> | !todo list | !todo done <id>",
        "!remind <time> <message> — time: 10m, 2h, or 1d",
        "!reset — clear this chat's AI conversation",
        "!kick @member — remove a group member (owner only)",
      ].join("\n"),
    });
    return true;
  }

  if (lower === "!reset") {
    conversations.delete(chatId);
    await socket.sendMessage(chatId, { text: "Conversation cleared." });
    return true;
  }

  if (lower.startsWith("!image ")) {
    const prompt = text.slice("!image ".length).trim();
    if (!prompt) {
      await socket.sendMessage(chatId, {
        text: "Usage: !image describe the image you want",
      });
      return true;
    }

    const image = await ai.generateImage(prompt);
    await socket.sendMessage(chatId, {
      image: image.buffer || { url: image.url },
      caption: `Generated: ${prompt}`,
    });
    return true;
  }

  if (lower === "!todo" || lower.startsWith("!todo ")) {
    const request = text.slice("!todo".length).trim();
    const [action, ...args] = request.split(/\s+/);
    if (action?.toLowerCase() === "add" && args.length) {
      const todo = await store.addTodo(chatId, args.join(" "));
      await socket.sendMessage(chatId, { text: `Added to-do #${todo.id}.` });
    } else if (action?.toLowerCase() === "list") {
      await socket.sendMessage(chatId, {
        text: formatTodos(store.getTodos(chatId)),
      });
    } else if (action?.toLowerCase() === "done" && /^\d+$/.test(args[0] || "")) {
      const done = await store.completeTodo(chatId, Number(args[0]));
      await socket.sendMessage(chatId, {
        text: done ? "To-do completed." : "I couldn't find that to-do.",
      });
    } else {
      await socket.sendMessage(chatId, {
        text: "Use !todo add <task>, !todo list, or !todo done <id>.",
      });
    }
    return true;
  }

  if (lower.startsWith("!remind ")) {
    const reminder = parseReminder(text.slice("!remind ".length).trim());
    if (!reminder) {
      await socket.sendMessage(chatId, {
        text: "Usage: !remind <10m|2h|1d> <message> (up to 365 days).",
      });
    } else {
      const saved = await store.addReminder(
        chatId,
        reminder.dueAt,
        reminder.text,
      );
      await socket.sendMessage(chatId, {
        text: `Reminder #${saved.id} set for ${new Date(saved.dueAt).toLocaleString()}.`,
      });
    }
    return true;
  }

  if (lower.startsWith("!kick")) {
    if (!chatId.endsWith("@g.us")) {
      await socket.sendMessage(chatId, {
        text: "!kick can only be used in a group.",
      });
      return true;
    }
    const target = getCommandTarget(message);
    if (!target) {
      await socket.sendMessage(chatId, {
        text: "Mention a group member to kick, for example: !kick @member",
      });
      return true;
    }
    const removed = await kickParticipant(socket, chatId, target);
    if (removed) {
      await socket.sendMessage(chatId, { text: "Member removed." });
    }
    return true;
  }

  return false;
}

async function moderateGroupMessage(socket, message, text, store) {
  const chatId = message.key.remoteJid;
  const sender = senderId(message);
  if (!sender || isOwner(message)) return;

  const hasLink = containsLink(text);
  let moderation;
  try {
    moderation = await ai.classifyGroupMessage(text, hasLink);
  } catch (error) {
    logger.error({ err: error, chatId }, "Group moderation check failed");
    await socket.sendMessage(chatId, {
      text: "I couldn't check this message for moderation right now.",
    });
    return;
  }

  if (moderation.unhelpfulLink) {
    await socket.sendMessage(chatId, { delete: message.key });
    await socket.sendMessage(chatId, {
      text: "That link didn't look useful from its text/context, so I removed it. Please add context or share useful links.",
    });
  }

  if (!moderation.badLanguage) return;

  await socket.sendMessage(chatId, { delete: message.key });
  const strikes = await store.recordStrike(
    chatId,
    sender,
    message.key.id || "",
  );

  if (strikes <= 3) {
    await socket.sendMessage(chatId, {
      text: `Please keep the chat respectful. Warning ${strikes}/3.`,
    });
    return;
  }

  if (!(await botIsGroupAdmin(socket, chatId))) {
    await socket.sendMessage(chatId, {
      text: "That's your fourth bad-language warning. I couldn't remove you because I need to be a group admin.",
    });
    return;
  }

  const target = await groupParticipant(socket, chatId, sender);
  if (!target || target.admin) {
    await socket.sendMessage(chatId, {
      text: "That's your fourth bad-language warning, but I can't remove a group admin.",
    });
    return;
  }

  await socket.groupParticipantsUpdate(chatId, [sender], "remove");
  await store.clearStrikes(chatId, sender);
}

async function handleMessage(socket, message, store) {
  const chatId = message.key.remoteJid;
  if (
    !chatId ||
    chatId === "status@broadcast" ||
    isViewOnce(message.message)
  ) {
    return;
  }

  const text = extractText(message.message)?.trim();
  if (!text) return;

  if (chatId.endsWith("@g.us")) {
    if (!message.key.fromMe) {
      await moderateGroupMessage(socket, message, text, store);
      if (!isOwner(message)) return;
    }
  } else if (message.key.fromMe && !text.startsWith("!")) {
    return;
  }

  if (text.startsWith("!")) {
    if (!isOwner(message)) {
      await socket.sendMessage(chatId, { text: "That command is owner-only." });
      return;
    }
    try {
      if (await handleOwnerCommand(socket, message, text, store)) return;
    } catch (error) {
      logger.error({ err: error, chatId }, "Bot command failed");
      await socket.sendMessage(chatId, {
        text: "That command failed. Check the bot logs and try again.",
      });
      return;
    }
  }

  if (chatId.endsWith("@g.us") || message.key.fromMe) return;

  const history = conversations.get(chatId) || [];
  const nextHistory = appendConversation(
    history,
    "user",
    text,
    maxHistoryMessages,
  );

  try {
    const reply = await ai.getReply(nextHistory);
    conversations.set(
      chatId,
      appendConversation(nextHistory, "assistant", reply, maxHistoryMessages),
    );
    await socket.sendMessage(chatId, { text: reply }, { quoted: message });
  } catch (error) {
    logger.error({ err: error, chatId }, "Failed to process incoming message");
    await socket.sendMessage(chatId, {
      text: "Sorry, I couldn't get a reply right now. Please try again in a bit.",
    });
  }
}

async function deliverReminders(store) {
  if (!activeSocket || reminderDeliveryRunning) return;

  reminderDeliveryRunning = true;
  try {
    for (const reminder of store.getDueReminders()) {
      try {
        await activeSocket.sendMessage(reminder.chatId, {
          text: `Reminder: ${reminder.text}`,
        });
        await store.removeReminder(reminder.id);
      } catch (error) {
        logger.error({ err: error, reminderId: reminder.id }, "Reminder delivery failed");
      }
    }
  } finally {
    reminderDeliveryRunning = false;
  }
}

async function connect() {
  const { state, saveCreds } = await useMultiFileAuthState("auth_info");
  const socket = makeWASocket({
    auth: state,
    logger: logger.child({ module: "baileys" }, { level: "silent" }),
    printQRInTerminal: false,
  });
  const store = await storePromise;

  activeSocket = socket;
  socket.ev.on("creds.update", saveCreds);
  socket.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr && !phoneNumber) qrcode.generate(qr, { small: true });

    if (connection === "open") {
      logger.info("WhatsApp connected.");
    } else if (connection === "close") {
      activeSocket = undefined;
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode === DisconnectReason.loggedOut) {
        logger.error("WhatsApp logged out. Remove auth_info/ and restart to pair again.");
        return;
      }

      if (reconnectScheduled) return;
      reconnectScheduled = true;
      setTimeout(() => {
        reconnectScheduled = false;
        connect().catch((error) =>
          logger.error({ err: error }, "Failed to reconnect to WhatsApp"),
        );
      }, 1_000);
    }
  });

  if (phoneNumber && !state.creds.registered && !pairingCodeRequested) {
    pairingCodeRequested = true;
    setTimeout(() => {
      socket
        .requestPairingCode(phoneNumber)
        .then((code) => logger.info({ code }, "Enter this WhatsApp pairing code"))
        .catch((error) => {
          pairingCodeRequested = false;
          logger.error({ err: error }, "Could not request WhatsApp pairing code");
        });
    }, 3_000);
  }

  socket.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const message of messages) {
      try {
        await handleMessage(socket, message, store);
      } catch (error) {
        logger.error({ err: error }, "Failed to handle incoming message");
      }
    }
  });
}

setInterval(() => {
  storePromise
    .then(deliverReminders)
    .catch((error) => logger.error({ err: error }, "Reminder scheduler failed"));
}, 10_000);

connect().catch((error) => {
  logger.fatal({ err: error }, "Failed to start WhatsApp bot");
  process.exitCode = 1;
});
