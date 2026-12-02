import { useState, type FormEvent } from "react";
import { api, errorMessage, type User } from "../api";

const DEMO_USERS = [
  { email: "dana@demo.com", note: "has a refund account" },
  { email: "omer@demo.com", note: "no refund account → asked for details" },
  { email: "maya@demo.com", note: "pending + already-refunded payments" },
];

export function Login({ onLogin }: { onLogin: (token: string, user: User) => void }) {
  const [email, setEmail] = useState("omer@demo.com");
  const [password, setPassword] = useState("demo123");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { token, user } = await api.login(email, password);
      onLogin(token, user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login card" onSubmit={submit}>
        <h1><span className="logo">◆</span> Support Desk</h1>
        <p className="muted">Billing and shipping agents, routed by LangGraph.</p>
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        {error && <div className="error">{error}</div>}
        <button className="primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>

        <div className="demo-users">
          <div className="muted small">Demo users (password <code>demo123</code>)</div>
          {DEMO_USERS.map((u) => (
            <button type="button" key={u.email} className="demo-user" onClick={() => { setEmail(u.email); setPassword(""); }}>
              <strong>{u.email}</strong>
              <span className="muted small">{u.note}</span>
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
