"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Icon, icons } from "./icons";
import { Button, EmptyState, Spinner } from "./ui";
import { coverGradient, priceLabel, stockLabel, type Product, type Store } from "@/lib/api";

/** Communities | Shop switch at the top of Explore and the Shop. */
export function ExploreTabs() {
  const path = usePathname();
  const tabs = [
    { href: "/explore", label: "Communities", icon: icons.communities },
    { href: "/shop", label: "Shop", icon: icons.bag },
  ];
  return (
    <div role="tablist" className="inline-flex self-start rounded-full border border-stroke bg-field p-1">
      {tabs.map((t) => {
        const on = path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} role="tab" aria-selected={on}
            className={`flex min-h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold ${on ? "bg-heading text-bg" : "text-muted hover:text-ink"}`}>
            <Icon d={t.icon} size={16} /> {t.label}
          </Link>
        );
      })}
    </div>
  );
}

export function StoreLogo({ s, size = 48 }: { s: Pick<Store, "name" | "slug" | "logoUrl">; size?: number }) {
  return s.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={s.logoUrl} alt="" className="shrink-0 rounded-xl border border-stroke bg-card object-cover" style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center rounded-xl font-heading font-semibold text-white"
      style={{ width: size, height: size, background: coverGradient(s.slug), fontSize: size * 0.42 }}>
      {s.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function ProductCard({ p, showStore = true }: { p: Product; showStore?: boolean }) {
  const label = stockLabel(p);
  const soldOut = !p.madeToOrder && p.stock === 0;
  return (
    <Link href={`/product/${p.id}`} className="group flex flex-col gap-2">
      <div className="relative aspect-[4/5] overflow-hidden rounded-card border border-stroke bg-field">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.images[0]} alt="" loading="lazy" className={`h-full w-full object-cover transition duration-300 group-hover:scale-[1.03] ${soldOut ? "opacity-60 grayscale" : ""}`} />
        {label && (
          <span className={`absolute top-2 left-2 rounded-full px-2.5 py-1 text-[11px] font-bold ${soldOut ? "bg-ink text-bg" : "bg-card/90 text-heading backdrop-blur"}`}>{label}</span>
        )}
        {!p.visible && (
          <span className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-ink/80 px-2.5 py-1 text-[11px] font-bold text-bg"><Icon d={icons.eyeOff} size={12} /> Hidden</span>
        )}
        {p.images.length > 1 && (
          <span className="absolute right-2 bottom-2 rounded-full bg-ink/70 px-2 py-0.5 text-[11px] font-semibold text-bg">1/{p.images.length}</span>
        )}
      </div>
      <div className="min-w-0 px-0.5">
        <p className="truncate text-sm font-medium text-ink">{p.title}</p>
        <p className="flex items-baseline gap-2 font-heading text-base font-semibold text-heading">
          {priceLabel(p)}
          {p.rating.count > 0 && <span className="font-sans text-xs font-medium text-muted"><span className="text-gold">★</span> {p.rating.average.toFixed(1)} ({p.rating.count})</span>}
        </p>
        {showStore && <p className="truncate text-xs text-muted">{p.store.name}</p>}
      </div>
    </Link>
  );
}

type Page = { items: Product[]; nextCursor?: string | null } | undefined;

/** A grid of products that loads more on demand. Change `load` to reload. */
export function ProductGrid({ load, empty, showStore = true }: { load: (cursor?: string) => Promise<Page>; empty: React.ReactNode; showStore?: boolean }) {
  const [items, setItems] = useState<Product[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    load().then((d) => {
      if (!live) return;
      setItems(d?.items ?? []);
      setCursor(d?.nextCursor ?? null);
    });
    return () => {
      live = false;
    };
  }, [load]);

  const more = useCallback(async () => {
    if (!cursor) return;
    setBusy(true);
    const d = await load(cursor);
    setItems((x) => [...(x ?? []), ...(d?.items ?? [])]);
    setCursor(d?.nextCursor ?? null);
    setBusy(false);
  }, [cursor, load]);

  if (!items) return <Spinner />;
  if (items.length === 0) return <>{empty}</>;
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((p) => <ProductCard key={p.id} p={p} showStore={showStore} />)}
      </div>
      {cursor && <Button variant="outline" onClick={more} disabled={busy} className="self-center">{busy ? "Loading…" : "Show more"}</Button>}
    </div>
  );
}

export function NoProducts({ children }: { children?: React.ReactNode }) {
  return <EmptyState title="Nothing here yet">{children}</EmptyState>;
}
