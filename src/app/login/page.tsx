"use client";

import { FileText, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authErrorMessage, useAuth } from "@/lib/auth/auth-context";
import { DEMO_PASSWORD, DEMO_USERS } from "@/lib/demo";

export default function LoginPage() {
  const { user, loading, signIn } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [loading, user, router]);

  async function attempt(key: string, e: string, p: string) {
    setError(null);
    setPending(key);
    try {
      await signIn(e, p);
      router.replace("/");
    } catch (err) {
      setError(authErrorMessage(err));
      setPending(null);
    }
  }

  const busy = pending !== null;

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm rounded-xl border bg-background p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-2">
          <FileText className="size-6 text-blue-600" aria-hidden />
          <h1 className="text-xl font-semibold">Ajaia Docs</h1>
        </div>
        <p className="mb-6 text-sm text-muted-foreground">Sign in to create and share documents.</p>

        <form
          className="space-y-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            void attempt("form", email.trim(), password);
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(ev) => setEmail(ev.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(ev) => setPassword(ev.target.value)}
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <Button type="submit" className="w-full" disabled={busy}>
            {pending === "form" && <Loader2 className="animate-spin" aria-hidden />}
            Sign in
          </Button>
        </form>

        {DEMO_PASSWORD && (
          <div className="mt-6 border-t pt-6">
            <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Demo accounts
            </p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_USERS.map((u) => (
                <Button
                  key={u.email}
                  variant="outline"
                  disabled={busy}
                  onClick={() => void attempt(u.email, u.email, DEMO_PASSWORD)}
                  aria-label={`Sign in as ${u.displayName} (${u.email})`}
                >
                  {pending === u.email && <Loader2 className="animate-spin" aria-hidden />}
                  {u.displayName}
                </Button>
              ))}
            </div>
          </div>
        )}

        <p className="mt-6 text-xs text-muted-foreground">
          There is no public sign-up. Accounts are created by an administrator.
        </p>
      </div>
    </main>
  );
}
