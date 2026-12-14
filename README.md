# WhatsApp AI Bot

A personal WhatsApp chatbot built with Baileys and any OpenAI-compatible chat-completions API.

## Setup

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and set `AI_API_KEY`. Set `AI_BASE_URL` and `AI_MODEL` to match your AI provider.
4. Run `npm start` and scan the QR code using **WhatsApp → Linked devices → Link a device**.
5. Send the linked account a direct message. The bot replies with the AI assistant.

The WhatsApp session is saved locally in `auth_info/`; keep that directory private. To unlink the session, remove `auth_info/` and restart the bot.

## Commands

- `!help` — show available commands.
- `!reset` — clear this chat's in-memory conversation.

For safety and to keep it personal, the bot ignores group chats and messages sent by the linked account. Conversations are kept in memory only, separately per chat, and are lost when the process restarts. Only text messages (including image/video captions) are sent to the AI API.

## Configuration

`AI_BASE_URL` should be the API base URL, such as `https://api.openai.com/v1`; the bot appends `/chat/completions`. `AI_MODEL` is the model name accepted by that API. The history limit counts user and assistant messages, not the system prompt.

Keep the bot running with `npm start`. Do not publish `.env` or `auth_info/`.
