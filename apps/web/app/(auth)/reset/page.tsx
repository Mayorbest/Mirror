"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { PasswordInput } from "@/components/password-input";
import { Alert, Button, Field, Kicker } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useSession } from "@/lib/session";

function ResetForm() {
  const params = useSearchParams();
  const router = useRouter();
  const { setUser } = useSession();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!token) {
    return (
      <div className="flex flex-col gap-5">
        <h1 className="font-heading text-3xl font-semibold text-heading">This link isn&apos;t complete</h1>
        <p className="text-sm text-muted">Open the link from your email again, or ask for a new one.</p>
        <Link href="/forgot" className="text-sm text-gold-text hover:underline">Send a new link</Link>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== again) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    const { data, error } = await api.POST("/v1/auth/password/reset", { body: { token, password } });
    setBusy(false);
    if (error || !data) return setError(errorMessage(error));
    setUser(data);
    router.push("/home");
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div>
        <Kicker>New password</Kicker>
        <h1 className="mt-2 font-heading text-3xl font-semibold text-heading">Choose a new password</h1>
        <p className="mt-2 text-sm text-muted">At least 8 characters. You&apos;ll be signed out on your other devices.</p>
      </div>
      <Field label="NEW PASSWORD"><PasswordInput autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /></Field>
      <Field label="TYPE IT AGAIN"><PasswordInput autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} minLength={8} required /></Field>
      {error && (
        <Alert>
          {error} {error.includes("expired") && <Link href="/forgot" className="font-semibold underline">Send a new link</Link>}
        </Alert>
      )}
      <Button variant="gold" type="submit" disabled={busy}>{busy ? "Saving…" : "SAVE AND SIGN IN →"}</Button>
    </form>
  );
}

export default function ResetPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
