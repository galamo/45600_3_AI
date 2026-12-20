/**
 * Chat UI (compiled to public/app.js by `npm run build:ui`).
 * Type a message, or tap the mic to record and tap again to send.
 * The server invokes Lab 9 Ticket Management MCP tools and streams the reply (text + optional MP3).
 */

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const log = $<HTMLDivElement>("#log");
const input = $<HTMLTextAreaElement>("#input");
const sendBtn = $<HTMLButtonElement>("#send");
const micBtn = $<HTMLButtonElement>("#mic");
const voiceToggle = $<HTMLInputElement>("#voice");
const statusEl = $<HTMLDivElement>("#status");
const mcpPill = $<HTMLSpanElement>("#mcp-status");

let threadId = crypto.randomUUID();
const transcript: { role: "user" | "assistant"; text: string }[] = [];
let busy = false;

// ---------- MCP status ----------

async function refreshMcpStatus() {
  const label = mcpPill.querySelector(".label")!;
  try {
    const res = await fetch("/api/mcp/status");
    const data = (await res.json()) as {
      connected: boolean;
      url: string;
      tools: { name: string; description: string }[];
      error?: string;
    };
    mcpPill.classList.toggle("ok", data.connected);
    mcpPill.classList.toggle("err", !data.connected);
    if (data.connected) {
      label.textContent = `MCP: ${data.tools.length} tools`;
      mcpPill.title = `Connected to ${data.url}\nTools: ${data.tools.map((t) => t.name).join(", ")}`;
    } else {
      label.textContent = "MCP: offline";
      mcpPill.title = `${data.url}\n${data.error ?? "Not connected"}`;
    }
  } catch (err) {
    mcpPill.classList.remove("ok");
    mcpPill.classList.add("err");
    label.textContent = "MCP: error";
    mcpPill.title = String(err);
  }
}

// ---------- rendering ----------

function bubble(role: "user" | "assistant"): HTMLDivElement {
  const el = document.createElement("div");
  el.className = `msg ${role}`;
  el.innerHTML = `<div class="tools"></div><div class="text"></div><div class="extras"></div>`;
  log.append(el);
  log.scrollTop = log.scrollHeight;
  return el;
}

function addToolBadge(el: HTMLElement, toolName: string) {
  const badge = document.createElement("span");
  badge.className = "tool-badge";
  badge.textContent = `MCP: ${toolName}`;
  el.querySelector(".tools")!.append(badge);
}

function addAudio(el: HTMLElement, src: string, downloadHref: string, filename: string, autoplay = false) {
  const extras = el.querySelector(".extras")!;
  extras.innerHTML = "";
  const audio = document.createElement("audio");
  audio.controls = true;
  audio.preload = "auto";
  audio.src = src;
  const dl = document.createElement("a");
  dl.href = downloadHref;
  dl.download = filename;
  dl.textContent = "Download";
  dl.className = "dl";
  extras.append(audio, dl);
  if (autoplay) audio.play().catch(() => {}); // blocked autoplay → controls remain usable
}

function addReadAloud(el: HTMLElement, text: string) {
  const btn = document.createElement("button");
  btn.className = "ghost";
  btn.textContent = "Read aloud";
  btn.onclick = async () => {
    btn.disabled = true;
    btn.textContent = "Generating…";
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const { url } = (await res.json()) as { url: string };
    addAudio(el, url, `${url}?download=1`, "reply.mp3", true);
  };
  el.querySelector(".extras")!.append(btn);
}

function setStatus(text: string) {
  statusEl.textContent = text;
}

// ---------- talking to the server (SSE over fetch POST) ----------

type Payload = { text?: string; audio?: string; mimeType?: string };

