"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { Alert, Button, Spinner } from "@/components/ui";
import { api, errorMessage, type RiderView } from "@/lib/api";

/** The rider's page: no account needed. The rider types the code the buyer reads out. */
export default function RiderPage() {
  const { token } = useParams<{ token: string }>();
  const [d, setD] = useState<RiderView | null | undefined>(undefined);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.GET("/v1/rider/{token}", { params: { path: { token } } }).then(({ data }) => setD(data ?? null));
  }, [token]);

  const send = async () => {
    setBusy(true);
    setError(null);
    const { data, error } = await api.POST("/v1/rider/{token}", { params: { path: { token } }, body: { code } });
    setBusy(false);
    if (error || !data) return setError(errorMessage(error));
    setD(data);
  };

  const done = d && (d.status === "delivered" || d.status === "completed");
  return (
    <main className="flex min-h-dvh flex-col items-center bg-navy px-5 py-8 text-white">
      <Logo />
      <div className="mt-8 w-full max-w-sm rounded-card bg-card p-6 text-ink shadow-xl">
        {d === undefined ? <Spinner /> : d === null ? (
          <p className="text-center">This delivery link isn&apos;t valid. Check with the seller.</p>
        ) : done ? (
          <div className="flex flex-col items-center gap-2 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#e5efe2] text-3xl text-[#3d6b35]">✓</span>
            <p className="font-heading text-xl font-semibold text-heading">Delivery confirmed</p>
            <p className="text-sm text-muted">Order {d.code} is marked as delivered. Thank you!</p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-xs font-bold tracking-wide text-gold-text">DELIVERY · {d.code}</p>
              <p className="font-heading text-xl font-semibold text-heading">{d.title}{d.optionLabel ? ` · ${d.optionLabel}` : ""}{d.quantity > 1 ? ` × ${d.quantity}` : ""}</p>
              <p className="text-sm text-muted">{d.storeName}{d.city ? ` → ${d.city}` : ""}</p>
            </div>
            <ol className="list-decimal pl-5 text-sm text-ink">
              <li>Hand the parcel to the buyer.</li>
              <li>Ask them for the 6-digit code on their Mirror order.</li>
              <li>Type it below.</li>
            </ol>
            <input className="h-14 rounded-xl border border-stroke bg-field text-center font-heading text-3xl tracking-[0.35em] text-heading outline-none focus:border-gold"
              inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} placeholder="••••••" aria-label="Delivery code"
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            {error && <Alert>{error}</Alert>}
            <Button variant="gold" onClick={send} disabled={busy || code.length !== 6 || d.attemptsLeft === 0} className="w-full">{busy ? "Checking…" : "Confirm delivery"}</Button>
            <p className="text-center text-xs text-muted">{d.attemptsLeft} tries left. Never accept money or a code before handing over the parcel.</p>
          </div>
        )}
      </div>
    </main>
  );
}
