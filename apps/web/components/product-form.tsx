"use client";

import { useRef, useState } from "react";
import { Icon, icons } from "./icons";
import { Alert, Button, Card, Field, inputClass } from "./ui";
import {
  CATEGORIES, errorMessage, MEASUREMENTS, SIZE_TYPES, sizeTypeInfo, uploadImage,
  type Product, type ProductCategory, type ProductInput, type ProductMeasurement, type ProductSizeType,
} from "@/lib/api";

/** A size row in the form. Prices and stock are kept as typed text until saving. */
type Row = { label: string; price: string; stock: string };

const digits = (s: string) => s.replace(/\D/g, "");
const toNaira = (s: string) => Number(s.replace(/[,\s₦]/g, ""));

/** Listing a product and editing it use the same form. */
export function ProductForm({ product, onSave, saveLabel }: {
  product?: Product;
  onSave: (input: ProductInput) => Promise<string | null>; // returns an error message, or null when saved
  saveLabel: string;
}) {
  const basePrice = product ? product.priceKobo / 100 : 0;
  const [title, setTitle] = useState(product?.title ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(product ? String(basePrice) : "");
  const [category, setCategory] = useState<ProductCategory | "">(product?.category ?? "");
  const [sizeType, setSizeType] = useState<ProductSizeType>(product?.sizeType ?? "none");
  const [rows, setRows] = useState<Row[]>(
    (product?.options ?? []).map((o) => ({
      label: o.label,
      price: o.priceKobo / 100 === basePrice ? "" : String(o.priceKobo / 100),
      stock: o.stock != null ? String(o.stock) : "1",
    })),
  );
  const [custom, setCustom] = useState("");
  const [measurements, setMeasurements] = useState<ProductMeasurement[]>(product?.measurements ?? []);
  const [madeToOrder, setMadeToOrder] = useState(product?.madeToOrder ?? false);
  const [stock, setStock] = useState(product?.stock != null && !(product.options.length > 0) ? String(product.stock) : "1");
  const [days, setDays] = useState(String(product?.deliveryDays ?? 3));
  const [images, setImages] = useState<string[]>(product?.images ?? []);
  const [visible, setVisible] = useState(product?.visible ?? true);
  const [uploading, setUploading] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const info = sizeTypeInfo(sizeType);
  const hasOptions = info.options;

  // ---- photos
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

  // ---- sizes
  const has = (label: string) => rows.some((r) => r.label.toLowerCase() === label.toLowerCase());
  const toggle = (label: string) =>
    setRows((x) => (has(label) ? x.filter((r) => r.label.toLowerCase() !== label.toLowerCase()) : [...x, { label, price: "", stock: "1" }].slice(0, 30)));
  const addCustom = () => {
    custom.split(",").map((s) => s.trim().slice(0, 20)).filter(Boolean).forEach((l) => { if (!has(l)) toggle(l); });
    setCustom("");
  };
  const setRow = (i: number, patch: Partial<Row>) => setRows((x) => x.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const pickType = (k: ProductSizeType) => {
    if (k !== sizeType) setRows([]);
    setSizeType(k);
    if (k === "measure") setMadeToOrder(true);
  };
  const pickCategory = (c: ProductCategory) => {
    setCategory(c);
    // Sensible starting point; the seller can change it.
    if (sizeType === "none" && rows.length === 0) {
      const guess: Partial<Record<ProductCategory, ProductSizeType>> = { fragrance: "volume", shoes: "shoe", clothing: "letter" };
      if (guess[c]) setSizeType(guess[c]!);
    }
  };
  const toggleMeasurement = (m: ProductMeasurement) =>
    setMeasurements((x) => (x.includes(m) ? x.filter((y) => y !== m) : [...x, m]));

  // ---- save
  const naira = toNaira(price);
  const ready = title.trim().length >= 2 && naira >= 100 && category !== "" && images.length > 0 && uploading === 0
    && (!hasOptions || rows.length > 0) && (sizeType !== "measure" || measurements.length > 0);

  const save = async () => {
    setError(null);
    if (!Number.isInteger(naira)) return setError("Prices are in whole naira.");
    const bad = rows.find((r) => r.price && !Number.isInteger(toNaira(r.price)));
    if (bad) return setError(`The price for ${bad.label} must be in whole naira.`);
    setSaving(true);
    const msg = await onSave({
      title,
      description: description.trim() || null,
      priceKobo: naira * 100,
      category: category as ProductCategory,
      sizeType,
      options: hasOptions
        ? rows.map((r) => ({
            label: r.label,
            priceKobo: r.price ? toNaira(r.price) * 100 : null,
            stock: madeToOrder ? null : parseInt(r.stock || "0", 10) || 0,
          }))
        : [],
      measurements: madeToOrder ? measurements : [],
      madeToOrder,
      stock: madeToOrder || hasOptions ? null : Math.max(0, parseInt(stock || "0", 10) || 0),
      deliveryDays: Math.min(60, Math.max(1, parseInt(days || "3", 10) || 3)),
      images,
      visible,
    });
    setSaving(false);
    if (msg) setError(msg);
  };

  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm ${on ? "border-heading bg-heading text-bg" : "border-stroke bg-field hover:border-gold"}`;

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
          <Field label="PRICE (₦)" hint={hasOptions ? "Sizes cost this unless you set their own price." : undefined}>
            <input className={inputClass} inputMode="numeric" value={price} placeholder="25000" onChange={(e) => setPrice(e.target.value.replace(/[^\d,]/g, ""))} />
          </Field>
          <Field label="CATEGORY">
            <select className={inputClass} value={category} onChange={(e) => pickCategory(e.target.value as ProductCategory)}>
              <option value="" disabled>Choose one</option>
              {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </Field>
        </div>
        {category === "fragrance" && (
          <Alert tone="info">
            <b>Fragrances must be genuine.</b> Samples poured from a real bottle (decants) are fine if you say so in the name. Copies sold under a designer&apos;s name are not allowed. Perfume can&apos;t go by air with most couriers, so allow for road delivery.
          </Alert>
        )}
        <Field label="DESCRIPTION" hint="Fabric, fit, care, what's included. Buyers ask fewer questions when this is clear.">
          <textarea className={`${inputClass} py-2`} rows={5} maxLength={3000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <h2 className="font-heading text-lg font-semibold text-heading">Sizes</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="How is it sized?">
          {SIZE_TYPES.map((t) => (
            <button key={t.key} role="radio" aria-checked={sizeType === t.key} onClick={() => pickType(t.key)}
              className={`flex flex-col items-start rounded-lg border p-3 text-left ${sizeType === t.key ? "border-heading bg-heading text-bg" : "border-stroke bg-field hover:border-gold"}`}>
              <span className="text-sm font-semibold">{t.label}</span>
              <span className={`text-[11px] leading-tight ${sizeType === t.key ? "text-bg/80" : "text-muted"}`}>{t.hint}</span>
            </button>
          ))}
        </div>

        {hasOptions && (
          <>
            {info.presets?.map((row, ri) => (
              <div key={ri} className="flex flex-col gap-1.5">
                {sizeType === "length" && <p className="text-xs font-bold tracking-wide text-muted">{ri === 0 ? "GOWN LENGTHS" : "WIG / HAIR LENGTHS"}</p>}
                <div className="flex flex-wrap gap-2">
                  {row.map((s) => <button key={s} onClick={() => toggle(s)} className={chip(has(s))}>{s}</button>)}
                </div>
              </div>
            ))}
            <div className="flex gap-2">
              <input className={inputClass} value={custom} maxLength={80} placeholder={sizeType === "volume" ? "Other sizes, e.g. 15ml" : "Other sizes, e.g. 4XL, 64\""} onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }} />
              <Button variant="outline" onClick={addCustom} disabled={!custom.trim()}>Add</Button>
            </div>

            {rows.length > 0 && (
              <div className="overflow-hidden rounded-lg border border-stroke">
                <div className="grid grid-cols-[1fr_7rem_5rem_2.5rem] gap-2 bg-bg px-3 py-2 text-[11px] font-bold tracking-wide text-muted">
                  <span>SIZE</span><span>PRICE (₦)</span><span>{madeToOrder ? "" : "IN STOCK"}</span><span />
                </div>
                {rows.map((r, i) => (
                  <div key={r.label} className="grid grid-cols-[1fr_7rem_5rem_2.5rem] items-center gap-2 border-t border-stroke px-3 py-2">
                    <span className="truncate text-sm font-semibold">{r.label}</span>
                    <input aria-label={`Price for ${r.label}`} className={`${inputClass} h-9 px-2`} inputMode="numeric" value={r.price} placeholder={price || "Same"} onChange={(e) => setRow(i, { price: e.target.value.replace(/[^\d,]/g, "") })} />
                    {madeToOrder ? <span /> : (
                      <input aria-label={`Stock for ${r.label}`} className={`${inputClass} h-9 px-2`} inputMode="numeric" value={r.stock} onChange={(e) => setRow(i, { stock: digits(e.target.value) })} />
                    )}
                    <button onClick={() => toggle(r.label)} aria-label={`Remove ${r.label}`} className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:text-error"><Icon d={icons.close} size={14} /></button>
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs text-muted">Leave a price empty to use the main price. {sizeType === "volume" ? "Bigger bottles usually cost more, so set each one." : ""}</p>
          </>
        )}
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <h2 className="font-heading text-lg font-semibold text-heading">Stock and delivery</h2>
        {sizeType !== "measure" && (
          <label className="flex items-start gap-2 text-sm"><input type="radio" className="mt-1 accent-navy" checked={!madeToOrder} onChange={() => setMadeToOrder(false)} /> <span><b>Ready to ship.</b> I have it in stock.</span></label>
        )}
        {!madeToOrder && !hasOptions && (
          <Field label="HOW MANY IN STOCK" hint="Set 0 to show it as sold out.">
            <input className={`${inputClass} max-w-40`} inputMode="numeric" value={stock} onChange={(e) => setStock(digits(e.target.value))} />
          </Field>
        )}
        {!madeToOrder && hasOptions && <p className="-mt-2 pl-6 text-xs text-muted">Stock is set per size above.</p>}
        <label className="flex items-start gap-2 text-sm"><input type="radio" className="mt-1 accent-navy" checked={madeToOrder} onChange={() => setMadeToOrder(true)} /> <span><b>Made to order.</b> I make it after someone orders.</span></label>

        {madeToOrder && (
          <div className="flex flex-col gap-2 rounded-lg bg-bg p-3">
            <p className="text-sm font-semibold text-heading">{sizeType === "measure" ? "Which measurements do you need?" : "Ask buyers for measurements? (optional)"}</p>
            <p className="text-xs text-muted">Buyers fill these in at checkout, and they&apos;re saved with the order.</p>
            <div className="flex flex-wrap gap-2">
              {MEASUREMENTS.map((m) => <button key={m.key} onClick={() => toggleMeasurement(m.key)} className={chip(measurements.includes(m.key))}>{m.label}</button>)}
            </div>
          </div>
        )}

        <Field label={madeToOrder ? "DAYS TO MAKE AND DELIVER" : "DAYS TO DELIVER"}>
          <input className={`${inputClass} max-w-40`} inputMode="numeric" value={days} onChange={(e) => setDays(digits(e.target.value))} />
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
