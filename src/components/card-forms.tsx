"use client";

import { FormEvent, useState } from "react";

type PointEntry = { id: string; type: "EARN" | "REDEEM" | "ADJUST"; bill_amount_inr: number | null; points_delta: number; balance_after: number; note: string | null; created_at: string };
type Account = { id: string; name: string | null; phone_e164: string; points_balance: number; created_at: string };
type LegacyCard = { card_number: number; stamps_count: number; status: string; created_at: string; completed_at: string | null };
type CardResult = { guest: Account; history: PointEntry[]; legacyCards: LegacyCard[]; pointValueInr: number };
type Mode = "enroll" | "lookup" | "request-reset" | "verify-reset";

export function CardForms({ compact = false }: { compact?: boolean }) {
  const [mode, setMode] = useState<Mode>("enroll");
  const [result, setResult] = useState<CardResult | null>(null);
  const [phone, setPhone] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function switchMode(next: Mode) { setMode(next); setResult(null); setNotice(""); setError(""); }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    const form = new FormData(event.currentTarget);
    const data = Object.fromEntries(form.entries());
    try {
      if (mode === "enroll") {
        const response = await fetch("/api/loyalty/enroll", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Could not create your rewards card.");
        setPhone(String(data.phone || "")); setResult(payload as CardResult);
      } else if (mode === "lookup") {
        const lookupPhone = String(data.phone || "");
        const response = await fetch(`/api/loyalty/lookup?phone=${encodeURIComponent(lookupPhone)}`, { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Could not find your rewards card.");
        setPhone(lookupPhone); setResult(payload as CardResult);
      } else if (mode === "request-reset") {
        const resetPhone = String(data.phone || "");
        const response = await fetch("/api/loyalty/pin-reset/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: resetPhone }) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Could not send a code.");
        setPhone(resetPhone); setMode("verify-reset"); setNotice("A six-digit code has been sent to your WhatsApp number.");
      } else {
        const response = await fetch("/api/loyalty/pin-reset/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, otp: data.otp, newPin: data.newPin }) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Could not reset the PIN.");
        setMode("lookup"); setNotice("Your PIN has been reset. Look up your points card with your phone number.");
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Please try again."); }
    finally { setBusy(false); }
  }

  const heading = mode === "enroll" ? "Get your rewards card" : mode === "lookup" ? "Check your points" : mode === "request-reset" ? "Reset your PIN" : "Choose a new PIN";
  return <section className={`card-join points-join ${compact ? "compact" : ""}`}>
    <div className="join-tabs" role="tablist" aria-label="Rewards card options">
      <button type="button" role="tab" aria-selected={mode === "enroll"} className={mode === "enroll" ? "selected" : ""} onClick={() => switchMode("enroll")}>Get a card</button>
      <button type="button" role="tab" aria-selected={mode === "lookup"} className={mode === "lookup" ? "selected" : ""} onClick={() => switchMode("lookup")}>Check points</button>
    </div>
    <h3>{heading}</h3>
    <p className="form-intro">{mode === "enroll" ? "Earn points every time you dine with us. Set a four-digit PIN for counter redemption." : mode === "lookup" ? "Enter your registered phone number to see your balance and recent activity." : mode === "request-reset" ? "We’ll send a short-lived verification code to your registered WhatsApp number." : "Enter the code sent to WhatsApp and choose a new four-digit PIN."}</p>
    {mode !== "verify-reset" ? <form onSubmit={submit}>
      {mode === "enroll" ? <>
        <label>Name <span className="optional-label">Optional</span><input name="name" placeholder="Your name" maxLength={100} autoComplete="name" /></label>
        <label>Phone number<input name="phone" placeholder="+91 98765 43210" type="tel" required autoComplete="tel" /></label>
        <label>Choose a 4-digit PIN<input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="new-password" required /></label>
      </> : <label>Phone number<input name="phone" placeholder="+91 98765 43210" type="tel" required autoComplete="tel" /></label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-notice" role="status">{notice}</p>}
      <button className="button button-dark submit-button" disabled={busy}>{busy ? "Please wait…" : mode === "enroll" ? "Create rewards card →" : mode === "lookup" ? "Show my points →" : "Send WhatsApp code →"}</button>
    </form> : <form onSubmit={submit}>
      <label>Six-digit WhatsApp code<input name="otp" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required autoComplete="one-time-code" /></label>
      <label>New 4-digit PIN<input name="newPin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required autoComplete="new-password" /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-notice" role="status">{notice}</p>}
      <button className="button button-dark submit-button" disabled={busy}>{busy ? "Please wait…" : "Reset PIN →"}</button>
    </form>}
    {mode === "lookup" && <button type="button" className="text-link" onClick={() => switchMode("request-reset")}>Forgot PIN?</button>}
    {(mode === "verify-reset" || mode === "request-reset") && <button type="button" className="text-link" onClick={() => switchMode("lookup")}>Back to points lookup</button>}
    {result && <RewardsCard result={result} />}
  </section>;
}

function RewardsCard({ result }: { result: CardResult }) {
  const { guest, history, legacyCards } = result;
  return <div className="rewards-result" role="status">
    <article className="rewards-card">
      <div className="ledger-topline"><span>VILLAGE TABLE SERIES</span><span className="card-status">REWARDS MEMBER</span></div>
      <div className="ledger-masthead"><img className="ledger-portrait" src="/assets/rambabu-portrait.png" alt="Hotel Rambabu portrait" /><span className="hotel-small">HOTEL</span><h2>RAMBABU</h2></div>
      <p className="ledger-quote">SEE YOU AGAIN.</p>
      <div className="points-balance"><span>YOUR POINTS BALANCE</span><strong>{guest.points_balance.toLocaleString("en-IN")}</strong><small>₹{guest.points_balance.toLocaleString("en-IN")} reward value</small></div>
      <p className="guest-details">{guest.name || "Rambabu Guest"}<span>|</span>{guest.phone_e164}</p>
      <p className="physical-reward-note">Earn 5% of your bill as points. Redeem in person at the counter with your PIN.</p>
    </article>
    <div className="points-history"><h4>RECENT POINTS HISTORY</h4>{history.length ? history.slice(0, 6).map((entry) => <div className="points-history-row" key={entry.id}><div><strong>{entry.type === "EARN" ? "Points earned" : entry.type === "REDEEM" ? "Redeemed at counter" : "Balance adjustment"}</strong><small>{entry.note || (entry.bill_amount_inr ? `Bill ₹${entry.bill_amount_inr}` : "Rewards activity")} · {new Date(entry.created_at).toLocaleDateString("en-IN")}</small></div><b className={entry.points_delta >= 0 ? "positive" : "negative"}>{entry.points_delta > 0 ? "+" : ""}{entry.points_delta}</b></div>) : <p>No points activity yet.</p>}</div>
    {legacyCards.length > 0 && <div className="points-history legacy-card-history"><h4>PAST VISIT CARDS · READ ONLY</h4>{legacyCards.map((card) => <div className="points-history-row" key={card.card_number}><div><strong>Collector card #{card.card_number} · {card.stamps_count}/10</strong><small>{card.status === "completed" ? "Present this completed card at the counter for your in-person reward." : "Previous visit history is preserved."}</small></div><b className={card.status === "completed" ? "positive" : ""}>{card.status === "completed" ? "COMPLETE" : "HISTORY"}</b></div>)}</div>}
  </div>;
}

export function GuestPortal() {
  return <main className="portal-page"><a href="/" className="portal-back">← Hotel Rambabu</a><p className="eyebrow">THE RAMBABU REWARDS CLUB</p><h1>Your rewards card</h1><p>Check your balance and recent points history, or create a card for your next visit.</p><CardForms compact /></main>;
}
