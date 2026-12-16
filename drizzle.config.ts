import { defineConfig } from "drizzle-kit";

// Migrations run against Neon's direct (non-pooled) connection.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED ?? "" },
});
