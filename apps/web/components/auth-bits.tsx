"use client";

import { useState } from "react";
import { api, API_URL } from "@/lib/api";
import { Alert, Button } from "./ui";

export function GoogleButton({ label = "Continue with Google" }: { label?: string }) {
  return (
    <a
      href={`${API_URL}/v1/auth/google/start`}
      className="flex min-h-12 items-center justify-center gap-3 rounded-[10px] border border-stroke bg-field text-sm font-medium text-ink hover:bg-bg"
    >
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
      {label}
    </a>
  );
}

/** Shown after a teen signs up, and when a pending teen tries to sign in. */
export function WaitingForGuardian({ email, guardian }: { email: string; guardian?: string }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const resend = async () => {
    setBusy(true);
    await api.POST("/v1/auth/guardian-consent/resend", { body: { email } });
    setBusy(false);
    setSent(true);
    setTimeout(() => setSent(false), 60_000);
  };
  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-heading text-3xl font-semibold text-heading">Ask your guardian to check their email</h1>
      <p className="text-muted">
        We sent an approval link{guardian ? <> to <b className="text-ink">{guardian}</b></> : " to your parent or guardian"}. Your account goes live as soon as they approve. The link works for 7 days.
      </p>
      <p className="text-sm text-muted">While you wait, you can still browse Mirror without signing in.</p>
      {sent && <Alert tone="success">Sent again. Ask them to check spam too.</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={resend} disabled={busy || sent}>Send the email again</Button>
        <a href="/explore" className="inline-flex min-h-11 items-center rounded-full bg-navy px-5 text-sm font-bold text-white">Browse Mirror</a>
      </div>
    </div>
  );
}
