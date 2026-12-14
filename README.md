# WhatsApp AI Bot

A personal WhatsApp assistant built with Baileys and an OpenAI-compatible API.

## Setup

1. Install Node.js 20 or newer and run `npm install`.
2. Copy `.env.example` to `.env`. Set `AI_API_KEY`, your phone number with country code (digits only) for `PHONE_NUMBER`, and `OWNER_NUMBER`. The image API model must be supported by your provider.
3. Run `npm start`. The pairing code is printed in the terminal. On your phone, open **WhatsApp → Linked devices → Link a device → Link with phone number instead**, then enter the code. If `PHONE_NUMBER` is blank, the bot displays a QR code instead.
4. Keep the bot process running for auto-replies and reminders.

The WhatsApp session is stored in `auth_info/`; to unlink it, remove that folder and restart. Bot reminders and to-dos are stored in `data/state.json`. Keep both folders private and do not share `.env`.

## Features and commands

- AI auto-replies to direct messages, with separate in-memory conversation history per chat.
- `!image <prompt>` — generate and send an image. The configured AI provider must support its `/images/generations` endpoint.
- `!todo add <task>`, `!todo list`, `!todo done <id>` — persistent to-do list.
- `!remind <duration> <message>` — persistent reminder; durations use `s`, `m`, `h`, or `d` (for example `10m`, `2h`, `1d`; maximum 365 days).
- `!reset` — clear the current chat's AI history.
- `!kick @member` — owner-only group command. The bot must be a group admin; group admins cannot be kicked.
- `!help` — list commands.

Bot commands are owner-only. By default, `OWNER_NUMBER` is the same as `PHONE_NUMBER`; use digits and include the country code. Owner commands also work when sent from the linked account.

In groups, the bot uses the AI API to assess text and visible link context without opening links. It removes links judged unhelpful and warns the group. It removes messages judged to contain bad language, warns the sender three times, then attempts to remove them on the next offense. Automatic removals require the bot to be a group admin. Do not rely on AI moderation as the only group safety control; classifications can be wrong. Group message text is sent to your configured AI API for moderation.

View-once messages are ignored; the bot does not reveal or save their media. Groups are not used for AI chat replies. Only text messages and image/video captions are processed.

## Configuration

`AI_BASE_URL` is the API base URL (for example `https://api.openai.com/v1`); the bot appends `/chat/completions` and `/images/generations`. `AI_MODEL` is the chat model and `AI_IMAGE_MODEL` the image model accepted by that provider. Image generation is provider-dependent.

Keep the bot running with `npm start`. Do not publish `.env`, `auth_info/`, or `data/state.json`.
