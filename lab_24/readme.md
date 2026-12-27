# Lab 24: Telegram voice agent

Send a voice message to a Telegram bot and get a voice message back. Text messages get a text answer.

```
Telegram voice (.ogg) ─► speech to text ─► LangChain agent ─► text to speech ─► Telegram voice (.mp3)
                          audio.ts          agent.ts           audio.ts
```

`index.ts` connects the steps. Speech and chat models all go through OpenRouter, so `OPENROUTER_API_KEY` is the only model key you need.

## Run

1. Create a bot: open [@BotFather](https://t.me/BotFather) in Telegram, send `/newbot` and copy the token.
2. Start the server:

```bash
cd lab_24/server
cp .env.example .env      # set TELEGRAM_BOT_TOKEN and OPENROUTER_API_KEY
npm install
npm run dev
```

3. Open your bot in Telegram, press **Start** and send a voice message.

The server uses **long polling**: it asks Telegram for new messages, so you need no public URL. Run only one copy per bot, or Telegram returns a `409 Conflict` error.

## Files (`server/src`)

| File | What it does |
|---|---|
| `index.ts` | Receives Telegram messages, runs the steps and replies |
| `audio.ts` | `speechToText()` and `textToSpeech()` |
| `agent.ts` | The agent: prompt, tools and memory |
| `config.ts` | Reads `.env` |

## Good to know

- **Memory:** each Telegram chat has its own history (`thread_id` is the chat id). It is kept in memory, so a restart clears it.
- **Tools:** the `tools` array in `agent.ts` is empty. Add tools there to let the agent do things.
- **Voice:** change `TTS_MODEL` and `TTS_VOICE` in `.env`.
- **Access:** anyone who finds the bot can use it, and you pay for the model calls. Add a check on the chat id before you share it.
- **Token:** whoever has the bot token controls the bot. Keep it in `.env` only. To replace it, send `/revoke` to BotFather.
