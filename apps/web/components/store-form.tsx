"use client";

import { useRef, useState } from "react";
import { Icon, icons } from "./icons";
import { StoreLogo } from "./shop";
import { Alert, Button, Card, Field, inputClass } from "./ui";
import { coverGradient, errorMessage, uploadImage, type Store, type StoreInput } from "@/lib/api";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");

/** Opening a store and editing it use the same form. */
export function StoreForm({ store, onSave, saveLabel }: {
  store?: Store;
  onSave: (input: StoreInput) => Promise<string | null>; // returns an error message, or null when saved
  saveLabel: string;
}) {
  const [form, setForm] = useState<StoreInput>({
    name: store?.name ?? "",
    slug: store?.slug ?? "",
    bio: store?.bio ?? "",
    logoUrl: store?.logoUrl ?? null,
    bannerUrl: store?.bannerUrl ?? null,
    location: store?.location ?? "",
    deliveryNote: store?.deliveryNote ?? "",
    returnsNote: store?.returnsNote ?? "",
    ...(store ? { status: store.status === "paused" ? "paused" : "active" } : {}),
    deliveryMode: store?.deliveryMode ?? "fee",
    feeLagosKobo: store?.feeLagosKobo ?? 250000,
    feeOtherKobo: store?.feeOtherKobo ?? 450000,
    pickupAvailable: store?.pickupAvailable ?? false,
    pickupNote: store?.pickupNote ?? "",
  });
  const [slugTouched, setSlugTouched] = useState(!!store);
  const [busy, setBusy] = useState<"" | "logo" | "banner" | "save">("");
  const [error, setError] = useState<string | null>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<StoreInput>) => setForm((f) => ({ ...f, ...patch }));

  const upload = async (which: "logo" | "banner", file?: File) => {
    if (!file) return;
    setBusy(which);
    setError(null);
    try {
      const url = await uploadImage(file);
      set(which === "logo" ? { logoUrl: url } : { bannerUrl: url });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  const save = async () => {
    setBusy("save");
    setError(null);
    const msg = await onSave(form);
    setBusy("");
    if (msg) setError(msg);
  };

  const slug = form.slug || slugify(form.name);
  const preview = { name: form.name || "S", slug: slug || "store", logoUrl: form.logoUrl ?? null };

  return (
    <div className="flex flex-col gap-5">
      <Card className="overflow-hidden">
        <div className="relative h-32 bg-cover bg-center md:h-44" style={form.bannerUrl ? { backgroundImage: `url(${form.bannerUrl})` } : { background: coverGradient(preview.slug) }}>
          <div className="absolute right-3 bottom-3 flex gap-2">
            {form.bannerUrl && <button onClick={() => set({ bannerUrl: null })} className="min-h-9 rounded-full bg-white/90 px-3 text-xs font-semibold text-navy">Remove</button>}
            <button onClick={() => bannerRef.current?.click()} className="flex min-h-9 items-center gap-1.5 rounded-full bg-white/90 px-3 text-xs font-semibold text-navy">
              <Icon d={icons.image} size={14} /> {busy === "banner" ? "Uploading…" : "Banner"}
            </button>
          </div>
        </div>
        <div className="flex items-end gap-4 px-5 pb-5">
          <button onClick={() => logoRef.current?.click()} className="relative -mt-8 rounded-xl ring-4 ring-card" aria-label="Change logo">
            <StoreLogo s={preview} size={80} />
            <span className="absolute -right-1 -bottom-1 flex h-7 w-7 items-center justify-center rounded-full bg-gold text-on-gold"><Icon d={icons.edit} size={14} /></span>
          </button>
          <p className="pb-1 text-sm text-muted">{busy === "logo" ? "Uploading logo…" : "Tap the square to add your logo."}</p>
        </div>
        <input ref={logoRef} type="file" accept="image/*" hidden onChange={(e) => { upload("logo", e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={bannerRef} type="file" accept="image/*" hidden onChange={(e) => { upload("banner", e.target.files?.[0]); e.target.value = ""; }} />
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <Field label="STORE NAME">
          <input className={inputClass} value={form.name} maxLength={60} placeholder="Ada Couture"
            onChange={(e) => set({ name: e.target.value, ...(slugTouched ? {} : { slug: slugify(e.target.value) }) })} />
        </Field>
        <Field label="STORE LINK" hint={`Your store page: /s/${slug || "your-store"}`}>
          <input className={inputClass} value={form.slug ?? ""} maxLength={40} placeholder="ada-couture"
            onChange={(e) => { setSlugTouched(true); set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") }); }} />
        </Field>
        <Field label="ABOUT THE STORE" hint="What you make, your style, who it's for.">
          <textarea className={`${inputClass} py-2`} rows={3} maxLength={500} value={form.bio ?? ""} onChange={(e) => set({ bio: e.target.value })} />
        </Field>
        <Field label="LOCATION">
          <input className={inputClass} value={form.location ?? ""} maxLength={60} placeholder="Yaba, Lagos" onChange={(e) => set({ location: e.target.value })} />
        </Field>
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <h2 className="font-heading text-lg font-semibold text-heading">Delivery and returns</h2>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Delivery fee">
          <p className="text-xs font-bold tracking-wide">DELIVERY FEE</p>
          <label className="flex items-start gap-2 text-sm"><input type="radio" className="mt-1 accent-navy" checked={form.deliveryMode === "fee"} onChange={() => set({ deliveryMode: "fee" })} /> <span><b>Buyers pay delivery</b> at checkout, on top of the price.</span></label>
          {form.deliveryMode === "fee" && (
            <div className="grid gap-3 pl-6 sm:grid-cols-2">
              <Field label="WITHIN LAGOS (₦)"><input className={inputClass} inputMode="numeric" value={String((form.feeLagosKobo ?? 0) / 100)} onChange={(e) => set({ feeLagosKobo: (parseInt(e.target.value.replace(/\D/g, "") || "0", 10)) * 100 })} /></Field>
              <Field label="OTHER STATES (₦)"><input className={inputClass} inputMode="numeric" value={String((form.feeOtherKobo ?? 0) / 100)} onChange={(e) => set({ feeOtherKobo: (parseInt(e.target.value.replace(/\D/g, "") || "0", 10)) * 100 })} /></Field>
            </div>
          )}
          <label className="flex items-start gap-2 text-sm"><input type="radio" className="mt-1 accent-navy" checked={form.deliveryMode === "free"} onChange={() => set({ deliveryMode: "free" })} /> <span><b>Free delivery.</b> The cost is already in my prices.</span></label>
        </div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-navy" checked={!!form.pickupAvailable} onChange={(e) => set({ pickupAvailable: e.target.checked })} /> <span><b>Buyers can pick up</b> from me for free.</span></label>
        {form.pickupAvailable && (
          <Field label="WHERE AND WHEN TO PICK UP">
            <input className={inputClass} maxLength={200} value={form.pickupNote ?? ""} placeholder="Yaba studio, Mon–Sat 10am–6pm" onChange={(e) => set({ pickupNote: e.target.value })} />
          </Field>
        )}
        <Field label="DELIVERY" hint="Where you deliver and how long it usually takes.">
          <textarea className={`${inputClass} py-2`} rows={2} maxLength={300} value={form.deliveryNote ?? ""}
            placeholder="Lagos 1–3 days. Other states 3–7 days by courier." onChange={(e) => set({ deliveryNote: e.target.value })} />
        </Field>
        <Field label="RETURNS AND EXCHANGES">
          <textarea className={`${inputClass} py-2`} rows={2} maxLength={300} value={form.returnsNote ?? ""}
            placeholder="Exchanges within 3 days if the size doesn't fit. Made-to-order items can't be returned." onChange={(e) => set({ returnsNote: e.target.value })} />
        </Field>
      </Card>

      {store && store.status !== "suspended" && (
        <Card className="flex flex-col gap-2 p-5">
          <h2 className="font-heading text-lg font-semibold text-heading">Store status</h2>
          <label className="flex items-start gap-2 text-sm"><input type="radio" className="mt-1 accent-navy" checked={form.status === "active"} onChange={() => set({ status: "active" })} /> <span><b>Open.</b> Everyone can see your store and products.</span></label>
          <label className="flex items-start gap-2 text-sm"><input type="radio" className="mt-1 accent-navy" checked={form.status === "paused"} onChange={() => set({ status: "paused" })} /> <span><b>Paused.</b> Hidden while you&apos;re away or restocking. Only you can see it.</span></label>
        </Card>
      )}

      {error && <Alert>{error}</Alert>}
      <Button onClick={save} disabled={busy !== "" || form.name.trim().length < 2} className="self-end">
        {busy === "save" ? "Saving…" : saveLabel}
      </Button>
    </div>
  );
}
