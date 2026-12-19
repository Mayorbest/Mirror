"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { WaitingForGuardian } from "@/components/auth-bits";
import { ageFrom, DobInput } from "@/components/dob-input";
import { Alert, Button, Field, inputClass, Kicker } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useSession } from "@/lib/session";

function FinishGoogle() {
  const params = useSearchParams();
  const router = useRouter();
  const { reload } = useSession();
  const token = params.get("token") ?? "";
  const [username, setUsername] = useState("");
  const [dob, setDob] = useState("");
  const [guardianEmail, setGuardianEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<string | null>(null);
  const age = ageFrom(dob);
  const teen = age !== null && age >= 13 && age < 18;

  const submit = async () => {
    setError(null);
    if (age === null) return setError("Choose your full date of birth.");
    if (age < 13) return setError("Sorry, Mirror is for ages 13 and up.");
    const { data, error } = await api.POST("/v1/auth/google/complete", {
      body: { token, username, dateOfBirth: dob, guardianEmail: teen ? guardianEmail : undefined },
    });
    if (error || !data) return setError(errorMessage(error));
    if (data.guardianEmailSent) return setWaiting(data.user.email ?? "");
    await reload();
    router.push("/communities");
  };

  if (waiting !== null) return <WaitingForGuardian email={waiting} guardian={guardianEmail} />;
  if (!token) return <Alert>This page needs a Google sign-in first. Go back and choose &ldquo;Continue with Google&rdquo;.</Alert>;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Kicker>Almost there</Kicker>
        <h1 className="mt-2 font-heading text-3xl font-semibold text-heading">Finish joining{params.get("name") ? `, ${params.get("name")}` : ""}</h1>
        <p className="mt-1 text-sm text-muted">Pick a username and tell us your birthday.</p>
      </div>
      <Field label="USERNAME" hint="Lowercase letters, numbers, _ and ."><input className={inputClass} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().trim())} /></Field>
      <DobInput value={dob} onChange={setDob} />
      {teen && (
        <Field label="PARENT OR GUARDIAN'S EMAIL" hint="You're under 18, so a parent or guardian needs to approve your account.">
          <input className={inputClass} type="email" value={guardianEmail} onChange={(e) => setGuardianEmail(e.target.value)} />
        </Field>
      )}
      {error && <Alert>{error}</Alert>}
      <Button variant="gold" onClick={submit} disabled={!username || age === null || (teen && !guardianEmail)}>
        {teen ? "SEND APPROVAL REQUEST →" : "CREATE ACCOUNT →"}
      </Button>
    </div>
  );
}

export default function GoogleSignUpPage() {
  return (
    <Suspense>
      <FinishGoogle />
    </Suspense>
  );
}
