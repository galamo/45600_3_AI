import { useEffect, useRef, useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import { api, errorMessage, type ChatMessage, type PendingRefund, type TurnResult } from "../api";
import { RefundCard } from "./RefundCard";
import { Trace } from "./Trace";

const SUGGESTIONS = ["Something's wrong", "Where is my order?", "Refund my last payment"];

export function Chat({ onDataChanged }: { onDataChanged: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<PendingRefund | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  // The chat lives in the LangGraph checkpointer (thread = user), so reloads restore it.
  useEffect(() => {
    api.history()
      .then((h) => { setMessages(h.messages); setPending(h.pendingRefund); })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pending, busy]);

  function applyTurn(r: TurnResult) {
    if (r.reply) setMessages((m) => [...m, { role: "assistant", content: r.reply, trace: r.trace, route: r.route }]);
    else setMessages((m) => [...m, { role: "assistant", content: "_(no reply)_", trace: r.trace, route: r.route }]);
    setPending(r.pendingRefund);
    onDataChanged();
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy || pending) return;
    setInput("");
    setError("");
    setMessages((m) => [...m, { role: "user", content: message }]);
    setBusy("Routing…");
    try {
      applyTurn(await api.chat(message));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function decide(decision: "approve" | "reject") {
    setError("");
    setBusy(decision === "approve" ? "Issuing refund…" : "Cancelling refund…");
    try {
      applyTurn(await api.resume(decision));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function newChat() {
    await api.clearHistory();
    setMessages([]);
    setPending(null);
    setError("");
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  return (
    <div className="chat">
      <div className="chat-head">
        <h2>Chat</h2>
        <button className="link" onClick={newChat} disabled={!!busy || !messages.length}>New chat</button>
      </div>

      <div className="messages">
        {!messages.length && !busy && (
          <div className="empty-chat">
            <p className="muted">Ask about a payment, a refund, an order or a delivery.</p>
            <div className="chips">
              {SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === "assistant" && m.route && <div className={`route r-${m.route}`}>{m.route === "unclear" ? "clarify" : m.route} agent</div>}
            <div className="bubble">{m.role === "assistant" ? <Markdown>{m.content}</Markdown> : m.content}</div>
            {m.trace && <Trace events={m.trace} />}
          </div>
        ))}

        {pending && <RefundCard refund={pending} disabled={!!busy} onDecide={decide} />}
        {busy && <div className="msg assistant"><div className="bubble typing">{busy}</div></div>}
        <div ref={endRef} />
      </div>

      {error && <div className="error">{error}</div>}

      <form className="composer" onSubmit={onSubmit}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={pending ? "Approve or reject the refund first" : "Type a message…"}
          disabled={!!busy || !!pending}
          maxLength={2000}
          aria-label="Message"
        />
        <button className="primary" disabled={!!busy || !!pending || !input.trim()}>Send</button>
      </form>
    </div>
  );
}
