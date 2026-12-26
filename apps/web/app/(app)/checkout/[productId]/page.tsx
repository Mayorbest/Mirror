"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Icon, icons } from "@/components/icons";
import { Alert, Button, Card, EmptyState, Field, inputClass, Kicker, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage, measurementLabel, naira, NG_STATES, type Product, type Shipping, type Store } from "@/lib/api";
import { useCheckout } from "@/lib/checkout";
import { useSession } from "@/lib/session";

const SAVED = "mirror.shipping";

function Checkout() {
  const { productId } = useParams<{ productId: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const { user, loading } = useSession();
  const checkout = useCheckout();
  const [p, setP] = useState<Product | null | undefined>(undefined);
  const [store, setStore] = useState<Store | null>(null);
  const [option, setOption] = useState<string | null>(params.get("option"));
  const [qty, setQty] = useState(Math.max(1, Math.min(20, Number(params.get("qty")) || 1)));
  const [method, setMethod] = useState<"delivery" | "pickup">("delivery");
  const [ship, setShip] = useState<Shipping>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(SAVED) ?? "null");
      if (s && typeof s === "object") return { name: "", phone: "", address: "", city: "", state: "Lagos", ...s };
    } catch { /* nothing saved */ }
    return { name: "", phone: "", address: "", city: "", state: "Lagos" };
  });
  const [meas, setMeas] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) router.replace(`/login?next=/checkout/${productId}`);
  }, [loading, user, router, productId]);
  useEffect(() => {
    api.GET("/v1/products/{id}", { params: { path: { id: productId } } }).then(({ data }) => {
      setP(data ?? null);
      if (data) api.GET("/v1/stores/{slug}", { params: { path: { slug: data.store.slug } } }).then(({ data: s }) => setStore(s ?? null));
    });
  }, [productId]);

  const chosen = p?.options.find((o) => o.label === option) ?? null;
  const unit = chosen ? chosen.priceKobo : p?.priceKobo ?? 0;
  const stock = chosen ? chosen.stock : p?.stock;
  const lagos = ship.state === "Lagos";
  const fee = useMemo(() => {
    if (!store || method === "pickup" || store.deliveryMode === "free") return 0;
    return lagos ? store.feeLagosKobo : store.feeOtherKobo;
  }, [store, method, lagos]);
  const total = unit * qty + fee;

  if (p === undefined || !user) return <Spinner />;
  if (p === null) return <EmptyState title="This product isn't available">It may have been sold or removed. <Link href="/shop" className="text-gold-text underline">Back to the Shop</Link>.</EmptyState>;
  if (p.isMine) return <EmptyState title="This is your own product">You can&apos;t buy from your own store.</EmptyState>;
  if (!user.isAdult) return <EmptyState title="Buying is for adults for now">Buying with a parent or guardian is coming for ages 15 to 17. You can still save items you love.</EmptyState>;

  const soldOut = !p.madeToOrder && stock === 0;
  const needSize = p.options.length > 0 && !chosen;
  const maxQty = p.madeToOrder ? 20 : Math.max(1, Math.min(20, stock ?? 1));
  const set = (patch: Partial<Shipping>) => setShip((s) => ({ ...s, ...patch }));

  const pay = async () => {
    setError(null);
    if (needSize) return setError("Pick a size.");
    setBusy(true);
    const { data, error } = await api.POST("/v1/orders", {
      body: {
        productId: p.id, optionLabel: chosen?.label ?? null, quantity: qty, deliveryMethod: method,
        shipping: method === "delivery" ? ship : { ...ship, address: "", city: "", state: "" },
        measurements: meas, note: note.trim() || null,
      },
    });
    if (error || !data) {
      setBusy(false);
      return setError(errorMessage(error));
    }
    try { localStorage.setItem(SAVED, JSON.stringify(ship)); } catch { /* storage off */ }
    window.location.href = data.paymentLink; // Flutterwave's secure page
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <div>
        <Kicker><Link href={`/product/${p.id}`} className="hover:underline">← Back to product</Link></Kicker>
        <PageTitle>Checkout</PageTitle>
      </div>

      {checkout && !checkout.enabled && <Alert>Checkout isn&apos;t switched on yet. You can still save this item and tap Notify me on the product page.</Alert>}
      {checkout?.testMode && (
        <Alert tone="info"><b>Test mode:</b> no real money moves. On the payment page use card <b>5531 8866 5214 2950</b>, expiry <b>09/32</b>, CVV <b>564</b>, PIN <b>3310</b>, OTP <b>12345</b>.</Alert>
      )}
      <div className="grid gap-5 md:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-5">
          <Card className="flex gap-4 p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.images[0]} alt="" className="h-24 w-20 shrink-0 rounded-lg object-cover" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-heading">{p.title}</p>
              <p className="text-sm text-muted">{p.store.name}</p>
              <p className="mt-1 font-heading text-lg font-semibold text-heading">{naira(unit)}</p>
            </div>
          </Card>

          {p.options.length > 0 && (
            <Card className="flex flex-col gap-2 p-5">
              <p className="text-xs font-bold tracking-wide">{p.sizeType === "volume" ? "BOTTLE SIZE" : p.sizeType === "length" ? "LENGTH" : "SIZE"}</p>
              <div className="flex flex-wrap gap-2">
                {p.options.map((o) => {
                  const out = !p.madeToOrder && o.stock === 0;
                  return (
                    <button key={o.id} disabled={out} onClick={() => { setOption(o.label); setQty(1); }} aria-pressed={option === o.label}
                      className={`min-h-10 min-w-12 rounded-lg border px-3 text-sm ${option === o.label ? "border-heading bg-heading text-bg" : out ? "border-stroke text-muted line-through opacity-60" : "border-stroke bg-field hover:border-gold"}`}>
                      {o.label}{p.minPriceKobo !== p.maxPriceKobo && !out ? ` · ${naira(o.priceKobo)}` : ""}
                    </button>
                  );
                })}
              </div>
            </Card>
          )}

          <Card className="flex items-center justify-between gap-4 p-5">
            <div>
              <p className="font-semibold text-heading">Quantity</p>
              {!p.madeToOrder && stock != null && stock <= 5 && stock > 0 && <p className="text-xs text-muted">Only {stock} left</p>}
            </div>
            <div className="flex items-center gap-3">
              <button aria-label="Fewer" onClick={() => setQty((n) => Math.max(1, n - 1))} className="flex h-10 w-10 items-center justify-center rounded-full border border-stroke text-xl">−</button>
              <span className="w-6 text-center font-semibold" aria-live="polite">{qty}</span>
              <button aria-label="More" onClick={() => setQty((n) => Math.min(maxQty, n + 1))} className="flex h-10 w-10 items-center justify-center rounded-full border border-stroke text-xl">+</button>
            </div>
          </Card>

          {p.madeToOrder && p.measurements.length > 0 && (
            <Card className="flex flex-col gap-3 p-5">
              <h2 className="font-heading text-lg font-semibold text-heading">Your measurements</h2>
              <p className="-mt-2 text-sm text-muted">The seller makes it to these. Include the unit, e.g. 36 in or 92 cm.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {p.measurements.map((m) => (
                  <Field key={m} label={measurementLabel(m).toUpperCase()}>
                    <input className={inputClass} maxLength={20} value={meas[m] ?? ""} placeholder="e.g. 36 in" onChange={(e) => setMeas((x) => ({ ...x, [m]: e.target.value }))} />
                  </Field>
                ))}
              </div>
            </Card>
          )}

          <Card className="flex flex-col gap-4 p-5">
            <h2 className="font-heading text-lg font-semibold text-heading">Delivery</h2>
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
              <button role="radio" aria-checked={method === "delivery"} onClick={() => setMethod("delivery")}
                className={`flex items-start gap-3 rounded-lg border p-3 text-left ${method === "delivery" ? "border-heading bg-heading text-bg" : "border-stroke bg-field"}`}>
                <Icon d={icons.truck} size={20} />
                <span><b className="block text-sm">Deliver to me</b><span className={`text-xs ${method === "delivery" ? "text-bg/80" : "text-muted"}`}>{store?.deliveryMode === "free" ? "Free delivery" : store ? `Lagos ${naira(store.feeLagosKobo)} · other states ${naira(store.feeOtherKobo)}` : ""}</span></span>
              </button>
              {store?.pickupAvailable && (
                <button role="radio" aria-checked={method === "pickup"} onClick={() => setMethod("pickup")}
                  className={`flex items-start gap-3 rounded-lg border p-3 text-left ${method === "pickup" ? "border-heading bg-heading text-bg" : "border-stroke bg-field"}`}>
                  <Icon d={icons.pin} size={20} />
                  <span><b className="block text-sm">Pick it up</b><span className={`text-xs ${method === "pickup" ? "text-bg/80" : "text-muted"}`}>{store.pickupNote || "Free. Arrange a time with the seller after paying."}</span></span>
                </button>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="FULL NAME"><input className={inputClass} maxLength={60} value={ship.name} onChange={(e) => set({ name: e.target.value })} autoComplete="name" /></Field>
              <Field label="PHONE (FOR THE RIDER)"><input className={inputClass} inputMode="tel" maxLength={16} value={ship.phone} placeholder="08012345678" onChange={(e) => set({ phone: e.target.value })} autoComplete="tel" /></Field>
            </div>
            {method === "delivery" && (
              <>
                <Field label="STREET ADDRESS"><input className={inputClass} maxLength={200} value={ship.address} placeholder="12 Herbert Macaulay Way" onChange={(e) => set({ address: e.target.value })} autoComplete="street-address" /></Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="TOWN OR AREA"><input className={inputClass} maxLength={60} value={ship.city} placeholder="Yaba" onChange={(e) => set({ city: e.target.value })} /></Field>
                  <Field label="STATE">
                    <select className={inputClass} value={ship.state} onChange={(e) => set({ state: e.target.value })}>
                      {NG_STATES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </Field>
                </div>
              </>
            )}
            <Field label="NOTE TO THE SELLER (OPTIONAL)">
              <textarea className={`${inputClass} py-2`} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Colour preference, gift wrap, best time to deliver…" />
            </Field>
          </Card>
        </div>

        <div className="flex flex-col gap-4 md:sticky md:top-6 md:self-start">
          <Card className="flex flex-col gap-2 p-5 text-sm">
            <h2 className="mb-1 font-heading text-lg font-semibold text-heading">Summary</h2>
            <div className="flex justify-between"><span>{qty} × {naira(unit)}</span><span>{naira(unit * qty)}</span></div>
            <div className="flex justify-between"><span>{method === "pickup" ? "Pick-up" : `Delivery (${lagos ? "Lagos" : "other states"})`}</span><span>{fee ? naira(fee) : "Free"}</span></div>
            <div className="mt-1 flex justify-between border-t border-stroke pt-2 text-base font-semibold text-heading"><span>Total</span><span>{naira(total)}</span></div>
            {error && <Alert>{error}</Alert>}
            <Button variant="gold" onClick={pay} disabled={busy || soldOut || needSize || !checkout?.enabled} className="mt-2 w-full">
              {soldOut ? "SOLD OUT" : needSize ? "PICK A SIZE" : busy ? "OPENING PAYMENT…" : `PAY ${naira(total)}`}
            </Button>
            <p className="text-xs text-muted">You&apos;ll pay on Flutterwave&apos;s secure page, by card, bank transfer or USSD.</p>
          </Card>
          <Card className="flex flex-col gap-2 p-4 text-xs text-muted">
            <p className="flex items-center gap-2 text-sm font-semibold text-heading"><Icon d={icons.shield} size={16} className="text-gold-text" /> How Mirror protects you</p>
            <p>Mirror holds your payment. After paying you get a <b className="text-ink">6-digit delivery code</b>. Give it to the rider <b className="text-ink">only once the parcel is in your hands</b>.</p>
            <p>Then you have <b className="text-ink">48 hours</b> to check it and report a problem. The seller is paid only after that.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return <Suspense fallback={<Spinner />}><Checkout /></Suspense>;
}
