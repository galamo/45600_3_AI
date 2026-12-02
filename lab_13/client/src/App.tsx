import { useCallback, useEffect, useState } from "react";
import { http, session, type User } from "./api";
import { BillingTab } from "./components/BillingTab";
import { Chat } from "./components/Chat";
import { Login } from "./components/Login";
import { OrdersTab } from "./components/OrdersTab";
import { ProductsTab } from "./components/ProductsTab";

const TABS = [
  { id: "chat", label: "Chat" },
  { id: "products", label: "Products" },
  { id: "orders", label: "Orders & Shipping" },
  { id: "billing", label: "Billing & Refunds" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function App() {
  const [user, setUser] = useState<User | null>(() => session.get());
  const [tab, setTab] = useState<TabId>("chat");
  // Bumped after every chat / resume response → data tabs refetch and flash changed rows.
  const [dataVersion, setDataVersion] = useState(0);
  // Tabs that changed while not visible get a dot until opened.
  const [dirty, setDirty] = useState<Set<TabId>>(new Set());

  const logout = useCallback(() => {
    session.clear();
    setUser(null);
  }, []);

  useEffect(() => {
    const id = http.interceptors.response.use(undefined, (err) => {
      if (err?.response?.status === 401 && user) logout();
      return Promise.reject(err);
    });
    return () => http.interceptors.response.eject(id);
  }, [user, logout]);

  const markChanged = useCallback(
    (id: TabId) => setDirty((d) => (d.has(id) ? d : new Set(d).add(id))),
    [],
  );

  function open(id: TabId) {
    setTab(id);
    setDirty((d) => {
      const n = new Set(d);
      n.delete(id);
      return n;
    });
  }

  if (!user) {
    return (
      <Login
        onLogin={(token, u) => {
          session.save(token, u);
          setUser(u);
          setTab("chat");
        }}
      />
    );
  }

  return (
    <div className="app" key={user.id}>
      <header className="topbar">
        <div className="brand">
          <span className="logo">◆</span> Support Desk <span className="muted">· lab 13</span>
        </div>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? "tab active" : "tab"}
              onClick={() => open(t.id)}
            >
              {t.label}
              {dirty.has(t.id) && tab !== t.id && <span className="dot" aria-label="updated" />}
            </button>
          ))}
        </nav>
        <div className="user">
          <span>{user.name}</span>
          <button className="link" onClick={logout}>Log out</button>
        </div>
      </header>

      {/* All tabs stay mounted so they can diff each refetch against the previous one. */}
      <main>
        <section hidden={tab !== "chat"} className="panel chat-panel">
          <Chat onDataChanged={() => setDataVersion((v) => v + 1)} />
        </section>
        <section hidden={tab !== "products"} className="panel">
          <ProductsTab version={dataVersion} onChanged={() => tab !== "products" && markChanged("products")} />
        </section>
        <section hidden={tab !== "orders"} className="panel">
          <OrdersTab version={dataVersion} onChanged={() => tab !== "orders" && markChanged("orders")} />
        </section>
        <section hidden={tab !== "billing"} className="panel">
          <BillingTab version={dataVersion} onChanged={() => tab !== "billing" && markChanged("billing")} />
        </section>
      </main>
    </div>
  );
}
