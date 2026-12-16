// Email + password sign-in shared by the staff (/admin) and vendor (/vendor) areas.
// The server decides what the account may see; this form only starts a session.
import { createAuthClient } from "better-auth/react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import logo from "@/assets/game-zone-logo.webp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const authClient = createAuthClient();

export function SignIn({
  title,
  note,
  onDone,
}: {
  title: string;
  note: string;
  onDone: () => void;
}) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    const { error } = await authClient.signIn.email({
      email: String(f.get("email")),
      password: String(f.get("password")),
    });
    setBusy(false);
    if (error) setError(error.message ?? "Sign-in failed");
    else onDone();
  }

  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-slate-950 px-4 py-12">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-cyan-500/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-violet-600/30 blur-3xl" />
      {/* method=post: a click before hydration must never put the password in the URL. */}
      <form
        method="post"
        onSubmit={submit}
        className="relative w-full max-w-sm space-y-5 rounded-3xl bg-white p-8 shadow-2xl"
      >
        <img src={logo} alt="Game Zone Events" className="mx-auto h-14 w-auto" />
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-sm text-muted-foreground">{note}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email" className="font-semibold">
            Email
          </Label>
          <Input id="email" name="email" type="email" autoComplete="username" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password" className="font-semibold">
            Password
          </Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        {error && (
          <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
          </p>
        )}
        <Button type="submit" disabled={busy} className="h-11 w-full gap-2 text-base">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Sign in
        </Button>
      </form>
    </div>
  );
}
