"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Alert, Button, Field, inputClass, Kicker } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

function ForgotForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error } = await api.POST("/v1/auth/password/forgot", { body: { email } });
    setBusy(false);
    if (error || !data) return setError(errorMessage(error));
    setSent(data.message);
  };

  if (sent) {
    return (
      <div className="flex flex-col gap-5">
        <div>
          <Kicker>Check your email</Kicker>
          <h1 className="mt-2 font-heading text-3xl font-semibold text-heading">Link on its way</h1>
        </div>
        <p className="text-sm leading-6 text-muted">{sent} The link works once, for the next hour.</p>
        <Button variant="outline" onClick={() => setSent(null)}>Send it again</Button>
        <p className="text-center text-sm text-muted"><Link href="/login" className="text-gold-text hover:underline">Back to sign in</Link></p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div>
        <Kicker>Forgot password</Kicker>
        <h1 className="mt-2 font-heading text-3xl font-semibold text-heading">Get back into Mirror</h1>
        <p className="mt-2 text-sm text-muted">Enter the email you signed up with and we&apos;ll send you a link to choose a new password. Signed up with Google? This also lets you add a password.</p>
      </div>
      <Field label="EMAIL ADDRESS"><input className={inputClass} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></Field>
      {error && <Alert>{error}</Alert>}
      <Button variant="gold" type="submit" disabled={busy}>{busy ? "Sending…" : "SEND RESET LINK →"}</Button>
      <p className="text-center text-sm text-muted">Remembered it? <Link href="/login" className="text-gold-text hover:underline">Sign in</Link></p>
    </form>
  );
}

export default function ForgotPage() {
  return (
    <Suspense>
      <ForgotForm />
    </Suspense>
  );
}
