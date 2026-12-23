"use client";

import { useRef, useState } from "react";
import { Icon, icons } from "./icons";
import { Alert, Button, Card, Field, inputClass } from "./ui";
import { CATEGORIES, errorMessage, uploadImage, type Product, type ProductCategory, type ProductInput } from "@/lib/api";

const QUICK_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "UK 8", "UK 10", "UK 12", "UK 14", "UK 16", "One size"];

/** Listing a product and editing it use the same form. */
export function ProductForm({ product, onSave, saveLabel }: {
  product?: Product;
  onSave: (input: ProductInput) => Promise<string | null>; // returns an error message, or null when saved
  saveLabel: string;
}) {
  const [title, setTitle] = useState(product?.title ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(product ? String(product.priceKobo / 100) : "");
  const [category, setCategory] = useState<ProductCategory | "">(product?.category ?? "");
  const [sizes, setSizes] = useState<string[]>(product?.sizes ?? []);
  const [sizeText, setSizeText] = useState("");
  const [madeToOrder, setMadeToOrder] = useState(product?.madeToOrder ?? false);
  const [stock, setStock] = useState(product?.stock != null ? String(product.stock) : "1");
  const [days, setDays] = useState(String(product?.deliveryDays ?? 3));
  const [images, setImages] = useState<string[]>(product?.images ?? []);
  const [visible, setVisible] = useState(product?.visible ?? true);
  const [uploading, setUploading] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = 8 - images.length;
    const picked = Array.from(files).slice(0, room);
    setError(room < files.length ? "Up to 8 photos per product." : null);
    setUploading((n) => n + picked.length);
    for (const f of picked) {
      try {
        const url = await uploadImage(f);
        setImages((x) => (x.length < 8 ? [...x, url] : x));
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };
  const move = (i: number, by: number) => setImages((x) => {
    const j = i + by;
    if (j < 0 || j >= x.length) return x;
    const y = [...x];
    [y[i], y[j]] = [y[j], y[i]];
    return y;
  });
  const toggleSize = (s: string) => setSizes((x) => (x.some((y) => y.toLowerCase() === s.toLowerCase()) ? x.filter((y) => y.toLowerCase() !== s.toLowerCase()) : [...x, s].slice(0, 20)));
  const addTyped = () => {
    const parts = sizeText.split(",").map((s) => s.trim()).filter(Boolean);
    parts.forEach((p) => { if (!sizes.some((y) => y.toLowerCase() === p.toLowerCase())) toggleSize(p.slice(0, 20)); });
    setSizeText("");
  };

  const naira = Number(price.replace(/[,\s₦]/g, ""));
  const ready = title.trim().length >= 2 && naira >= 100 && category !== "" && images.length > 0 && uploading === 0;

  const save = async () => {
    setError(null);
    if (!Number.isInteger(naira)) return setError("Prices are in whole naira.");
    setSaving(true);
    const msg = await onSave({
      title, description: description.trim() || null, priceKobo: naira * 100, category: category as ProductCategory,
      sizes, madeToOrder, stock: madeToOrder ? null : Math.max(0, parseInt(stock || "0", 10) || 0),
      deliveryDays: Math.min(60, Math.max(1, parseInt(days || "3", 10) || 3)), images, visible,
    });
    setSaving(false);
    if (msg) setError(msg);
  };

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-3 p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="font-heading text-lg font-semibold text-heading">Photos</h2>
          <span className="text-xs text-muted">{images.length}/8 · the first is the cover</span>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {images.map((src, i) => (
            <div key={src} className="group relative aspect-[4/5] overflow-hidden rounded-lg border border-stroke bg-field">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
              {i === 0 && <span className="absolute top-1.5 left-1.5 rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold text-on-gold">COVER</span>}
              <div className="absolute inset-x-1.5 bottom-1.5 flex justify-between">
                <span className="flex gap-1">
                  {i > 0 && <button onClick={() => move(i, -1)} aria-label="Move left" className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-navy"><Icon d={icons.left} size={14} /></button>}
                  {i < images.length - 1 && <button onClick={() => move(i, 1)} aria-label="Move right" className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-navy"><Icon d={icons.right} size={14} /></button>}
                </span>
                <button onClick={() => setImages((x) => x.filter((_, j) => j !== i))} aria-label="Remove photo" className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-error"><Icon d={icons.close} size={14} /></button>
              </div>
            </div>
          ))}
          {Array.from({ length: uploading }).map((_, i) => (
            <div key={`u${i}`} className="flex aspect-[4/5] animate-pulse items-center justify-center rounded-lg border border-stroke bg-field text-xs text-muted">Uploading…</div>
          ))}
          {images.length + uploading < 8 && (
            <button onClick={() => fileRef.current?.click()} className="flex aspect-[4/5] flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-stroke text-sm text-muted hover:border-gold hover:text-ink">
              <Icon d={icons.plus} size={22} /> Add photos
            </button>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
        <p className="text-xs text-muted">Clear, bright photos on a plain background sell best. Show the front, back and a close-up of the fabric.</p>
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <Field label="PRODUCT NAME">
          <input className={inputClass} value={title} maxLength={100} placeholder="Adire wrap dress" onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="PRICE (₦)">
            <input className={inputClass} inputMode="numeric" value={price} placeholder="25000" onChange={(e) => setPrice(e.target.value.replace(/[^\d,]/g, ""))} />
          </Field>
          <Field label="CATEGORY">
            <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as ProductCategory)}>
              <option value="" disabled>Choose one</option>
              {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </Field>
        </div>
        <Field label="DESCRIPTION" hint="Fabric, fit, care, what's included. Buyers ask fewer questions when this is clear.">
          <textarea className={`${inputClass} py-2`} rows={5} maxLength={3000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <h2 className="font-heading text-lg font-semibold text-heading">Sizes</h2>
        <div className="flex flex-wrap gap-2">
          {QUICK_SIZES.map((s) => {
            const on = sizes.some((y) => y.toLowerCase() === s.toLowerCase());
            return <button key={s} onClick={() => toggleSize(s)} className={`rounded-full border px-3 py-1.5 text-sm ${on ? "border-heading bg-heading text-bg" : "border-stroke bg-field hover:border-gold"}`}>{s}</button>;
          })}
          {sizes.filter((s) => !QUICK_SIZES.some((q) => q.toLowerCase() === s.toLowerCase())).map((s) => (
            <button key={s} onClick={() => toggleSize(s)} className="flex items-center gap-1 rounded-full border border-heading bg-heading px-3 py-1.5 text-sm text-bg">{s} <Icon d={icons.close} size={12} /></button>
          ))}
        </div>
        <div className="flex gap-2">
          <input className={inputClass} value={sizeText} maxLength={60} placeholder="Other sizes, e.g. EU 42, Custom" onChange={(e) => setSizeText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTyped(); } }} />
          <Button variant="outline" onClick={addTyped} disabled={!sizeText.trim()}>Add</Button>
        </div>
        <p className="text-xs text-muted">Leave empty if sizes don&apos;t apply.</p>
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <h2 className="font-heading text-lg font-semibold text-heading">Stock and delivery</h2>
        <label className="flex items-start gap-2 text-sm"><input type="radio" className="mt-1 accent-navy" checked={!madeToOrder} onChange={() => setMadeToOrder(false)} /> <span><b>Ready to ship.</b> I have it in stock.</span></label>
        {!madeToOrder && (
          <Field label="HOW MANY IN STOCK" hint="Set 0 to show it as sold out.">
            <input className={`${inputClass} max-w-40`} inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ""))} />
          </Field>
        )}
        <label className="flex items-start gap-2 text-sm"><input type="radio" className="mt-1 accent-navy" checked={madeToOrder} onChange={() => setMadeToOrder(true)} /> <span><b>Made to order.</b> I make it after someone orders.</span></label>
        <Field label={madeToOrder ? "DAYS TO MAKE AND DELIVER" : "DAYS TO DELIVER"}>
          <input className={`${inputClass} max-w-40`} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} />
        </Field>
      </Card>

      <Card className="flex items-center justify-between gap-4 p-5">
        <div>
          <p className="font-semibold text-heading">{visible ? "Visible in your store" : "Hidden"}</p>
          <p className="text-sm text-muted">{visible ? "Everyone can see this listing." : "Only you can see it. Turn on when you're ready."}</p>
        </div>
        <button role="switch" aria-checked={visible} aria-label="Visible" onClick={() => setVisible(!visible)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition ${visible ? "bg-gold" : "bg-stroke"}`}>
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${visible ? "left-6" : "left-1"}`} />
        </button>
      </Card>

      {error && <Alert>{error}</Alert>}
      <Button onClick={save} disabled={!ready || saving} className="self-end">{saving ? "Saving…" : saveLabel}</Button>
    </div>
  );
}
