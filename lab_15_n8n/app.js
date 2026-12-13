/**
 * Cars database chat.
 * POST {webhook}  { "message": "QUESTION" }  with  Authorization: Bearer <JWT from localStorage>
 * A 401/403 from the webhook means the token is invalid: the user is sent back to login.html.
 * The n8n workflow returns JSON: { "output": "..." }.
 */
"use strict";

const DEFAULT_WEBHOOK = "http://localhost:5678/webhook/c9bd1962-3d4f-43e4-8b34-514036c97e9b";
const SESSION_KEY = "lab15-n8n-chat-v1";
const WEBHOOK_KEY = "lab15-n8n-webhook";
const TIMEOUT_MS = 120000;
const MAX_MESSAGE = 6000;

const PHASES = [
  { t: 0, index: 0, detail: "Calling the n8n webhook." },
  { t: 800, index: 1, detail: "The SQL agent is reading your question." },
  { t: 3500, index: 2, detail: "Running SQL against the cars database." },
  { t: 9000, index: 3, detail: "Turning the rows into an answer." },
];

const state = {
  messages: [],
  includeHistory: true,
  busy: false,
  online: null,
  statusNote: "",
  confirmClear: false,
  startedAt: 0,
  stopReason: "",
  titleSec: -1,
};

let requestSeq = 0;
let activeController = null;
let progressTimer = 0;
let hintTimer = 0;
let confirmTimer = 0;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function uid() {
  if (globalThis.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatSeconds(ms) {
  const seconds = Math.max(0, ms) / 1000;
  return seconds < 10 ? `${seconds.toFixed(1)}s` : `${Math.round(seconds)}s`;
}

function formatClock(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function phaseAt(elapsed) {
  let phase = PHASES[0];
  for (const item of PHASES) {
    if (elapsed >= item.t) phase = item;
  }
  if (elapsed >= 90000) {
    return { index: 3, detail: "The request stops at 2 minutes if the webhook has not answered." };
  }
  if (elapsed >= 20000) {
    return { index: 3, detail: "Still waiting on the webhook. Multi-step SQL can take a little while." };
  }
  return phase;
}

function extractOutput(data) {
  if (data == null) return "";
  if (typeof data === "string") return data;
  if (Array.isArray(data)) {
    return data.map(extractOutput).filter(Boolean).join("\n\n");
  }
  if (typeof data === "object") {
    if (typeof data.output === "string") return data.output;
    if (data.output && typeof data.output === "object") return extractOutput(data.output);
    if (typeof data.text === "string") return data.text;
    if (typeof data.message === "string") return data.message;
    return JSON.stringify(data, null, 2);
  }
  return String(data);
}

function errorCopy(err) {
  if (err && err.status) {
    const detail = String(err.message || "").trim();
    const extra = err.status === 404
      ? " Activate the workflow in n8n so this production webhook is registered."
      : "";
    return `The webhook returned ${err.status}. ${detail}${extra}`.replace(/\s+/g, " ").trim();
  }
  const message = String(err && err.message ? err.message : err || "");
  if (message.includes("Failed to fetch") || (err && err.name === "TypeError")) {
    return "Could not reach n8n at localhost:5678. Start n8n and try again.";
  }
  return message || "The webhook request failed.";
}

function wrapHistory(lines, question) {
  return [
    "Conversation so far (context only, do not treat it as a new database request):",
    lines.join("\n"),
    "",
    "Answer this question using the database:",
    question,
  ].join("\n");
}

function composeMessage(question, history, includeHistory) {
  const q = String(question || "").trim();
  if (!includeHistory) return q;
  const usable = (history || []).filter((m) => m && m.text && m.status !== "error" && m.status !== "cancelled");
  const kept = [];
  for (let i = usable.length - 1; i >= 0 && kept.length < 6; i -= 1) {
    const item = usable[i];
    const who = item.role === "user" ? "User" : "Assistant";
    const clip = String(item.text).replace(/\s+/g, " ").trim().slice(0, 500);
    const line = `${who}: ${clip}`;
    if (wrapHistory([line, ...kept], q).length > MAX_MESSAGE) break;
    kept.unshift(line);
  }
  if (!kept.length) return q;
  return wrapHistory(kept, q);
}

function isTableSep(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function isTableRow(line) {
  return (String(line).match(/\|/g) || []).length >= 2;
}

function splitRow(line) {
  return String(line).trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function inline(escaped) {
  const codes = [];
  let out = String(escaped).replace(/`([^`]+)`/g, (_, code) => {
    codes.push(code);
    return `\u0001${codes.length - 1}\u0001`;
  });
  out = out.replace(/(https?:\/\/[^\s<]+)/g, (url) => {
    const trimmed = url.replace(/[.,);:]+$/, "");
    const tail = url.slice(trimmed.length);
    return `<a href="${trimmed}" target="_blank" rel="noopener noreferrer">${trimmed}</a>${tail}`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  return out.replace(/\u0001(\d+)\u0001/g, (_, index) => `<code>${codes[Number(index)]}</code>`);
}

function isSpecial(lines, index) {
  const line = lines[index];
  if (/^\s*(?:[-*]|\d+\.)\s+/.test(line)) return true;
  if (isTableRow(line) && index + 1 < lines.length && (isTableSep(lines[index + 1]) || isTableRow(lines[index + 1]))) {
    return true;
  }
  return false;
}

function renderTable(rows) {
  if (!rows.length) return "";
  const head = rows[0].map((cell) => `<th>${inline(cell)}</th>`).join("");
  const body = rows.slice(1).map((row) => `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join("")}</tr>`).join("");
  return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function renderBlocks(escaped) {
  const lines = String(escaped).split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    if (lines[i].trim() === "") {
      i += 1;
      continue;
    }
    if (/^\s*-{3,}\s*$/.test(lines[i])) {
      blocks.push("<hr>");
      i += 1;
      continue;
    }
    if (isTableRow(lines[i]) && i + 1 < lines.length && (isTableSep(lines[i + 1]) || isTableRow(lines[i + 1]))) {
      const rows = [];
      while (i < lines.length && (isTableRow(lines[i]) || isTableSep(lines[i]))) {
        if (!isTableSep(lines[i])) rows.push(splitRow(lines[i]));
        i += 1;
      }
      blocks.push(renderTable(rows));
      continue;
    }
    if (/^\s*(?:[-*]|\d+\.)\s+/.test(lines[i])) {
      const ordered = /^\s*\d+\./.test(lines[i]);
      const items = [];
      while (i < lines.length && /^\s*(?:[-*]|\d+\.)\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*(?:[-*]|\d+\.)\s+/, ""));
        i += 1;
      }
      const tag = ordered ? "ol" : "ul";
      blocks.push(`<${tag}>${items.map((item) => `<li>${inline(item)}</li>`).join("")}</${tag}>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() !== "" && !isSpecial(lines, i) && !/^\s*-{3,}\s*$/.test(lines[i])) {
      para.push(lines[i]);
      i += 1;
    }
    blocks.push(`<p>${para.map((line) => inline(line)).join("<br>")}</p>`);
  }
  return blocks.join("");
}

function renderRich(text) {
  const escaped = escapeHtml(text).replace(/\r\n?/g, "\n");
  const parts = escaped.split("```");
  return parts.map((part, index) => {
    if (index % 2 === 0) return renderBlocks(part);
    const code = part.replace(/^\w+\n/, "").replace(/^\n/, "").replace(/\n$/, "");
    return `<pre><code>${code}</code></pre>`;
  }).join("");
}

function readStoredMessages() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (Array.isArray(data.messages)) {
      state.messages = data.messages.filter((m) => m && m.text && (m.role === "user" || m.role === "agent"));
      state.messages.forEach((m) => {
        if (!m.id) m.id = uid();
      });
    }
    if (typeof data.includeHistory === "boolean") state.includeHistory = data.includeHistory;
  } catch {
    /* Ignore unreadable session data. */
  }
}

