"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type PointEntry = { id: string; type: string; bill_amount_inr: number | null; points_delta: number; balance_after: number; note: string | null; created_at: string };
type Customer = { guest: { id: string; name: string | null; phone_e164: string; points_balance: number }; history: PointEntry[]; legacyCards: Array<{ card_number: number; stamps_count: number; status: string; completed_at: string | null }>; earn_percentage: number; pin_locked_until: string | null };
type OrderItem = { name?: string; quantity?: number; unit_price_inr?: number; line_total_inr?: number; code?: string };
type Order = { id: string; order_code: string; phone_e164: string; items_json: OrderItem[]; total_amount_inr: number; fulfillment_note: string; payment_status: string; order_status: string; created_at: string };
type Tab = "points" | "orders";

function inr(value: number) { return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value); }
function time(value: string) { return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }); }

export function CashierDashboard() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<Tab>("points");
  const [phone, setPhone] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [bill, setBill] = useState("");
  const [redeem, setRedeem] = useState("");
  const [guestPin, setGuestPin] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState("ALL");
  const preview = useMemo(() => Math.round((Number(bill) || 0) * (customer?.earn_percentage ?? 10) / 100), [bill, customer?.earn_percentage]);

  const loadOrders = useCallback(async () => {
    const response = await fetch(`/api/cashier/orders?status=${filter}`, { cache: "no-store" });
    if (response.status === 401) { setAuthenticated(false); return; }
    if (response.ok) setOrders((await response.json() as { orders: Order[] }).orders);
  }, [filter]);

  useEffect(() => {
    let live = true;
    void fetch("/api/cashier/session", { cache: "no-store" }).then(async (response) => {
      const data = await response.json();
      if (live) setAuthenticated(Boolean(response.ok && data.authenticated));
    }).catch(() => { if (live) setAuthenticated(false); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!authenticated || tab !== "orders") return;
    void loadOrders();
    const timer = window.setInterval(() => void loadOrders(), 15_000);
    return () => window.clearInterval(timer);
  }, [authenticated, loadOrders, tab]);

  async function signIn(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/cashier/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not sign in.");
      setPin(""); setAuthenticated(true);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not sign in."); }
    finally { setBusy(false); }
  }

  async function lockScreen() {
    await fetch("/api/cashier/session", { method: "DELETE" });
    setAuthenticated(false); setCustomer(null); setOrders([]);
  }

  async function lookup(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice(""); setCustomer(null);
    try {
      const response = await fetch(`/api/cashier/points/lookup?phone=${encodeURIComponent(phone)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Customer not found.");
      setCustomer(data as Customer);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not look up customer."); }
    finally { setBusy(false); }
  }

  async function pointsAction(action: "earn" | "redeem", event: FormEvent) {
    event.preventDefault(); if (!customer) return;
    setBusy(true); setError(""); setNotice("");
    const body = action === "earn"
      ? { phone: customer.guest.phone_e164, billAmount: Number(bill), note: "Cashier bill" }
      : { phone: customer.guest.phone_e164, points: Number(redeem), pin: guestPin, note: "Cashier redemption" };
    try {
      const response = await fetch(`/api/cashier/points/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update points.");
      setNotice(action === "earn" ? `${data.points_added} points added.` : `${data.points_redeemed} points redeemed (${inr(data.value_inr)}).`);
      setBill(""); setRedeem(""); setGuestPin("");
      const refreshed = await fetch(`/api/cashier/points/lookup?phone=${encodeURIComponent(customer.guest.phone_e164)}`, { cache: "no-store" });
      if (refreshed.ok) setCustomer(await refreshed.json() as Customer);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not update points."); }
    finally { setBusy(false); }
  }

  async function orderAction(orderCode: string, action: "mark_paid" | "complete" | "cancel") {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/cashier/orders", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderCode, action }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update order.");
      setNotice(`${orderCode} updated.`); await loadOrders();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not update order."); }
    finally { setBusy(false); }
  }

  if (authenticated === null) return <main className="cashier-loading"><span className="loading-ring" />Opening counter…</main>;
  if (!authenticated) return <main className="cashier-login-page"><form className="cashier-login" onSubmit={signIn}>
    <p className="eyebrow">HOTEL RAMBABU · CASHIER COUNTER</p><h1>Counter locked</h1><p>Enter the four-digit counter PIN to continue.</p>
    <label>Cashier PIN<input value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))} type="password" inputMode="numeric" autoComplete="current-password" pattern="[0-9]{4}" maxLength={4} autoFocus required /></label>
    {error && <p className="form-error" role="alert">{error}</p>}<button className="button button-dark submit-button" disabled={busy}>{busy ? "Checking…" : "Unlock counter →"}</button>
  </form></main>;

  return <main className="cashier-page points-cashier-page">
    <header className="cashier-header"><div className="cashier-brand"><span>HOTEL</span><strong>RAMBABU</strong><small>CASHIER COUNTER · REWARDS &amp; ORDERS</small></div>
      <div className="cashier-header-actions"><span className="pin-indicator"><img src="/assets/cashier-dot.svg" width="6" height="6" alt="" /> PIN: VERIFIED</span><button onClick={() => void lockScreen()}>LOCK SCREEN</button></div>
    </header>
    <nav className="cashier-tabs" role="tablist" aria-label="Cashier workspace">
      <button role="tab" aria-selected={tab === "points"} className={tab === "points" ? "selected" : ""} onClick={() => { setTab("points"); setError(""); }}>Points &amp; Rewards</button>
      <button role="tab" aria-selected={tab === "orders"} className={tab === "orders" ? "selected" : ""} onClick={() => { setTab("orders"); setError(""); }}>Online Orders <span>{orders.length}</span></button>
    </nav>
    {notice && <p className="cashier-notice" role="status">{notice}</p>}
    {error && <p className="cashier-error" role="alert">{error}</p>}
    {tab === "points" ? <section className="cashier-points-layout">
      <div className="cashier-panel customer-search"><p className="eyebrow">CUSTOMER LOOKUP</p><h1>Points &amp; rewards</h1><p>Find a member by phone to add or redeem points.</p>
        <form className="cashier-search-form" onSubmit={lookup}><label>Customer phone<input value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" placeholder="+91 98765 43210" required /></label><button className="button button-gold" disabled={busy}>{busy ? "Searching…" : "Find customer"}</button></form>
        {customer && <div className="customer-summary"><div><small>MEMBER</small><strong>{customer.guest.name || "Rambabu Guest"}</strong><span>{customer.guest.phone_e164}</span></div><div className="customer-balance"><small>AVAILABLE</small><strong>{customer.guest.points_balance}</strong><span>{inr(customer.guest.points_balance)}</span></div>{customer.pin_locked_until && new Date(customer.pin_locked_until) > new Date() && <p className="locked-badge">PIN locked until {time(customer.pin_locked_until)}</p>}</div>}
        {customer?.legacyCards?.some((card) => card.status === "completed") && <div className="legacy-counter-rewards"><h3>Legacy physical rewards</h3>{customer.legacyCards.filter((card) => card.status === "completed").map((card) => <p key={card.card_number}>Completed collector card #{card.card_number} · {card.completed_at ? new Date(card.completed_at).toLocaleDateString("en-IN") : "completion recorded"}. Verify and honor in person.</p>)}</div>}
        {customer && <div className="cashier-history"><h3>Recent activity</h3>{customer.history.length ? customer.history.slice(0, 6).map((entry) => <div className="cashier-history-row" key={entry.id}><span>{entry.type} · {entry.note || "Counter"}</span><strong className={entry.points_delta >= 0 ? "positive" : "negative"}>{entry.points_delta > 0 ? "+" : ""}{entry.points_delta}</strong></div>) : <p>No points activity yet.</p>}</div>}
      </div>
      <div className="cashier-actions-column">
        <form className="cashier-panel points-action" onSubmit={(event) => void pointsAction("earn", event)}><p className="eyebrow">BILL ENTRY</p><h2>Add points</h2><label>Total bill amount<input type="number" min="1" step="1" value={bill} onChange={(event) => setBill(event.target.value)} placeholder="₹ 350" required /></label><div className="points-preview"><span>POINTS TO AWARD</span><strong>{preview}</strong><small>{customer?.earn_percentage ?? 10}% of bill · 1 point = ₹1</small></div><button className="button button-gold" disabled={!customer || busy}>Add points</button></form>
        <form className="cashier-panel points-action redeem-action" onSubmit={(event) => void pointsAction("redeem", event)}><p className="eyebrow">IN-PERSON REDEMPTION</p><h2>Redeem points</h2><label>Points to redeem<input type="number" min="1" step="1" max={customer?.guest.points_balance ?? undefined} value={redeem} onChange={(event) => setRedeem(event.target.value)} placeholder="Points" required /></label><label>Customer’s 4-digit PIN<input type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={guestPin} onChange={(event) => setGuestPin(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="••••" required /></label><button className="button button-dark" disabled={!customer || busy}>Verify PIN &amp; redeem</button></form>
      </div>
    </section> : <section className="orders-workspace">
      <div className="orders-heading"><div><p className="eyebrow">WHATSAPP ORDER QUEUE</p><h1>Online orders</h1></div><button className="button button-outline" onClick={() => void loadOrders()}>Refresh</button></div>
      <div className="order-filters" aria-label="Filter orders">{[["ALL", "All"], ["AWAITING_PAYMENT", "Awaiting payment"], ["PAID", "Paid / confirmed"], ["COMPLETED", "Completed"], ["CANCELLED", "Cancelled"]].map(([value, label]) => <button key={value} className={filter === value ? "selected" : ""} onClick={() => setFilter(value)}>{label}</button>)}</div>
      {orders.length ? <div className="orders-list">{orders.map((order) => <article className="order-card" key={order.id}>
        <header><div><span className="order-code">{order.order_code}</span><span className="order-phone">{order.phone_e164}</span></div><time>{time(order.created_at)}</time></header>
        <div className="order-body"><div className="order-items">{(Array.isArray(order.items_json) ? order.items_json : []).map((item, index) => <div key={`${item.code || item.name}-${index}`}><span>{item.quantity ?? 1} × {item.name || item.code || "Menu item"}</span><b>{inr(item.line_total_inr ?? (item.quantity ?? 1) * (item.unit_price_inr ?? 0))}</b></div>)}</div><strong className="order-total">Total <b>{inr(order.total_amount_inr)}</b></strong><p className="fulfillment-note">{order.fulfillment_note}</p></div>
        <footer><div><span className={`order-badge ${order.payment_status.toLowerCase()}`}>{order.payment_status.replaceAll("_", " ")}</span><span className={`order-badge ${order.order_status.toLowerCase()}`}>{order.order_status.replaceAll("_", " ")}</span></div><div className="order-actions">{order.order_status === "AWAITING_PAYMENT" && <button disabled={busy} onClick={() => void orderAction(order.order_code, "mark_paid")}>Mark paid / confirm</button>}{order.order_status === "CONFIRMED" && order.payment_status === "PAID" && <button disabled={busy} onClick={() => void orderAction(order.order_code, "complete")}>Mark completed</button>}{!["COMPLETED", "CANCELLED"].includes(order.order_status) && <button className="cancel-order" disabled={busy} onClick={() => void orderAction(order.order_code, "cancel")}>Cancel order</button>}</div></footer>
      </article>)}</div> : <div className="orders-empty"><strong>No orders in this view.</strong><span>New WhatsApp orders will appear here automatically.</span></div>}
    </section>}
  </main>;
}
