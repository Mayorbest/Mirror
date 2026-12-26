"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon, icons } from "./icons";
import { Modal } from "./modal";
import { MoneyRows, StatusPill, Timeline } from "./order-parts";
import { Alert, Button, Card, EmptyState, Field, inputClass, Spinner } from "./ui";
import { api, errorMessage, measurementLabel, naira, timeLeft, type Order } from "@/lib/api";

/** The order page. What it shows depends on whether you're the buyer, the seller or an admin. */
export function OrderDetail({ id, justPaid = false }: { id: string; justPaid?: boolean }) {
  const [o, setO] = useState<Order | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const checked = useRef(false);

  const load = useCallback(async () => {
    const { data } = await api.GET("/v1/orders/{id}", { params: { path: { id } } });
    setO(data ?? null);
    return data;
  }, [id]);

  useEffect(() => {
    let live = true;
    (async () => {
      const first = await load();
      // Back from Flutterwave: check the payment (a few times; it can take a moment).
      if (live && first?.canPay && justPaid && !checked.current) {
        checked.current = true;
        for (let i = 0; i < 4 && live; i++) {
          const { data } = await api.POST("/v1/orders/{id}/verify", { params: { path: { id } } });
          if (data) setO(data);
          if (data && data.status !== "pending_payment") break;
          await new Promise((r) => setTimeout(r, 2500));
        }
      }
    })();
    return () => { live = false; };
  }, [load, justPaid, id]);

  const act = async (fn: () => Promise<{ data?: Order; error?: unknown }>) => {
    setBusy(true);
    setError(null);
    const { data, error } = await fn();
    setBusy(false);
    if (error || !data) {
      setError(errorMessage(error));
      return false;
    }
    setO(data);
    return true;
  };

  if (o === undefined) return <Spinner />;
  if (o === null) return <EmptyState title="Order not found" />;

  const isBuyer = o.role === "buyer";
  const isSeller = o.role === "seller";

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold tracking-wide text-gold-text">{isSeller ? "SALE" : isBuyer ? "YOUR ORDER" : "ORDER"} · {o.code}</p>
          <h1 className="font-heading text-2xl font-semibold text-heading">{o.title}</h1>
        </div>
        <StatusPill status={o.status} />
      </div>

      {error && <Alert>{error}</Alert>}
      <NextStep o={o} busy={busy} act={act} reload={load} />

      <div className="grid gap-5 md:grid-cols-[1fr_18rem]">
        <div className="flex flex-col gap-5">
          <Card className="flex gap-4 p-4">
            {o.image
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={o.image} alt="" className="h-24 w-20 shrink-0 rounded-lg object-cover" />
              : null}
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold text-heading">{o.title}</p>
              {o.optionLabel && <p className="text-muted">Size: {o.optionLabel}</p>}
              <p className="text-muted">Quantity: {o.quantity}</p>
              {o.madeToOrder && <p className="text-muted">Made to order</p>}
              {o.productId && <Link href={`/product/${o.productId}`} className="text-xs font-semibold text-gold-text hover:underline">View product</Link>}
            </div>
          </Card>

          {Object.keys(o.measurements).length > 0 && (
            <Card className="p-5">
              <h2 className="mb-2 font-heading text-lg font-semibold text-heading">Measurements</h2>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                {Object.entries(o.measurements).map(([k, val]) => (
                  <div key={k} className="contents"><dt className="text-muted">{measurementLabel(k)}</dt><dd className="font-medium">{val}</dd></div>
                ))}
              </dl>
            </Card>
          )}

          <Card className="flex flex-col gap-1 p-5 text-sm">
            <h2 className="mb-1 font-heading text-lg font-semibold text-heading">{o.deliveryMethod === "pickup" ? "Pick-up" : "Delivery"}</h2>
            {o.shipping && (
              <>
                <p className="font-medium">{o.shipping.name} · {o.shipping.phone}</p>
                <p className="text-muted">{o.shipping.address}, {o.shipping.city}, {o.shipping.state}</p>
              </>
            )}
            {o.deliveryMethod === "pickup" && <p className="text-muted">{isBuyer ? "You'll collect it from the seller." : "The buyer will collect it."}</p>}
            {o.courier && <p className="mt-2"><b>Sent with:</b> {o.courier}{o.trackingNumber ? ` · tracking ${o.trackingNumber}` : ""}</p>}
            {o.buyerNote && <p className="mt-2"><b>Note from the buyer:</b> {o.buyerNote}</p>}
          </Card>

          {o.disputeReason && (
            <Card className="flex flex-col gap-1 border-error/30 p-5 text-sm">
              <h2 className="font-heading text-lg font-semibold text-heading">Problem reported</h2>
              <p>{o.disputeReason}</p>
              {o.resolution && <p className="mt-2"><b>Mirror&apos;s decision:</b> {o.resolution}</p>}
            </Card>
          )}

          <Card className="p-5">
            <h2 className="mb-3 font-heading text-lg font-semibold text-heading">History</h2>
            <Timeline events={o.events} />
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="p-5">
            <h2 className="mb-2 font-heading text-lg font-semibold text-heading">Payment</h2>
            <MoneyRows o={o} />
            {o.payoutStatus && (
              <p className="mt-3 text-xs text-muted">
                {{ sent: "Paid to the seller's bank.", pending: "Payout being sent.", awaiting_bank: "Waiting for the seller's bank account.", failed: "Payout didn't go through; it will be retried." }[o.payoutStatus]}
                {o.payoutStatus === "awaiting_bank" && isSeller && <> <Link href="/store/settings#payouts" className="font-semibold text-gold-text underline">Add your bank account</Link></>}
              </p>
            )}
          </Card>
          <Card className="p-4 text-sm">
            {isBuyer && o.storeSlug && <p>Seller: <Link href={`/s/${o.storeSlug}`} className="font-semibold text-heading hover:underline">{o.storeName}</Link></p>}
            {!isBuyer && o.buyer && <p>Buyer: <Link href={`/u/${o.buyer}`} className="font-semibold text-heading hover:underline">@{o.buyer}</Link></p>}
            <p className="mt-2 text-xs text-muted">Need help with this order? Report the problem from this page, or email Mirror support with the code {o.code}.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

type Act = (fn: () => Promise<{ data?: Order; error?: unknown }>) => Promise<boolean>;

/** The one thing the viewer should do next, with the controls to do it. */
function NextStep({ o, busy, act, reload }: { o: Order; busy: boolean; act: Act; reload: () => void }) {
  const id = o.id;
  const [courier, setCourier] = useState("");
  const [tracking, setTracking] = useState("");
  const [code, setCode] = useState("");
  const [reason, setReason] = useState("");
  const [disputing, setDisputing] = useState(false);
  const [copied, setCopied] = useState(false);

  if (o.role === "buyer") {
    if (o.status === "pending_payment") {
      return (
        <Card className="flex flex-col gap-3 p-5">
          <p className="font-semibold text-heading">Waiting for your payment</p>
          <p className="text-sm text-muted">If you&apos;ve just paid, give it a moment and tap Check again. If you didn&apos;t finish, you can cancel this order and start again from the product page.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => act(() => api.POST("/v1/orders/{id}/verify", { params: { path: { id } } }))} disabled={busy}>Check again</Button>
            {o.canCancel && <Button variant="outline" onClick={() => act(() => api.POST("/v1/orders/{id}/cancel", { params: { path: { id } } }))} disabled={busy}>Cancel order</Button>}
          </div>
        </Card>
      );
    }
    if (o.deliveryCode) {
      return (
        <Card className="flex flex-col items-center gap-2 border-gold/50 bg-gold-tint p-6 text-center">
          <p className="text-xs font-bold tracking-widest text-gold-text">YOUR DELIVERY CODE</p>
          <p className="font-heading text-5xl font-semibold tracking-[0.25em] text-heading" aria-label={`Delivery code ${o.deliveryCode.split("").join(" ")}`}>{o.deliveryCode}</p>
          <p className="max-w-md text-sm text-ink"><b>Only give this code once the parcel is in your hands.</b> Giving it confirms you received the order. You&apos;ll still have 48 hours to check it.</p>
          {o.status === "paid" && <p className="text-xs text-muted">The seller is preparing your order.</p>}
          {o.canDispute && <button onClick={() => setDisputing(true)} className="mt-2 text-xs font-semibold text-error underline">It&apos;s late: report a problem</button>}
          {disputing && <DisputeModal reason={reason} setReason={setReason} busy={busy} onClose={() => setDisputing(false)}
            onSend={async () => { if (await act(() => api.POST("/v1/orders/{id}/dispute", { params: { path: { id } }, body: { reason } }))) setDisputing(false); }} />}
        </Card>
      );
    }
    if (o.status === "delivered") {
      return (
        <Card className="flex flex-col gap-3 p-5">
          <p className="font-semibold text-heading">Delivered. Is everything as described?</p>
          <p className="text-sm text-muted">The seller is paid automatically {o.releaseAt ? timeLeft(o.releaseAt) : "soon"} unless you report a problem.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="gold" onClick={() => act(() => api.POST("/v1/orders/{id}/confirm", { params: { path: { id } } }))} disabled={busy}>Received, all good</Button>
            {o.canDispute && <Button variant="outline" onClick={() => setDisputing(true)} disabled={busy}>Report a problem</Button>}
          </div>
          {disputing && <DisputeModal reason={reason} setReason={setReason} busy={busy} onClose={() => setDisputing(false)}
            onSend={async () => { if (await act(() => api.POST("/v1/orders/{id}/dispute", { params: { path: { id } }, body: { reason } }))) setDisputing(false); }} />}
        </Card>
      );
    }
    if (o.status === "disputed") return <Alert tone="info">Your money is on hold while Mirror support looks into this. We&apos;ll reply within 2 working days.</Alert>;
    return null;
  }

  if (o.role === "seller") {
    if (o.status === "paid" || o.status === "shipped") {
      return (
        <Card className="flex flex-col gap-4 p-5">
          {o.canShip && (
            <div className="flex flex-col gap-3">
              <p className="font-semibold text-heading">1. Send it, then add the delivery details</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="DELIVERED BY"><input className={inputClass} maxLength={60} value={courier} placeholder="GIG Logistics, or My own rider" onChange={(e) => setCourier(e.target.value)} /></Field>
                <Field label="TRACKING NUMBER (IF ANY)"><input className={inputClass} maxLength={80} value={tracking} onChange={(e) => setTracking(e.target.value)} /></Field>
              </div>
              <Button onClick={() => act(() => api.POST("/v1/orders/{id}/ship", { params: { path: { id } }, body: { courier, trackingNumber: tracking } }))} disabled={busy || courier.trim().length < 2} className="self-start">Mark as sent</Button>
            </div>
          )}
          <div className="flex flex-col gap-3">
            <p className="font-semibold text-heading">{o.canShip ? "2. " : ""}{o.deliveryMethod === "pickup" ? "When the buyer collects it, enter their code" : "Confirm delivery with the buyer's code"}</p>
            <p className="-mt-2 text-sm text-muted">The buyer reads out a 6-digit code once they have the parcel. Enter it here, or send your rider the link below so they can enter it.</p>
            {o.canDeliver ? (
              <div className="flex flex-wrap gap-2">
                <input className={`${inputClass} max-w-40 text-center text-lg tracking-[0.3em]`} inputMode="numeric" maxLength={6} value={code} placeholder="••••••" onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="Delivery code" />
                <Button onClick={async () => { if (await act(() => api.POST("/v1/orders/{id}/deliver", { params: { path: { id } }, body: { code } }))) setCode(""); else reload(); }} disabled={busy || code.length !== 6}>Confirm delivery</Button>
              </div>
            ) : <Alert>Too many wrong codes. Contact Mirror support to unlock this order.</Alert>}
            {o.riderLink && (
              <button onClick={async () => { await navigator.clipboard.writeText(o.riderLink!); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
                className="flex items-center gap-2 self-start rounded-full border border-stroke bg-field px-4 py-2 text-xs font-bold tracking-wide hover:bg-bg">
                <Icon d={icons.share} size={14} /> {copied ? "LINK COPIED" : "COPY RIDER LINK"}
              </button>
            )}
          </div>
          {o.canCancel && (
            <button onClick={() => { if (confirm("Cancel this order? The buyer gets a full refund.")) act(() => api.POST("/v1/orders/{id}/cancel", { params: { path: { id } } })); }}
              className="self-start text-xs font-semibold text-error underline">Can&apos;t fulfil it? Cancel and refund the buyer</button>
          )}
        </Card>
      );
    }
    if (o.status === "delivered") return <Alert tone="info">Delivered. You&apos;ll be paid when the buyer confirms, or automatically {o.releaseAt ? timeLeft(o.releaseAt) : "soon"}.</Alert>;
    if (o.status === "disputed") return <Alert>The buyer reported a problem. The money is on hold while Mirror support looks into it; we may contact you.</Alert>;
  }
  return null;
}

function DisputeModal({ reason, setReason, busy, onClose, onSend }: { reason: string; setReason: (s: string) => void; busy: boolean; onClose: () => void; onSend: () => void }) {
  return (
    <Modal title="Report a problem" onClose={onClose}>
      <div className="flex flex-col gap-3 text-left">
        <p className="text-sm text-muted">Your money stays on hold while Mirror support looks into it. Tell us what&apos;s wrong: wrong item, damaged, not as described, or not delivered.</p>
        <textarea className={`${inputClass} py-2`} rows={4} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What happened?" />
        <Button variant="danger" onClick={onSend} disabled={busy || reason.trim().length < 10}>Send report</Button>
      </div>
    </Modal>
  );
}

export { naira };
