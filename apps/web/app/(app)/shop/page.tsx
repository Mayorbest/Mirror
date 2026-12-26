"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Icon, icons } from "@/components/icons";
import { ExploreTabs, NoProducts, ProductGrid } from "@/components/shop";
import { inputClass, Kicker, PageTitle } from "@/components/ui";
import { api, CATEGORIES, type ProductCategory } from "@/lib/api";
import { useCheckout } from "@/lib/checkout";
import { useSession } from "@/lib/session";

type Sort = "new" | "price_low" | "price_high";

function Shop() {
  const { user } = useSession();
  const checkout = useCheckout();
  const start = useSearchParams().get("category");
  const [category, setCategory] = useState<ProductCategory | "">(CATEGORIES.some((c) => c.key === start) ? (start as ProductCategory) : "");
  const [sort, setSort] = useState<Sort>("new");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 300);
    return () => clearTimeout(t);
  }, [typed]);

  const load = useCallback(
    async (cursor?: string) =>
      (await api.GET("/v1/products", { params: { query: { category: category || undefined, q: q || undefined, sort, cursor } } })).data,
    [category, q, sort],
  );

  const chip = (on: boolean) =>
    `shrink-0 rounded-full border px-3.5 py-1.5 text-sm ${on ? "border-heading bg-heading text-bg" : "border-stroke bg-field hover:border-gold"}`;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <ExploreTabs />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Kicker>Shop</Kicker>
          <PageTitle>Made by our creators</PageTitle>
        </div>
        {user?.storeSlug ? (
          <Link href="/store" className="inline-flex min-h-9 items-center gap-2 rounded-full border border-stroke bg-field px-4 text-xs font-bold tracking-wide hover:bg-bg">
            <Icon d={icons.store} size={16} /> YOUR STORE
          </Link>
        ) : user?.isAdult ? (
          <Link href="/store/new" className="inline-flex min-h-9 items-center gap-2 rounded-full bg-gold px-4 text-xs font-bold tracking-wide text-on-gold">
            <Icon d={icons.store} size={16} /> SELL ON MIRROR
          </Link>
        ) : null}
      </div>

      <div className="flex items-start gap-3 rounded-card border border-gold/40 bg-gold-tint px-4 py-3 text-sm text-ink">
        <Icon d={icons.shield} size={18} className="mt-0.5 shrink-0 text-gold-text" />
        {checkout?.enabled
          ? <p><b>Buy with confidence.</b> Mirror holds your payment until your order arrives and you&apos;ve had 48 hours to check it.</p>
          : <p><b>Checkout opens soon.</b> Every payment will be held safely by Mirror until you confirm your order arrived. For now, save what you love and tap <b>Notify me</b>.</p>}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <label className="relative block flex-1">
          <span className="sr-only">Search the shop</span>
          <Icon d={icons.search} size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" />
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search products and stores…" className={`${inputClass} rounded-full pl-11`} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="shrink-0 text-muted">Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={`${inputClass} w-auto rounded-full`}>
            <option value="new">Newest</option>
            <option value="price_low">Price: low to high</option>
            <option value="price_high">Price: high to low</option>
          </select>
        </label>
      </div>

      <div className="chip-row -mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:px-0" aria-label="Categories">
        <button className={chip(category === "")} onClick={() => setCategory("")}>All</button>
        {CATEGORIES.map((c) => (
          <button key={c.key} className={chip(category === c.key)} onClick={() => setCategory(c.key)}>{c.label}</button>
        ))}
      </div>

      <ProductGrid load={load} empty={<NoProducts>{q || category ? "Try another search or category." : "The first stores are setting up. Check back soon."}</NoProducts>} />
    </div>
  );
}

export default function ShopPage() {
  return <Suspense fallback={null}><Shop /></Suspense>;
}
