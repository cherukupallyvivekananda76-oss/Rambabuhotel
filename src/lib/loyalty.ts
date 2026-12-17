import { createHmac, randomInt, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { PoolClient } from "pg";
import { withTransaction, getPool } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";

const scrypt = promisify(scryptCallback);
const pinPattern = /^\d{4}$/;

export class LoyaltyError extends Error {
  constructor(message: string, public status: number) { super(message); this.name = "LoyaltyError"; }
}

export function calculateEarnedPoints(billAmount: number, earnPercentage: number): number {
  return Math.round(billAmount * earnPercentage / 100);
}

export function isOtpCooldownActive(createdAt: Date, now = new Date()): boolean {
  return now.getTime() - createdAt.getTime() < 60_000;
}

function secret() {
  const value = process.env.CASHIER_SESSION_SECRET;
  if (!value || value.length < 32) throw new LoyaltyError("PIN recovery is not configured.", 503);
  return value;
}

export async function hashPin(pin: string): Promise<string> {
  if (!pinPattern.test(pin)) throw new LoyaltyError("PIN must be exactly four digits.", 400);
  const salt = randomBytes(16);
  const derived = await scrypt(pin, salt, 64) as Buffer;
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export async function verifyPin(pin: string, encoded: string): Promise<boolean> {
  const [, saltHex, hashHex] = encoded.split("$");
  if (!saltHex || !hashHex || !pinPattern.test(pin)) return false;
  try {
    const expected = Buffer.from(hashHex, "hex");
    const actual = await scrypt(pin, Buffer.from(saltHex, "hex"), expected.length) as Buffer;
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch { return false; }
}

export function phoneFrom(value: unknown): string {
  if (typeof value !== "string") throw new LoyaltyError("Enter a valid phone number.", 400);
  try { return normalizePhone(value); } catch { throw new LoyaltyError("Enter a valid phone number.", 400); }
}

export async function enrollGuest(input: { phone: string; pin: string; name?: string }, runTransaction: typeof withTransaction = withTransaction) {
  const phone = phoneFrom(input.phone);
  if (!pinPattern.test(input.pin)) throw new LoyaltyError("PIN must be exactly four digits.", 400);
  const pinHash = await hashPin(input.pin);
  return runTransaction(async (client) => {
    await client.query(
      `INSERT INTO guests (phone, phone_e164, name, email, pin_hash)
       VALUES ($1, $1, $2, NULL, NULL) ON CONFLICT DO NOTHING`,
      [phone, input.name?.trim() || null],
    );
    const found = await client.query<{ id: string; pin_hash: string | null }>(
      "SELECT id, pin_hash FROM guests WHERE phone_e164 = $1 FOR UPDATE", [phone],
    );
    const guest = found.rows[0];
    if (!guest) throw new LoyaltyError("Could not create your rewards account.", 503);
    if (guest.pin_hash) throw new LoyaltyError("A PIN is already set for this account. Use Forgot PIN to reset it.", 409);
    await client.query(
      `UPDATE guests SET pin_hash = $2, name = COALESCE($3, name), updated_at = now()
       WHERE id = $1`, [guest.id, pinHash, input.name?.trim() || null],
    );
    return getGuestCard(phone, client);
  });
}

export async function getGuestCard(phoneInput: string, client?: PoolClient) {
  const phone = phoneFrom(phoneInput);
  const queryable = client ?? getPool();
  const guestResult = await queryable.query<{
    id: string; name: string | null; phone_e164: string; points_balance: number;
    created_at: Date;
  }>(`SELECT id, name, phone_e164, points_balance, created_at FROM guests WHERE phone_e164 = $1`, [phone]);
  const guest = guestResult.rows[0];
  if (!guest) throw new LoyaltyError("ID does not exist. Create a rewards card first.", 404);
  const history = await queryable.query(
    `SELECT id, type, bill_amount_inr, points_delta, balance_after, note, created_at
     FROM point_transactions WHERE phone_e164 = $1 ORDER BY created_at DESC LIMIT 12`, [phone],
  );
  const legacyCards = await queryable.query(
    `SELECT card_number, stamps_count, status, created_at, completed_at
     FROM stamp_cards WHERE guest_id = $1 ORDER BY card_number DESC`, [guest.id],
  );
  return { guest, history: history.rows, legacyCards: legacyCards.rows, pointValueInr: 1 };
}

export async function earnPoints(input: { phone: string; billAmount: number; note?: string }, runTransaction: typeof withTransaction = withTransaction) {
  const phone = phoneFrom(input.phone);
  const billAmount = Number(input.billAmount);
  if (!Number.isSafeInteger(billAmount) || billAmount <= 0 || billAmount > 1_000_000) throw new LoyaltyError("Enter a whole bill amount between ₹1 and ₹10,00,000.", 400);
  return runTransaction(async (client) => {
    const result = await client.query<{ points_balance: number }>(
      "SELECT points_balance FROM guests WHERE phone_e164 = $1 FOR UPDATE", [phone],
    );
    if (!result.rows[0]) throw new LoyaltyError("Customer not found.", 404);
    const settings = await client.query<{ earn_percentage: string }>("SELECT earn_percentage FROM loyalty_settings WHERE id = 1");
    const percentage = Number(settings.rows[0]?.earn_percentage ?? 10);
    const points = calculateEarnedPoints(billAmount, percentage);
    if (points < 1) throw new LoyaltyError("This bill is too small to earn a point.", 400);
    const updated = await client.query<{ points_balance: number }>(
      `UPDATE guests SET points_balance = points_balance + $2, updated_at = now()
       WHERE phone_e164 = $1 RETURNING points_balance`, [phone, points],
    );
    const balance = updated.rows[0].points_balance;
    await client.query(
      `INSERT INTO point_transactions (phone_e164, type, bill_amount_inr, points_delta, balance_after, note)
       VALUES ($1, 'EARN', $2, $3, $4, $5)`, [phone, billAmount, points, balance, input.note?.trim() || null],
    );
    return { phone_e164: phone, bill_amount_inr: billAmount, points_added: points, points_balance: balance };
  });
}

export async function redeemPoints(input: { phone: string; points: number; pin: string; note?: string }, runTransaction: typeof withTransaction = withTransaction) {
  const phone = phoneFrom(input.phone);
  if (!Number.isSafeInteger(input.points) || input.points <= 0) throw new LoyaltyError("Enter a positive whole number of points.", 400);
  if (!pinPattern.test(input.pin)) throw new LoyaltyError("Enter the customer's four-digit PIN.", 400);
  const outcome = await runTransaction(async (client) => {
    const found = await client.query<{
      pin_hash: string | null; points_balance: number; pin_failed_attempts: number;
      pin_locked_until: Date | null;
    }>(`SELECT pin_hash, points_balance, pin_failed_attempts, pin_locked_until
        FROM guests WHERE phone_e164 = $1 FOR UPDATE`, [phone]);
    const guest = found.rows[0];
    if (!guest) throw new LoyaltyError("Customer not found.", 404);
    if (guest.pin_locked_until && guest.pin_locked_until > new Date()) throw new LoyaltyError("This account is temporarily locked. Try again later.", 423);
    if (!guest.pin_hash) throw new LoyaltyError("Customer has not set a rewards PIN.", 409);
    if (!await verifyPin(input.pin, guest.pin_hash)) {
      const attempts = guest.pin_failed_attempts + 1;
      await client.query(
        `UPDATE guests SET pin_failed_attempts = $2,
           pin_locked_until = CASE WHEN $2 >= 5 THEN now() + interval '15 minutes' ELSE NULL END,
           updated_at = now() WHERE phone_e164 = $1`, [phone, attempts],
      );
      return { error: attempts >= 5 ? "Too many incorrect PIN attempts. Account locked for 15 minutes." : "That customer PIN is incorrect.", status: attempts >= 5 ? 423 : 401 } as const;
    }
    await client.query("UPDATE guests SET pin_failed_attempts = 0, pin_locked_until = NULL WHERE phone_e164 = $1", [phone]);
    if (input.points > guest.points_balance) throw new LoyaltyError("Points to redeem exceed the available balance.", 400);
    const updated = await client.query<{ points_balance: number }>(
      `UPDATE guests SET points_balance = points_balance - $2, updated_at = now()
       WHERE phone_e164 = $1 RETURNING points_balance`, [phone, input.points],
    );
    const balance = updated.rows[0].points_balance;
    await client.query(
      `INSERT INTO point_transactions (phone_e164, type, points_delta, balance_after, note)
       VALUES ($1, 'REDEEM', $2, $3, $4)`, [phone, -input.points, balance, input.note?.trim() || null],
    );
    return { phone_e164: phone, points_redeemed: input.points, points_balance: balance, value_inr: input.points } as const;
  });
  if ("error" in outcome && outcome.error) throw new LoyaltyError(outcome.error, outcome.status ?? 400);
  return outcome;
}

export function hashResetOtp(phone: string, otp: string) { return createHmac("sha256", secret()).update(`${phone}:${otp}`).digest("hex"); }

export async function requestPinReset(phoneInput: string) {
  const phone = phoneFrom(phoneInput);
  if (!process.env.WHATSAPP_ACCESS_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID || !process.env.WHATSAPP_PIN_RESET_TEMPLATE_NAME || !process.env.WHATSAPP_PIN_RESET_TEMPLATE_LANGUAGE) {
    throw new LoyaltyError("PIN recovery is not available yet. Please ask at the counter.", 503);
  }
  const otp = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const hash = hashResetOtp(phone, otp);
  const created = await withTransaction(async (client) => {
    const exists = await client.query("SELECT id FROM guests WHERE phone_e164 = $1 FOR UPDATE", [phone]);
    if (!exists.rows[0]) throw new LoyaltyError("ID does not exist.", 404);
    const existing = await client.query<{ created_at: Date }>("SELECT created_at FROM pin_reset_otps WHERE phone_e164 = $1 FOR UPDATE", [phone]);
    if (existing.rows[0] && isOtpCooldownActive(existing.rows[0].created_at)) {
      throw new LoyaltyError("Please wait 60 seconds before requesting another code.", 429);
    }
    await client.query(
      `INSERT INTO pin_reset_otps (phone_e164, otp_hash, expires_at, attempts, created_at)
       VALUES ($1, $2, now() + interval '5 minutes', 0, now())
       ON CONFLICT (phone_e164) DO UPDATE SET otp_hash = EXCLUDED.otp_hash,
         expires_at = EXCLUDED.expires_at, attempts = 0, created_at = now()`, [phone, hash],
    );
    return true;
  });
  if (!created) return;
  try {
    const { sendAuthenticationCode } = await import("@/whatsapp-bot/meta");
    await sendAuthenticationCode(phone, otp);
  } catch (error) {
    // Keep the sent-at row so a slow/failing Graph API response cannot bypass the 60-second cooldown.
    await getPool().query("UPDATE pin_reset_otps SET expires_at = now(), attempts = 5 WHERE phone_e164 = $1 AND otp_hash = $2", [phone, hash]).catch(() => undefined);
    throw new LoyaltyError("Could not send a WhatsApp code. Please try again later.", 503);
  }
}

export async function resetPin(input: { phone: string; otp: string; newPin: string }, runTransaction: typeof withTransaction = withTransaction) {
  const phone = phoneFrom(input.phone);
  if (!/^\d{6}$/.test(input.otp)) throw new LoyaltyError("Enter the six-digit code.", 400);
  if (!pinPattern.test(input.newPin)) throw new LoyaltyError("PIN must be exactly four digits.", 400);
  const newHash = await hashPin(input.newPin);
  const outcome = await runTransaction(async (client) => {
    const account = await client.query("SELECT id FROM guests WHERE phone_e164 = $1 FOR UPDATE", [phone]);
    if (!account.rows[0]) throw new LoyaltyError("ID does not exist.", 404);
    const result = await client.query<{ otp_hash: string; expires_at: Date; attempts: number }>(
      "SELECT otp_hash, expires_at, attempts FROM pin_reset_otps WHERE phone_e164 = $1 FOR UPDATE", [phone],
    );
    const otp = result.rows[0];
    if (!otp || otp.expires_at <= new Date()) {
      if (otp) await client.query("UPDATE pin_reset_otps SET attempts = 5 WHERE phone_e164 = $1", [phone]);
      return { error: "That code has expired. Request a new one.", status: 400 as const };
    }
    const expected = Buffer.from(otp.otp_hash, "hex");
    const actual = Buffer.from(hashResetOtp(phone, input.otp), "hex");
    if (otp.attempts >= 4 || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      const attempts = otp.attempts + 1;
      if (attempts >= 5) await client.query("UPDATE pin_reset_otps SET attempts = 5, expires_at = now() WHERE phone_e164 = $1", [phone]);
      else await client.query("UPDATE pin_reset_otps SET attempts = $2 WHERE phone_e164 = $1", [phone, attempts]);
      return { error: attempts >= 5 ? "Too many incorrect codes. Request a new code." : "That code is incorrect.", status: 400 as const };
    }
    await client.query(
      `UPDATE guests SET pin_hash = $2, pin_failed_attempts = 0, pin_locked_until = NULL, updated_at = now()
       WHERE phone_e164 = $1`, [phone, newHash],
    );
    await client.query("UPDATE pin_reset_otps SET attempts = 5, expires_at = now() WHERE phone_e164 = $1", [phone]);
    return { reset: true as const };
  });
  if ("error" in outcome && outcome.error) throw new LoyaltyError(outcome.error, outcome.status ?? 400);
  return outcome;
}

