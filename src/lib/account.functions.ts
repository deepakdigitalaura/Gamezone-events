// Customer "My bookings". The session is checked on the server; the email it was proven with
// decides which bookings come back.
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { customerBookings } from "@/server/account.server";
import { customerSignInOpen, makeAuth } from "@/server/auth.server";
import { NotConnected, withDb } from "@/server/db/client.server";

export const getMyAccount = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return await withDb(async (db) => {
      const s = await makeAuth(db).api.getSession({
        headers: new Headers(getRequestHeaders() as HeadersInit),
      });
      if (!s) return { state: "signed-out" as const, signInOpen: customerSignInOpen() };
      return {
        state: "ok" as const,
        email: s.user.email,
        bookings: await customerBookings(db, s.user.email),
      };
    });
  } catch (e) {
    if (e instanceof NotConnected) return { state: "offline" as const };
    throw e;
  }
});
