"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ageFrom, DobInput } from "@/components/dob-input";
import { GoogleButton, WaitingForGuardian } from "@/components/auth-bits";
import { PasswordInput } from "@/components/password-input";
import { Alert, Button, Field, inputClass, Kicker } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function SignUpPage() {
  const router = useRouter();
  const { reload } = useSession();
  const [step, setStep] = useState<1 | 2 | "waiting">(1);
  const [f, setF] = useState({ email: "", password: "", username: "", displayName: "", dateOfBirth: "", guardianEmail: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const age = ageFrom(f.dateOfBirth);
  const teen = age !== null && age >= 13 && age < 18;

  const next = () => {
    setError(null);
    if (!/^[a-z0-9_.]{3,30}$/.test(f.username)) return setError("Usernames are 3 to 30 characters: lowercase letters, numbers, _ and .");
    if (f.password.length < 8) return setError("Use at least 8 characters for your password.");
    setStep(2);
  };

  const submit = async () => {
    setError(null);
    if (age === null) return setError("Choose your full date of birth.");
    if (age < 13) return setError("Sorry, Mirror is for ages 13 and up.");
    setBusy(true);
    const { data, error } = await api.POST("/v1/auth/signup", {
      body: { ...f, guardianEmail: teen ? f.guardianEmail : undefined, displayName: f.displayName || undefined },
    });
    setBusy(false);
    if (error || !data) return setError(errorMessage(error));
    if (data.guardianEmailSent) return setStep("waiting");
    await reload();
    router.push("/communities");
  };

  if (step === "waiting") return <WaitingForGuardian email={f.email} guardian={f.guardianEmail} />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Kicker>Step {step} of 2</Kicker>
        <h1 className="mt-2 font-heading text-3xl font-semibold text-heading">{step === 1 ? "Join Mirror" : "When's your birthday?"}</h1>
        <p className="mt-1 text-sm text-muted">
          {step === 1 ? "Fashion, culture and lifestyle, in one place." : "Mirror is for ages 13 and up."}
        </p>
      </div>

      {step === 1 ? (
        <>
          <GoogleButton label="Sign up with Google" />
          <div className="flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-stroke" />OR USE EMAIL<span className="h-px flex-1 bg-stroke" /></div>
          <Field label="EMAIL"><input className={inputClass} type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="PASSWORD" hint="At least 8 characters."><PasswordInput autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          <Field label="USERNAME" hint="Lowercase letters, numbers, _ and ."><input className={inputClass} autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase().trim() })} /></Field>
          <Field label="DISPLAY NAME (OPTIONAL)"><input className={inputClass} autoComplete="name" maxLength={60} value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></Field>
          {error && <Alert>{error}</Alert>}
          <Button variant="gold" onClick={next} disabled={!f.email || !f.password || !f.username}>CONTINUE →</Button>
        </>
      ) : (
        <>
          <DobInput value={f.dateOfBirth} onChange={(v) => setF({ ...f, dateOfBirth: v })} />
          {teen && (
            <Alert tone="info">
              <p className="font-heading font-semibold text-heading">You&apos;ll get a teen account</p>
              <p className="mt-1 text-muted">
                Because you&apos;re under 18, the law needs a parent or guardian to approve it. You can post, comment, follow people and join communities. Adults-only communities stay hidden.
              </p>
            </Alert>
          )}
          {teen && (
            <Field label="PARENT OR GUARDIAN'S EMAIL" hint="We'll email them a link. Your account goes live when they approve.">
              <input className={inputClass} type="email" value={f.guardianEmail} onChange={(e) => setF({ ...f, guardianEmail: e.target.value })} />
            </Field>
          )}
          {error && <Alert>{error}</Alert>}
          <Button variant="gold" onClick={submit} disabled={busy || age === null || (teen && !f.guardianEmail)}>
            {busy ? "Creating…" : teen ? "SEND APPROVAL REQUEST →" : "CREATE ACCOUNT →"}
          </Button>
          <p className="text-xs leading-5 text-muted">
            By joining you agree to Mirror&apos;s <Link href="/terms" target="_blank" className="text-gold-text underline">Terms</Link>,{" "}
            <Link href="/guidelines" target="_blank" className="text-gold-text underline">Community Guidelines</Link> and{" "}
            <Link href="/privacy" target="_blank" className="text-gold-text underline">Privacy Policy</Link>.
          </p>
          <button className="text-sm text-gold-text hover:underline" onClick={() => setStep(1)}>Back</button>
        </>
      )}

      <p className="text-center text-sm text-muted">
        Have an account? <Link href="/login" className="text-gold-text hover:underline">Sign in</Link>
      </p>
    </div>
  );
}
