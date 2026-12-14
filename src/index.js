import "dotenv/config";
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import pino from "pino";
import qrcode from "qrcode-terminal";
import { createAiClient } from "./ai-client.js";
import { appendConversation, extractText } from "./conversation.js";

const logger = pino({ level: process.env.LOG_LEVEL || "info" });
const maxHistoryMessages = Math.max(
  2,
  Number.parseInt(process.env.MAX_HISTORY_MESSAGES || "12", 10) || 12,
);
const aiReply = createAiClient({
  apiKey: process.env.AI_API_KEY,
  baseUrl: process.env.AI_BASE_URL || "https://api.openai.com/v1",
  model: process.env.AI_MODEL || "gpt-4o-mini",
  systemPrompt:
    process.env.SYSTEM_PROMPT ||
    "You are a friendly, playful assistant chatting on WhatsApp.",
  maxOutputTokens:
    Number.parseInt(process.env.MAX_OUTPUT_TOKENS || "500", 10) || 500,
});
const conversations = new Map();
let reconnectScheduled = false;

async function handleMessage(socket, message) {
  const chatId = message.key.remoteJid;
  if (
    message.key.fromMe ||
    !chatId ||
    chatId === "status@broadcast" ||
    chatId.endsWith("@g.us")
  ) {
    return;
  }

  const text = extractText(message.message)?.trim();
  if (!text) return;

  if (text.toLowerCase() === "!help") {
    await socket.sendMessage(chatId, {
      text: "I'm your AI chat bot. Just send me a message!\n\n!help — show this help\n!reset — clear this chat's conversation",
    });
    return;
  }

  if (text.toLowerCase() === "!reset") {
    conversations.delete(chatId);
    await socket.sendMessage(chatId, {
      text: "Conversation cleared. Let's start fresh!",
    });
    return;
  }

  const history = conversations.get(chatId) || [];
  const nextHistory = appendConversation(
    history,
    "user",
    text,
    maxHistoryMessages,
  );

  try {
    const reply = await aiReply(nextHistory);
    const updatedHistory = appendConversation(
      nextHistory,
      "assistant",
      reply,
      maxHistoryMessages,
    );
    conversations.set(chatId, updatedHistory);
    await socket.sendMessage(chatId, { text: reply }, { quoted: message });
  } catch (error) {
    logger.error({ err: error, chatId }, "Failed to process incoming message");
    await socket.sendMessage(chatId, {
      text: "Sorry, I couldn't get a reply right now. Please try again in a bit.",
    });
  }
}

async function connect() {
  const { state, saveCreds } = await useMultiFileAuthState("auth_info");
  const socket = makeWASocket({
    auth: state,
    logger: logger.child({ module: "baileys" }, { level: "silent" }),
    printQRInTerminal: false,
  });

  socket.ev.on("creds.update", saveCreds);
  socket.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) qrcode.generate(qr, { small: true });

    if (connection === "open") {
      logger.info("WhatsApp connected.");
    } else if (connection === "close") {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode === DisconnectReason.loggedOut) {
        logger.error("WhatsApp logged out. Remove auth_info/ and scan a new QR code.");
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

  socket.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const message of messages) {
      await handleMessage(socket, message);
    }
  });
}

connect().catch((error) => {
  logger.fatal({ err: error }, "Failed to start WhatsApp bot");
  process.exitCode = 1;
});
