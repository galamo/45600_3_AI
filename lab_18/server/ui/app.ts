/**
 * Run page (compiled to public/app.js by `npm run build:ui`).
 * One button triggers the deployment and shows the agent's reply.
 */

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const log = $<HTMLDivElement>("#log");
const runBtn = $<HTMLButtonElement>("#run");
const statusEl = $<HTMLDivElement>("#status");

type RunOk = {
  runId: string;
  sessionId: string;
  agentId: string;
  text: string;
  stopReason: string;
};

function setStatus(text: string) {
  statusEl.textContent = text;
}

runBtn.onclick = async () => {
  runBtn.disabled = true;
  setStatus("Starting…");

  const el = document.createElement("div");
  el.className = "msg";
  el.innerHTML = `<div class="text typing"></div>`;
  log.append(el);
  log.scrollTop = log.scrollHeight;
  const textEl = el.querySelector(".text")!;

  try {
    const res = await fetch("/api/run", { method: "POST" });
    const body = (await res.json()) as RunOk & { error?: string };
    if (!res.ok || body.error) throw new Error(body.error || `request failed (${res.status})`);

    textEl.textContent = body.text || "(no text)";
    setStatus(`Idle · ${body.stopReason} · ${body.sessionId}`);
  } catch (err) {
    const message = (err as Error).message;
    textEl.textContent = message;
    el.classList.add("error");
    setStatus(message);
  } finally {
    textEl.classList.remove("typing");
    runBtn.disabled = false;
    log.scrollTop = log.scrollHeight;
  }
};
