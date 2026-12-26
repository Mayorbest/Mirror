"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Card, Field, inputClass } from "./ui";
import { api, errorMessage, type Bank, type Store } from "@/lib/api";
import { useCheckout } from "@/lib/checkout";

/** Where a seller is paid. The name on the account is checked with the bank before saving. */
export function PayoutCard({ store, onSaved }: { store: Store; onSaved: () => void }) {
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [bankError, setBankError] = useState<string | null>(null);
  const [editing, setEditing] = useState(!store.payout);
  const [bank, setBank] = useState("");
  const [account, setAccount] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const checkout = useCheckout();

  useEffect(() => {
    if (!editing || banks || !checkout?.enabled) return;
    api.GET("/v1/banks").then(({ data, error }) => {
      if (error) setBankError(errorMessage(error));
      else setBanks([...(data ?? [])].sort((a, b) => a.name.localeCompare(b.name)));
    });
  }, [editing, banks, checkout]);

  if (!checkout?.enabled) return null; // nothing to set up until checkout is switched on

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const name = banks?.find((b) => b.code === bank)?.name ?? "";
    const { data, error } = await api.PUT("/v1/me/store/payout-account", { body: { bankCode: bank, bankName: name, accountNumber: account } });
    setBusy(false);
    if (error || !data) return setMsg({ tone: "error", text: errorMessage(error) });
    setMsg({ tone: "success", text: `Saved. Payouts go to ${data.accountName}.` });
    setEditing(false);
    onSaved();
  };

  return (
    <div id="payouts" className="scroll-mt-24">
    <Card className="flex flex-col gap-3 p-5">
      <h2 className="font-heading text-lg font-semibold text-heading">Getting paid</h2>
      <p className="-mt-1 text-sm text-muted">
        When an order is completed, Mirror sends your money here, minus Mirror&apos;s fee of <b className="text-ink">{(store.feeBps ?? 800) / 100}%</b> on the item price
        {store.foundingUntil ? <> (founding seller rate until {new Date(store.foundingUntil).toLocaleDateString("en-NG", { dateStyle: "medium" })})</> : null}. Delivery fees come to you in full.
      </p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {store.payout && !editing ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-bg p-3 text-sm">
          <div>
            <p className="font-semibold text-heading">{store.payout.accountName}</p>
            <p className="text-muted">{store.payout.bankName ?? "Bank"} · ••••{store.payout.last4}</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Change</Button>
        </div>
      ) : (
        <>
          {bankError && <Alert>{bankError}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="BANK">
              <select className={inputClass} value={bank} onChange={(e) => setBank(e.target.value)} disabled={!banks}>
                <option value="">{banks ? "Choose your bank" : "Loading banks…"}</option>
                {banks?.map((b) => <option key={b.code + b.name} value={b.code}>{b.name}</option>)}
              </select>
            </Field>
            <Field label="ACCOUNT NUMBER">
              <input className={inputClass} inputMode="numeric" maxLength={10} value={account} placeholder="10 digits" onChange={(e) => setAccount(e.target.value.replace(/\D/g, ""))} />
            </Field>
          </div>
          <p className="text-xs text-muted">The account should be in your name or your business&apos;s name. We check the name with your bank.</p>
          <div className="flex gap-2">
            <Button onClick={save} disabled={busy || !bank || account.length !== 10}>{busy ? "Checking…" : "Save account"}</Button>
            {store.payout && <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
          </div>
        </>
      )}
    </Card>
    </div>
  );
}
