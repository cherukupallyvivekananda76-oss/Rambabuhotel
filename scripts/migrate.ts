import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadEnvConfig } from "@next/env";
import { Pool } from "pg";

async function main() {
  loadEnvConfig(process.cwd());
  const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL_UNPOOLED or DATABASE_URL is not configured");
  const connectionUrl = new URL(connectionString);
  connectionUrl.searchParams.set("sslmode", "verify-full");

  const migrationDir = resolve(process.cwd(), "db/migrations");
  const migrations = (await readdir(migrationDir))
    .filter((file) => /^\d+_[a-z0-9_-]+\.sql$/i.test(file))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (!migrations.length) throw new Error("No SQL migrations were found");
  const pool = new Pool({
    connectionString: connectionUrl.toString(),
    ssl: { rejectUnauthorized: true },
    max: 1,
    connectionTimeoutMillis: 10_000,
  });
  const client = await pool.connect();
  try {
    for (const migration of migrations) {
      await client.query("BEGIN");
      try {
        await client.query(await readFile(resolve(migrationDir, migration), "utf8"));
        await client.query("COMMIT");
        console.log(`Applied ${migration}.`);
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      }
    }
    const verified = await client.query<{ name: string; present: boolean }>(
      `SELECT name, to_regclass('public.' || name) IS NOT NULL AS present
       FROM unnest(ARRAY['guests', 'stamp_cards', 'qr_tokens', 'stamp_events', 'cashier_login_attempts',
         'whatsapp_sessions', 'whatsapp_orders', 'whatsapp_inbound_messages', 'point_transactions',
         'pin_reset_otps', 'loyalty_settings', 'whatsapp_order_code_seq']) AS name`
    );
    const missing = verified.rows.filter((row) => !row.present).map((row) => row.name);
    if (missing.length) throw new Error(`Migration verification failed: ${missing.join(", ")}`);
    console.log(`Database schema applied and verified (${verified.rows.length} required tables).`);
  } catch (error) {
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Database migration failed.", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
});
