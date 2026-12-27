import { Pool, type PoolClient } from "pg";

declare global {
  // Keep one pool during local hot reloads and reuse it across route handlers.
  // eslint-disable-next-line no-var
  var rambabuPgPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured");
  if (!globalThis.rambabuPgPool) {
    const connectionUrl = new URL(process.env.DATABASE_URL);
    connectionUrl.searchParams.set("sslmode", "verify-full");
    globalThis.rambabuPgPool = new Pool({
      connectionString: connectionUrl.toString(),
      ssl: { rejectUnauthorized: true },
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return globalThis.rambabuPgPool;
}

export async function withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