async function send(payload: Payload, userEl: HTMLElement) {
  busy = true;
  sendBtn.disabled = micBtn.disabled = true;
  const botEl = bubble("assistant");
  const botText = botEl.querySelector(".text")!;
  botText.classList.add("typing");
  let answer = "";
  const steps: string[] = [];
  setStatus(payload.audio ? "Uploading audio…" : "Thinking…");

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId, voice: voiceToggle.checked, ...payload }),
    });
    if (!res.ok || !res.body) throw new Error(await res.text());

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let cut: number;
      while ((cut = buffer.indexOf("\n\n")) >= 0) {
        const raw = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        const event = /^event: (.*)$/m.exec(raw)?.[1];
        const data = JSON.parse(/^data: (.*)$/m.exec(raw)?.[1] ?? "null");

        if (event === "node") {
          steps.push(`${data.node} ${data.ms}ms`);
          setStatus(steps.join("  →  "));
        } else if (event === "transcript") {
          userEl.querySelector(".text")!.textContent = data;
          transcript.push({ role: "user", text: data });
        } else if (event === "tool") {
          addToolBadge(botEl, data);
        } else if (event === "token") {
          answer += data;
          botText.textContent = answer;
          log.scrollTop = log.scrollHeight;
        } else if (event === "audio") {
          addAudio(botEl, data, `${data}?download=1`, "reply.mp3", true);
        } else if (event === "error") {
          throw new Error(data);
        } else if (event === "done") {
          setStatus(`${steps.join("  →  ")}  ·  total ${data.ms}ms`);
        }
      }
    }
    transcript.push({ role: "assistant", text: answer });
    if (!voiceToggle.checked && answer) addReadAloud(botEl, answer);
  } catch (err) {
    botText.textContent = `⚠ ${(err as Error).message}`;
    botEl.classList.add("error");
    setStatus("");
  } finally {
    botText.classList.remove("typing");
    busy = false;
    sendBtn.disabled = micBtn.disabled = false;
  }
}

function sendText() {
  const text = input.value.trim();
  if (!text || busy) return;
  input.value = "";
  const el = bubble("user");
  el.querySelector(".text")!.textContent = text;
  transcript.push({ role: "user", text });
  send({ text }, el);
}

// ---------- recording ----------

let recorder: MediaRecorder | null = null;
let timer = 0;

async function toggleRecording() {
  if (recorder) {
    recorder.stop();
    return;
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
  if (!stream) {
    setStatus("Microphone permission denied.");
    return;
  }
  const chunks: Blob[] = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    clearInterval(timer);
    micBtn.classList.remove("rec");
    micBtn.setAttribute("aria-label", "Record");
    const mimeType = recorder!.mimeType;
    recorder = null;

    const blob = new Blob(chunks, { type: mimeType });
    if (blob.size < 1000) {
      setStatus("Recording too short.");
      return;
    }
    const url = URL.createObjectURL(blob);
    const ext = mimeType.includes("mp4") ? "m4a" : mimeType.includes("ogg") ? "ogg" : "webm";
    const el = bubble("user");
    el.querySelector(".text")!.textContent = "Transcribing…";
    addAudio(el, url, url, `my-voice.${ext}`);

    const base64 = await blobToBase64(blob);
    send({ audio: base64, mimeType }, el);
  };
  recorder.start();
  micBtn.classList.add("rec");
  micBtn.setAttribute("aria-label", "Stop and send");
  const t0 = Date.now();
  timer = window.setInterval(() => setStatus(`● Recording ${((Date.now() - t0) / 1000).toFixed(1)}s — tap again to send`), 100);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1]);
    r.readAsDataURL(blob);
  });
}

// ---------- wiring ----------

sendBtn.onclick = sendText;
micBtn.onclick = () => !busy && toggleRecording();
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendText();
  }
});

$<HTMLButtonElement>("#new").onclick = () => {
  threadId = crypto.randomUUID();
  transcript.length = 0;
  log.innerHTML = "";
  setStatus("New conversation.");
};

$<HTMLButtonElement>("#export").onclick = () => {
  const md = transcript.map((m) => `**${m.role === "user" ? "You" : "Assistant"}:** ${m.text}`).join("\n\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
  a.download = "ticket-voice-chat.md";
  a.click();
};

refreshMcpStatus();
