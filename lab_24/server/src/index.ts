/** Telegram side: voice in, voice out. Text in, text out. */
import { Telegraf } from "telegraf";
import { message } from "telegraf/filters";
import { askAgent } from "./agent.js";
import { speechToText, textToSpeech } from "./audio.js";
import { config } from "./config.js";

const bot = new Telegraf(config.TELEGRAM_BOT_TOKEN);

bot.start((ctx) => ctx.reply("Hello! Send me a voice message."));

bot.on(message("voice"), async (ctx) => {
  await ctx.sendChatAction("record_voice");

  // 1. Download the voice message
  const url = await ctx.telegram.getFileLink(ctx.message.voice.file_id);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Audio download failed: ${response.status}`);
  const audio = Buffer.from(await response.arrayBuffer());

  // 2. Speech to text
  const text = await speechToText(audio);
  if (!text) {
    await ctx.reply("I could not hear any words. Please try again.");
    return;
  }

  // 3. Ask the agent
  const answer = await askAgent(text, ctx.chat.id);

  // 4. Text to speech
  const voice = await textToSpeech(answer);

  // 5. Reply with a voice message
  await ctx.replyWithVoice({ source: voice, filename: "reply.mp3" });
});

bot.on(message("text"), async (ctx) => {
  await ctx.sendChatAction("typing");
  await ctx.reply(await askAgent(ctx.message.text, ctx.chat.id));
});

// One failed message must not stop the bot.
bot.catch(async (error, ctx) => {
  console.error("Failed to handle a message:", error);
  await ctx.reply("Something went wrong. Please try again.").catch(console.error);
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));

// Long polling: the bot asks Telegram for new messages, so no public URL is needed.
await bot.launch(() => console.log(`@${bot.botInfo?.username} is running. Send it a voice message.`));
