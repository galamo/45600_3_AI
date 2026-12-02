import axios from "axios";

export interface User { id: number; name: string; email: string }
export interface TraceEvent { at: string; node: string; kind: string; label: string; result: string; ms?: number }
export interface PendingRefund { paymentId: number; reason: string; amount: number | null; product: string | null; method: string | null }
export interface ChatMessage { role: "user" | "assistant"; content: string; trace?: TraceEvent[]; route?: string | null }
export interface TurnResult { reply: string; route: string | null; trace: TraceEvent[]; pendingRefund: PendingRefund | null }

const TOKEN_KEY = "lab13.token";
const USER_KEY = "lab13.user";

export const http = axios.create({ baseURL: "/api" });

http.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export function errorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) return err.response?.data?.error ?? err.message;
  return err instanceof Error ? err.message : String(err);
}

export const session = {
  get(): User | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw && localStorage.getItem(TOKEN_KEY) ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  },
  save(token: string, user: User) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
};

export const api = {
  login: (email: string, password: string) =>
    http.post<{ token: string; user: User }>("/login", { email, password }).then((r) => r.data),
  history: () =>
    http.get<{ messages: ChatMessage[]; pendingRefund: PendingRefund | null }>("/history").then((r) => r.data),
  clearHistory: () => http.delete("/history"),
  chat: (message: string) => http.post<TurnResult>("/chat", { message }).then((r) => r.data),
  resume: (decision: "approve" | "reject") => http.post<TurnResult>("/chat/resume", { decision }).then((r) => r.data),
  data: <T,>(name: "products" | "orders" | "billing") => http.get<T>(`/data/${name}`).then((r) => r.data),
};
