"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { GoogleButton, WaitingForGuardian } from "@/components/auth-bits";
import { PasswordInput } from "@/components/password-input";
import { Alert, Button, Field, inputClass, Kicker } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useSession } from "@/lib/session";

const googleErrors: Record<string, string> = {
  google_state: "Google sign-in took too long. Try again.",
  google_cancelled: "Google sign-in was cancelled.",
  google_failed: "Google sign-in didn't work. Try again or use email.",
  pending_guardian: "Your parent or guardian hasn't approved your account yet.",
  banned: "This account has been banned for breaking Mirror's rules.",
  suspended: "This account is suspended. Contact support.",
};

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { setUser } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(googleErrors[params.get("error") ?? ""] ?? null);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error } = await api.POST("/v1/auth/login", { body: { email, password } });
    setBusy(false);
    if (error || !data) {
      if (error && "code" in error && error.code === "pending_guardian") return setPending(true);
      return setError(errorMessage(error));
    }
    setUser(data);
    const next = params.get("next");
    router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/home");
  };

  if (pending) return <WaitingForGuardian email={email} />;

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div>
        <Kicker>Welcome back</Kicker>
        <h1 className="mt-2 font-heading text-3xl font-semibold text-heading">Sign in to Mirror</h1>
      </div>
      <GoogleButton />
      <div className="flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-stroke" />OR USE EMAIL<span className="h-px flex-1 bg-stroke" /></div>
      <Field label="EMAIL ADDRESS"><input className={inputClass} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
      <Field label="PASSWORD"><PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
      <Link href={`/forgot${email ? `?email=${encodeURIComponent(email)}` : ""}`} className="-mt-3 self-end text-sm text-gold-text hover:underline">Forgot password?</Link>
      {error && <Alert>{error}</Alert>}
      <Button variant="gold" type="submit" disabled={busy}>{busy ? "Signing in…" : "SIGN IN →"}</Button>
      <p className="text-center text-sm text-muted">
        New here? <Link href="/signup" className="text-gold-text hover:underline">Create an account</Link>
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
