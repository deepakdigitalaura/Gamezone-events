import { createFileRoute } from "@tanstack/react-router";
import { makeAuth } from "@/server/auth.server";
import { withDb } from "@/server/db/client.server";

const handle = ({ request }: { request: Request }) => withDb((db) => makeAuth(db).handler(request));

export const Route = createFileRoute("/api/auth/$")({
  server: { handlers: { GET: handle, POST: handle } },
});
