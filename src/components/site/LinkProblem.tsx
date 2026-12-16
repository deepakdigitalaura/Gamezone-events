/** Shown by secure-link pages (/b, /crew) when the token is bad or the DB is not wired. */
export function LinkProblem({ state }: { state: "not_found" | "not_connected" }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-3xl font-bold">
        {state === "not_found" ? "This link has expired or isn't valid" : "Not available yet"}
      </h1>
      <p className="mt-3 text-muted-foreground">
        {state === "not_found"
          ? "Ask us for a new link and we'll send it again."
          : "Booking links aren't connected yet. Please call or email us."}
      </p>
    </div>
  );
}
