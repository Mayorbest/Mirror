"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert, Button, Kicker, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type Consent = { teenUsername: string; status: "pending" | "approved" | "declined" | "expired"; expiresAt: string };

export default function GuardianPage() {
  const { token } = useParams<{ token: string }>();
  const [consent, setConsent] = useState<Consent | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.GET("/v1/auth/guardian-consent/{token}", { params: { path: { token } } }).then(({ data }) => setConsent(data ?? null));
  }, [token]);

  const decide = async (approve: boolean) => {
    if (!approve && !confirm("Decline? The account and everything in it will be deleted.")) return;
    setBusy(true);
    const { data, error } = await api.POST("/v1/auth/guardian-consent/{token}", { params: { path: { token } }, body: { approve } });
    setBusy(false);
    if (error || !data) return setError(errorMessage(error));
    setConsent(data);
  };

  if (consent === undefined) return <Spinner />;
  if (consent === null) return <Alert>This link is not valid. Ask the teen to send a new one from the Mirror sign-in page.</Alert>;

  return (
    <div className="flex flex-col gap-5">
      <Kicker>Parent or guardian approval</Kicker>
      {consent.status === "pending" && (
        <>
          <h1 className="font-heading text-3xl font-semibold text-heading">Approve @{consent.teenUsername}&apos;s Mirror account?</h1>
          <div className="text-[15px] leading-6 text-ink">
            <p>Mirror is a fashion, culture and lifestyle community. With a teen account, @{consent.teenUsername} can:</p>
            <ul className="mt-2 list-disc pl-5 text-muted">
              <li>post photos, comment, follow people and join communities</li>
              <li>see only communities open to teens (adults-only ones stay hidden)</li>
              <li>report or block anyone</li>
            </ul>
            <p className="mt-3">They can&apos;t buy, sell or hire anyone. There are no private messages on Mirror.</p>
            <p className="mt-3 text-sm text-muted">By approving, you consent to Mirror processing their data as described in our Privacy Policy. You can ask us to delete the account at any time.</p>
          </div>
          {error && <Alert>{error}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button variant="gold" onClick={() => decide(true)} disabled={busy}>APPROVE</Button>
            <Button variant="danger" onClick={() => decide(false)} disabled={busy}>Decline</Button>
          </div>
        </>
      )}
      {consent.status === "approved" && (
        <Alert tone="success">Approved. @{consent.teenUsername} can now sign in to Mirror. Thank you.</Alert>
      )}
      {consent.status === "declined" && <Alert tone="info">Declined. The account and its data have been deleted.</Alert>}
      {consent.status === "expired" && (
        <Alert>This link has expired. Ask @{consent.teenUsername} to send a new one from the Mirror sign-in page.</Alert>
      )}
    </div>
  );
}
