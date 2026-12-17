import test from "node:test";
import assert from "node:assert/strict";
import type { PoolClient } from "pg";
import { calculateEarnedPoints, enrollGuest, hashPin, hashResetOtp, isOtpCooldownActive, LoyaltyError, redeemPoints, resetPin, earnPoints, verifyPin } from "@/lib/loyalty";
import { authenticationCodePayload } from "@/whatsapp-bot/meta";

type Runner = <T>(work: (client: PoolClient) => Promise<T>) => Promise<T>;

test("guest PINs use salted hashes and reject values that are not four digits", async () => {
  const first = await hashPin("4826");
  const second = await hashPin("4826");
  assert.notEqual(first, second);
  assert.equal(await verifyPin("4826", first), true);
  assert.equal(await verifyPin("1111", first), false);
  await assert.rejects(() => hashPin("123"), (error: unknown) => error instanceof LoyaltyError && error.status === 400);
});

test("enrollment sets a PIN for a legacy guest with no PIN, but never overwrites a set PIN", async () => {
  let currentHash: string | null = null;
  let updates = 0;
  const runner: Runner = async (work) => work({ query: async (sql: string, params: unknown[] = []) => {
    const q = sql.toLowerCase();
    if (q.includes("insert into guests")) return { rows: [], rowCount: 0 };
    if (q.includes("select id, pin_hash from guests")) return { rows: [{ id: "guest", pin_hash: currentHash }], rowCount: 1 };
    if (q.includes("update guests set pin_hash")) { currentHash = String(params[1]); updates++; return { rows: [], rowCount: 1 }; }
    if (q.includes("select id, name, phone_e164, points_balance")) return { rows: [{ id: "guest", name: "Nani", phone_e164: "+919876543210", points_balance: 0 }], rowCount: 1 };
    if (q.includes("from point_transactions")) return { rows: [], rowCount: 0 };
    if (q.includes("from stamp_cards")) return { rows: [{ card_number: 1, stamps_count: 10, status: "completed" }], rowCount: 1 };
    throw new Error(`Unexpected query: ${q}`);
  } } as unknown as PoolClient);
  const card = await enrollGuest({ phone: "09876543210", pin: "4826", name: "Nani" }, runner);
  assert.equal(card.guest.phone_e164, "+919876543210");
  assert.equal(card.legacyCards[0].status, "completed");
  assert.equal(await verifyPin("4826", currentHash!), true);
  currentHash = await hashPin("1234");
  const previousHash = currentHash;
  await assert.rejects(() => enrollGuest({ phone: "+919876543210", pin: "9999" }, runner), (error: unknown) => error instanceof LoyaltyError && error.status === 409);
  assert.equal(currentHash, previousHash);
  assert.equal(updates, 1);
});

test("bill earning uses the configured 10 percent and locks the customer row", async () => {
  assert.equal(calculateEarnedPoints(350, 10), 35);
  let balance = 4;
  let lockQuery = "";
  const runner: Runner = async (work) => work({ query: async (sql: string, params: unknown[] = []) => {
    const q = sql.toLowerCase();
    if (q.includes("select points_balance from guests")) { lockQuery = q; return { rows: [{ points_balance: balance }], rowCount: 1 }; }
    if (q.includes("select earn_percentage")) return { rows: [{ earn_percentage: "10" }], rowCount: 1 };
    if (q.includes("update guests set points_balance = points_balance +")) { balance += Number(params[1]); return { rows: [{ points_balance: balance }], rowCount: 1 }; }
    if (q.includes("insert into point_transactions")) return { rows: [], rowCount: 1 };
    throw new Error(`Unexpected query: ${q}`);
  } } as unknown as PoolClient);
  const result = await earnPoints({ phone: "9876543210", billAmount: 350 }, runner);
  assert.match(lockQuery, /for update/);
  assert.equal(result.points_added, 35);
  assert.equal(result.points_balance, 39);
});

test("redemption commits the failed PIN attempt and blocks further redemptions", async () => {
  process.env.CASHIER_SESSION_SECRET = "x".repeat(40);
  const pinHash = await hashPin("4826");
  let attempts = 4;
  let locked = false;
  const runner: Runner = async (work) => work({ query: async (sql: string, params: unknown[] = []) => {
    const q = sql.toLowerCase();
    if (q.includes("select pin_hash, points_balance")) return { rows: [{ pin_hash: pinHash, points_balance: 100, pin_failed_attempts: attempts, pin_locked_until: null }], rowCount: 1 };
    if (q.includes("update guests set pin_failed_attempts")) { attempts = Number(params[1]); locked = attempts >= 5; return { rows: [], rowCount: 1 }; }
    throw new Error(`Unexpected query: ${q}`);
  } } as unknown as PoolClient);
  await assert.rejects(() => redeemPoints({ phone: "+919876543210", points: 10, pin: "0000" }, runner), (error: unknown) => error instanceof LoyaltyError && error.status === 423);
  assert.equal(attempts, 5);
  assert.equal(locked, true);
});

