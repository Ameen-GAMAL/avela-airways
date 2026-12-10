import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

const connectionString =
  process.env.SUPABASE_DATABASE_URL || process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "Set SUPABASE_DATABASE_URL or DATABASE_URL before connecting to PostgreSQL.",
  );
}

export const pool = new Pool({ connectionString, connectionTimeoutMillis: 8000 });
export const db = drizzle(pool, { schema });

export * from "./schema";
