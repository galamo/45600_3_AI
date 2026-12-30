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

## How the communication works

Your phone, Telegram Desktop and the server never talk to each other directly. Everything goes through Telegram's cloud.

```mermaid
flowchart LR
  subgraph account["Your Telegram account"]
    phone["Phone app"]
    desktop["Telegram Desktop"]
  end
  cloud["Telegram cloud<br/>stores the chat"]
  server["Bot server<br/>npm run dev"]
  router["OpenRouter<br/>speech and chat models"]

  phone <-->|"sync"| cloud
  desktop <-->|"sync"| cloud
  server <-->|"get messages, send replies"| cloud
  server <-->|"API calls"| router
```

One voice message, step by step:

```mermaid
sequenceDiagram
  participant P as Phone
  participant D as Telegram Desktop
  participant T as Telegram cloud
  participant S as Bot server
  participant O as OpenRouter

  S->>T: Any new messages? (long polling)
  P->>T: Voice message
  T-->>D: Sync your voice message
  T-->>S: New message with chat id and file id
  S->>T: Download the audio
  T-->>S: OGG file
  S->>O: Speech to text
  O-->>S: Your words
  S->>O: Ask the agent's chat model
  O-->>S: Answer
  S->>O: Text to speech
  O-->>S: MP3 file
  S->>T: Send voice reply to the chat id
  T-->>P: Reply
  T-->>D: Same reply
```

The server replies to a **chat id**, not to a device. It does not know whether you wrote from the phone or the computer. Telegram delivers the reply to every device signed in to the same account.

### The reply is on my phone but not on my computer

- **Telegram Desktop uses another account.** This is the first thing to check: compare the phone number in **Settings** on both. Each account has its own private chat with the bot, so one account never sees the other's messages.

```mermaid
flowchart LR
  phone["Phone<br/>account A"] <--> chatA["Chat A with the bot<br/>message and reply"]
  desktop["Telegram Desktop<br/>account B"] <--> chatB["Chat B with the bot<br/>empty"]
  chatA <--> server["Bot server"]
  chatB <--> server
```

- **Telegram Desktop is not in sync.** If the account is the same, look for "Connecting..." or "Updating...", then quit and reopen the app. Also check that you opened the same bot username on both.
- **You are looking at the terminal.** The server prints a line when it starts, and errors. It does not print messages or replies.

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
