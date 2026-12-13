/**
 * JWT session helpers shared by login.html and index.html.
 * The token lives in localStorage and is read from there every time it is needed.
 */
"use strict";

const Auth = (() => {
  const TOKEN_KEY = "lab15-jwt";
  const LOGIN_URL = "http://localhost:5678/webhook/login";
  const LOGIN_PAGE = "login.html";
  const AGENT_PAGE = "index.html";

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  }

  function setToken(token) {
    localStorage.setItem(TOKEN_KEY, token);
  }

  function clearToken() {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* Ignore storage failures. */
    }
  }

  function decodePayload(token) {
    try {
      const part = String(token).split(".")[1];
      if (!part) return null;
      const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
      return JSON.parse(atob(b64));
    } catch {
      return null;
    }
  }

  /** Structurally valid and not expired. The server still has the final say. */
  function hasValidToken() {
    const token = getToken();
    if (!token || token.split(".").length !== 3) return false;
    const payload = decodePayload(token);
    if (!payload) return false;
    if (typeof payload.exp === "number" && payload.exp * 1000 <= Date.now()) return false;
    return true;
  }

  function username() {
    const payload = decodePayload(getToken());
    return payload && payload.username ? String(payload.username) : "";
  }

  function authHeader() {
    return `Bearer ${getToken()}`;
  }

  function goToLogin(reason) {
    clearToken();
    const url = reason ? `${LOGIN_PAGE}?reason=${encodeURIComponent(reason)}` : LOGIN_PAGE;
    window.location.replace(url);
  }

  function goToAgent() {
    window.location.replace(AGENT_PAGE);
  }

  async function login(user, password) {
    const res = await fetch(LOGIN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ username: user, password }),
      cache: "no-store",
      credentials: "omit",
    });
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return { status: res.status, body };
  }

  return {
    getToken,
    setToken,
    clearToken,
    hasValidToken,
    username,
    authHeader,
    goToLogin,
    goToAgent,
    login,
  };
})();