test("redemption deducts points after PIN verification and rejects an over-redemption", async () => {
  process.env.CASHIER_SESSION_SECRET = "x".repeat(40);
  const pinHash = await hashPin("4826");
  let balance = 40;
  let attempts = 2;
  const runner: Runner = async (work) => work({ query: async (sql: string, params: unknown[] = []) => {
    const q = sql.toLowerCase();
    if (q.includes("select pin_hash, points_balance")) return { rows: [{ pin_hash: pinHash, points_balance: balance, pin_failed_attempts: attempts, pin_locked_until: null }], rowCount: 1 };
    if (q.includes("update guests set pin_failed_attempts = 0")) { attempts = 0; return { rows: [], rowCount: 1 }; }
    if (q.includes("update guests set points_balance = points_balance -")) { balance -= Number(params[1]); return { rows: [{ points_balance: balance }], rowCount: 1 }; }
    if (q.includes("insert into point_transactions")) return { rows: [], rowCount: 1 };
    throw new Error(`Unexpected query: ${q}`);
  } } as unknown as PoolClient);
  const success = await redeemPoints({ phone: "+919876543210", points: 15, pin: "4826" }, runner);
  assert.equal(success.points_balance, 25);
  await assert.rejects(() => redeemPoints({ phone: "+919876543210", points: 26, pin: "4826" }, runner), (error: unknown) => error instanceof LoyaltyError && error.status === 400);
  assert.equal(balance, 25);
});

test("successful OTP reset updates PIN and invalidates the OTP in the same transaction", async () => {
  process.env.CASHIER_SESSION_SECRET = "x".repeat(40);
  const otp = "000042";
  let otpInvalidated = false;
  let reset = false;
  const runner: Runner = async (work) => work({ query: async (sql: string, params: unknown[] = []) => {
    const q = sql.toLowerCase();
    if (q.includes("select id from guests")) return { rows: [{ id: "guest" }], rowCount: 1 };
    if (q.includes("select otp_hash, expires_at, attempts")) return { rows: [{ otp_hash: hashResetOtp("+919876543210", otp), expires_at: new Date(Date.now() + 60_000), attempts: 0 }], rowCount: 1 };
    if (q.includes("update guests set pin_hash")) { reset = true; return { rows: [], rowCount: 1 }; }
    if (q.includes("update pin_reset_otps set attempts = 5")) { otpInvalidated = true; return { rows: [], rowCount: 1 }; }
    throw new Error(`Unexpected query: ${q}`);
  } } as unknown as PoolClient);
  assert.deepEqual(await resetPin({ phone: "9876543210", otp, newPin: "2468" }, runner), { reset: true });
  assert.equal(reset, true);
  assert.equal(otpInvalidated, true);
});

test("OTP reset invalidates the code after five failures and keeps the send cooldown", async () => {
  process.env.CASHIER_SESSION_SECRET = "x".repeat(40);
  let attempts = 0;
  let invalidated = false;
  const runner: Runner = async (work) => work({ query: async (sql: string, params: unknown[] = []) => {
    const q = sql.toLowerCase();
    if (q.includes("select id from guests")) return { rows: [{ id: "guest" }], rowCount: 1 };
    if (q.includes("select otp_hash, expires_at, attempts")) return { rows: [{ otp_hash: hashResetOtp("+919876543210", "123456"), expires_at: new Date(Date.now() + 60_000), attempts }], rowCount: 1 };
    if (q.includes("update pin_reset_otps set attempts = $2")) { attempts = Number(params[1]); return { rows: [], rowCount: 1 }; }
    if (q.includes("update pin_reset_otps set attempts = 5")) { attempts = 5; invalidated = true; return { rows: [], rowCount: 1 }; }
    throw new Error(`Unexpected query: ${q}`);
  } } as unknown as PoolClient);
  for (let i = 0; i < 5; i++) {
    await assert.rejects(() => resetPin({ phone: "+919876543210", otp: "999999", newPin: "2468" }, runner), (error: unknown) => error instanceof LoyaltyError && error.status === 400);
  }
  assert.equal(attempts, 5);
  assert.equal(invalidated, true);
  const now = new Date();
  assert.equal(isOtpCooldownActive(now, new Date(now.getTime() + 59_999)), true);
  assert.equal(isOtpCooldownActive(now, new Date(now.getTime() + 60_000)), false);
});

test("Meta authentication template sends the OTP in the body and copy-code button parameter", () => {
  const payload = authenticationCodePayload("+919876543210", "001234", "hotel_pin_reset", "en_US");
  assert.equal(payload.to, "919876543210");
  assert.equal(payload.template.components[0].parameters[0].text, "001234");
  assert.equal(payload.template.components[1].type, "button");
  assert.equal(payload.template.components[1].sub_type, "url");
  assert.equal(payload.template.components[1].parameters[0].text, "001234");
});

test("retired stamp claim and QR token handlers return 410 JSON", async () => {
  const [{ POST: claim }, { GET: tokens }, { GET: token }] = await Promise.all([
    import("@/app/api/stamp/claim/route"),
    import("@/app/api/cashier/tokens/route"),
    import("@/app/api/cashier/tokens/[token]/route"),
  ]);
  for (const response of [await claim(), await tokens(), await token()]) {
    assert.equal(response.status, 410);
    assert.match(response.headers.get("content-type") || "", /application\/json/);
    assert.ok("error" in await response.json());
  }
});