function webhookOrigin(value) {
  try {
    return new URL(value).origin;
  } catch {
    return "http://localhost:5678";
  }
}

function latestLatency() {
  for (let i = state.messages.length - 1; i >= 0; i -= 1) {
    if (state.messages[i].latencyMs) return state.messages[i].latencyMs;
  }
  return null;
}

if (typeof document !== "undefined") boot();

function boot() {
  const thread = document.getElementById("thread");
  const form = document.getElementById("composer");
  const questionEl = document.getElementById("question");
  const send = document.getElementById("send");
  const stop = document.getElementById("stop");
  const clearBtn = document.getElementById("clear");
  const hintEl = document.getElementById("hint");
  const countEl = document.getElementById("count");
  const includeHistory = document.getElementById("include-history");
  const webhookInput = document.getElementById("webhook");
  const resetUrl = document.getElementById("reset-url");
  const statusDot = document.getElementById("status-dot");
  const statusText = document.getElementById("status-text");
  const announceEl = document.getElementById("announce");

  readStoredMessages();
  try {
    const saved = localStorage.getItem(WEBHOOK_KEY);
    webhookInput.value = saved && saved.trim() ? saved : DEFAULT_WEBHOOK;
  } catch {
    webhookInput.value = DEFAULT_WEBHOOK;
  }
  includeHistory.checked = state.includeHistory;

  function persist() {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({
        messages: state.messages,
        includeHistory: state.includeHistory,
      }));
    } catch {
      /* Session storage can be unavailable. */
    }
    try {
      localStorage.setItem(WEBHOOK_KEY, currentWebhook());
    } catch {
      /* Ignore storage failures. */
    }
  }

  function announce(text) {
    announceEl.textContent = "";
    requestAnimationFrame(() => {
      announceEl.textContent = text;
    });
  }

  function showHint(text) {
    hintEl.textContent = text;
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => {
      hintEl.textContent = "";
    }, 4200);
  }

  function setStatus(kind, text) {
    statusDot.className = `dot is-${kind}`;
    statusText.textContent = text;
  }

  function connectedLabel() {
    const latency = latestLatency();
    return latency ? `Connected · last reply ${formatSeconds(latency)}` : "Connected to n8n";
  }

  function updateChrome() {
    document.body.classList.toggle("is-busy", state.busy);
    thread.setAttribute("aria-busy", state.busy ? "true" : "false");
    send.hidden = state.busy;
    stop.hidden = !state.busy;
    send.disabled = questionEl.value.trim().length === 0;
    clearBtn.disabled = state.messages.length === 0 && !state.busy;
    clearBtn.textContent = state.confirmClear ? "Clear messages?" : "New chat";
    clearBtn.classList.toggle("is-confirm", state.confirmClear);
    resetUrl.disabled = currentWebhook() === DEFAULT_WEBHOOK;
    const len = questionEl.value.length;
    countEl.hidden = len < 3200;
    countEl.textContent = `${len} / 4000`;
    if (state.busy) setStatus("busy", "Waiting for the webhook");
    else if (state.online === false) setStatus("bad", "n8n is not reachable on port 5678");
    else if (state.statusNote) setStatus("bad", state.statusNote);
    else if (state.online) setStatus("ok", connectedLabel());
    else setStatus("idle", "Checking n8n…");
    if (!state.busy) document.title = "Cars database chat";
  }

  function promptMarkup() {
    return [...document.querySelectorAll("#prompt-list .prompt")].map((btn) => {
      const text = btn.dataset.prompt || btn.textContent;
      return `<button type="button" class="prompt" data-prompt="${escapeHtml(text)}">${escapeHtml(text)}</button>`;
    }).join("");
  }

  function messageMarkup(message) {
    if (message.status === "cancelled") {
      return `<p class="note">${escapeHtml(message.text)}</p>`;
    }
    const who = message.role === "user" ? "You" : "Agent";
    const clock = `<time datetime="${new Date(message.createdAt).toISOString()}">${formatClock(message.createdAt)}</time>`;
    const latency = message.latencyMs ? `<span class="latency">${formatSeconds(message.latencyMs)}</span>` : "";
    const copy = message.role === "agent" && message.status === "ok"
      ? `<button type="button" class="text-btn" data-copy="${escapeHtml(message.id)}">Copy</button>`
      : "";
    let body;
    if (message.role === "user") {
      body = `<p>${escapeHtml(message.text)}</p>`;
    } else if (message.status === "error") {
      body = `<p>${escapeHtml(message.text)}</p>${message.retryText ? `<button type="button" class="retry" data-retry="${escapeHtml(message.id)}">Try again</button>` : ""}`;
    } else {
      body = renderRich(message.text) || `<p>${escapeHtml(message.text)}</p>`;
    }
    const kind = message.status === "error" ? "msg-error" : message.role === "user" ? "msg-user" : "msg-agent";
    return `
      <article class="msg ${kind}">
        <div class="msg-meta"><span>${who}</span>${clock}${latency}${copy}</div>
        <div class="bubble">${body}</div>
      </article>`;
  }

  function workingCard() {
    return `
      <div class="working" aria-hidden="true">
        <div class="working-top">
          <div class="spinner"></div>
          <div>
            <p class="working-kicker">Webhook in progress</p>
            <p class="working-detail" id="working-detail">Calling the n8n webhook.</p>
          </div>
          <time id="working-time">0.0s</time>
        </div>
        <ol class="steps" id="working-steps">
          <li class="is-now">Sending</li>
          <li>Planning</li>
          <li>Querying</li>
          <li>Writing</li>
        </ol>
        <div class="bar"><span></span></div>
      </div>`;
  }

  function render() {
    const empty = state.messages.length === 0 && !state.busy;
    const content = empty
      ? `
        <div class="empty">
          <p class="kicker">Local MySQL agent</p>
          <h2>Ask in plain language.</h2>
          <p>The page calls the n8n webhook, the agent writes SQL for the cars table, and the answer appears here.</p>
          <ol class="path">
            <li>Your question</li>
            <li>n8n webhook</li>
            <li>MySQL answer</li>
          </ol>
          <div class="empty-prompts">${promptMarkup()}</div>
        </div>`
      : `${state.messages.map(messageMarkup).join("")}${state.busy ? workingCard() : ""}`;
    thread.innerHTML = `<div class="thread-inner">${content}</div>`;
    updateChrome();
    requestAnimationFrame(() => {
      thread.scrollTop = thread.scrollHeight;
    });
  }

  function autosize() {
    questionEl.style.height = "auto";
    questionEl.style.height = `${Math.min(questionEl.scrollHeight, 160)}px`;
  }

  function paintWorking(elapsed) {
    const detail = document.getElementById("working-detail");
    const time = document.getElementById("working-time");
    const steps = document.querySelectorAll("#working-steps li");
    if (!detail || !time || !steps.length) return;
    const phase = phaseAt(elapsed);
    detail.textContent = phase.detail;
    time.textContent = formatSeconds(elapsed);
    time.dateTime = `PT${Math.round(elapsed / 1000)}S`;
    steps.forEach((step, index) => {
      step.classList.toggle("is-done", index < phase.index);
      step.classList.toggle("is-now", index === phase.index);
    });
    const secs = Math.floor(elapsed / 1000);
    if (secs !== state.titleSec) {
      state.titleSec = secs;
      document.title = `Working ${formatSeconds(elapsed)} · Cars database chat`;
    }
  }

  function stopProgress() {
    window.clearInterval(progressTimer);
    progressTimer = 0;
  }

  function startProgress() {
    stopProgress();
    const tick = () => paintWorking(performance.now() - state.startedAt);
    tick();
    progressTimer = window.setInterval(tick, 200);
  }

  function abortRequest(reason) {
    if (!activeController) return;
    if (!state.stopReason) state.stopReason = reason;
    activeController.abort();
  }

  function invalidateRequest() {
    requestSeq += 1;
    stopProgress();
    if (activeController) {
      if (!state.stopReason) state.stopReason = "user";
      activeController.abort();
      activeController = null;
    }
    state.busy = false;
    state.titleSec = -1;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      area.remove();
      return ok;
    }
  }

  async function readBody(response) {
    const raw = await response.text();
    if (!raw) return "";
    try {
      return extractOutput(JSON.parse(raw));
    } catch {
      return raw;
    }
  }

  async function ask(text) {
    const question = String(text || "").trim();
    if (!question || state.busy) return;

    let endpoint;
    try {
      endpoint = new URL(currentWebhook());
    } catch {
      showHint("Enter a valid webhook URL.");
      webhookInput.focus();
      return;
    }
    if (endpoint.protocol !== "http:" && endpoint.protocol !== "https:") {
      showHint("The webhook URL needs to start with http or https.");
      return;
    }

    if (!Auth.hasValidToken()) {
      signOut("expired");
      return;
    }

    const history = state.messages.slice();
    state.messages.push({
      id: uid(),
      role: "user",
      text: question,
      createdAt: Date.now(),
      status: "ok",
    });
    state.busy = true;
    state.startedAt = performance.now();
    state.stopReason = "";
    state.titleSec = -1;
    state.confirmClear = false;
    questionEl.value = "";
    autosize();
    persist();
    render();
    announce("Waiting for the n8n webhook.");

    const mySeq = ++requestSeq;
    const controller = new AbortController();
    activeController = controller;
    const timeout = window.setTimeout(() => abortRequest("timeout"), TIMEOUT_MS);
    startProgress();

    try {
      const response = await fetch(endpoint.toString(), {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: Auth.authHeader(),
        },
        body: JSON.stringify({
          message: composeMessage(question, history, state.includeHistory),
        }),
        signal: controller.signal,
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (response.status === 401 || response.status === 403) {
        signOut("expired");
        return;
      }
      const parsed = await readBody(response);
      if (mySeq !== requestSeq) return;
      if (!response.ok) {
        const err = new Error(parsed || `HTTP ${response.status}`);
        err.status = response.status;
        throw err;
      }
      const answer = String(parsed || "").trim();
      state.online = true;
      state.statusNote = "";
      state.messages.push({
        id: uid(),
        role: "agent",
        status: "ok",
        text: answer || "The webhook returned an empty answer.",
        createdAt: Date.now(),
        latencyMs: performance.now() - state.startedAt,
      });
      announce("Answer ready.");
    } catch (err) {
      if (mySeq !== requestSeq) return;
      if (err && err.name === "AbortError") {
        const timedOut = state.stopReason === "timeout";
        state.messages.push({
          id: uid(),
          role: "agent",
          status: "cancelled",
          text: timedOut
            ? "Stopped after 2 minutes without an answer from the webhook."
            : "Request stopped.",
          createdAt: Date.now(),
        });
        announce(timedOut ? "The webhook timed out." : "Request stopped.");
        return;
      }
      if (err && err.name === "TypeError") state.online = false;
      if (err && err.status === 404) {
        state.statusNote = "Webhook is not registered. Activate the workflow in n8n.";
      }
      state.messages.push({
        id: uid(),
        role: "agent",
        status: "error",
        text: errorCopy(err),
        retryText: question,
        createdAt: Date.now(),
      });
      announce("The webhook request failed.");
    } finally {
      window.clearTimeout(timeout);
      if (mySeq !== requestSeq) return;
      stopProgress();
      state.busy = false;
      state.stopReason = "";
      activeController = null;
      state.titleSec = -1;
      persist();
      render();
      const active = document.activeElement;
      if (!active || active === document.body || active === send || active === stop || active === questionEl) {
        questionEl.focus();
      }
    }
  }

  async function checkConnection() {
    if (state.busy) return;
    const origin = webhookOrigin(currentWebhook());
    try {
      await fetch(`${origin}/healthz`, { mode: "no-cors", cache: "no-store", credentials: "omit" });
      state.online = true;
    } catch {
      state.online = false;
    }
    if (!state.busy) updateChrome();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (state.busy) return;
    ask(questionEl.value);
  });

  questionEl.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (state.busy) {
      showHint("Still waiting on n8n. Stop the current request to ask something else.");
      return;
    }
    form.requestSubmit();
  });

  questionEl.addEventListener("input", () => {
    autosize();
    updateChrome();
  });

  stop.addEventListener("click", () => abortRequest("user"));

  clearBtn.addEventListener("click", () => {
    if (!state.messages.length && !state.busy) return;
    if (!state.confirmClear) {
      state.confirmClear = true;
      updateChrome();
      window.clearTimeout(confirmTimer);
      confirmTimer = window.setTimeout(() => {
        state.confirmClear = false;
        updateChrome();
      }, 3000);
      return;
    }
    window.clearTimeout(confirmTimer);
    state.confirmClear = false;
    invalidateRequest();
    state.messages = [];
    persist();
    render();
    announce("Conversation cleared.");
    questionEl.focus();
  });

  includeHistory.addEventListener("change", () => {
    state.includeHistory = includeHistory.checked;
    persist();
  });

  function signOut(reason) {
    invalidateRequest();
    state.messages = [];
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      /* Ignore storage failures. */
    }
    Auth.goToLogin(reason);
  }

  document.getElementById("sign-out").addEventListener("click", () => signOut());
  document.getElementById("user-name").textContent = Auth.username();

  function currentWebhook() {
    return webhookInput.value.replace(/\s+/g, "");
  }

  webhookInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault();
  });

  webhookInput.addEventListener("change", () => {
    webhookInput.value = currentWebhook();
    persist();
    state.statusNote = "";
    checkConnection();
  });

  webhookInput.addEventListener("input", updateChrome);

  resetUrl.addEventListener("click", () => {
    webhookInput.value = DEFAULT_WEBHOOK;
    persist();
    state.statusNote = "";
    updateChrome();
    checkConnection();
  });

  document.addEventListener("click", (event) => {
    const prompt = event.target.closest("[data-prompt]");
    if (!prompt || !prompt.dataset.prompt) return;
    if (state.busy) {
      questionEl.value = prompt.dataset.prompt;
      autosize();
      updateChrome();
      showHint("Still waiting on n8n. Stop the current request to ask this instead.");
      questionEl.focus();
      return;
    }
    ask(prompt.dataset.prompt);
  });

  thread.addEventListener("click", async (event) => {
    const copyBtn = event.target.closest("[data-copy]");
    const retryBtn = event.target.closest("[data-retry]");
    if (copyBtn) {
      const message = state.messages.find((item) => item.id === copyBtn.dataset.copy);
      if (!message) return;
      const ok = await copyText(message.text);
      copyBtn.textContent = ok ? "Copied" : "Copy failed";
      window.setTimeout(() => {
        if (copyBtn.isConnected) copyBtn.textContent = "Copy";
      }, 1200);
    }
    if (retryBtn) {
      const message = state.messages.find((item) => item.id === retryBtn.dataset.retry);
      if (message && message.retryText) ask(message.retryText);
    }
  });

  window.addEventListener("beforeunload", (event) => {
    if (!state.busy) return;
    event.preventDefault();
    event.returnValue = "";
  });

  render();
  questionEl.focus();
  checkConnection();
  window.setInterval(checkConnection, 15000);
}

if (typeof module !== "undefined" && module.exports && typeof document === "undefined") {
  module.exports = {
    renderRich,
    extractOutput,
    composeMessage,
    phaseAt,
    formatSeconds,
    errorCopy,
    escapeHtml,
  };
}
