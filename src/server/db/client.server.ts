// Server-only: one Neon pool per request (Workers can't share sockets across requests).
// WebSocket Pool, not neon-http, because bookings and orders need interactive transactions.
// Needs a global WebSocket: Workers and Node 22+ have one; Node 20 dev needs `ws`.
import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";

if (typeof WebSocket === "undefined") {
  neonConfig.webSocketConstructor = (await import("ws")).default;
}

export class NotConnected extends Error {
  constructor() {
    super("Database not connected yet");
  }
}

export async function withDb<T>(fn: (db: NeonDatabase<Record<string, never>>) => Promise<T>) {
  const url = process.env["DATABASE_URL"];
  if (!url) throw new NotConnected();
  const pool = new Pool({ connectionString: url });
  try {
    return await fn(drizzle<Record<string, never>>(pool));
  } finally {
    await pool.end();
  }
}
