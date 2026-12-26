"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, icons } from "@/components/icons";
import { StoreLogo } from "@/components/shop";
import { Alert, Button, Card, EmptyState, Kicker, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage, priceLabel, stockLabel, type Product, type ProductInput, type Store } from "@/lib/api";
import { useSession } from "@/lib/session";

const toInput = (p: Product): ProductInput => ({
  title: p.title, description: p.description ?? null, priceKobo: p.priceKobo, category: p.category,
  sizeType: p.sizeType, measurements: p.measurements,
  options: p.options.map((o) => ({ label: o.label, priceKobo: o.priceKobo === p.priceKobo ? null : o.priceKobo, stock: o.stock ?? null })),
  madeToOrder: p.madeToOrder, stock: p.stock ?? null, deliveryDays: p.deliveryDays, images: p.images, visible: p.visible,
});

export default function StoreDashboard() {
  const { user, loading } = useSession();
  const router = useRouter();
  const [store, setStore] = useState<Store | null>(null);
  const [items, setItems] = useState<Product[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) return router.replace("/login?next=/store");
    if (!user.storeSlug) return router.replace("/store/new");
    const slug = user.storeSlug;
    api.GET("/v1/stores/{slug}", { params: { path: { slug } } }).then(({ data }) => setStore(data ?? null));
    api.GET("/v1/stores/{slug}/products", { params: { path: { slug } } }).then(({ data }) => {
      setItems(data?.items ?? []);
      setCursor(data?.nextCursor ?? null);
    });
  }, [user, loading, router]);

  if (!store || !items) return <Spinner />;

  const more = async () => {
    if (!cursor) return;
    const { data } = await api.GET("/v1/stores/{slug}/products", { params: { path: { slug: store.slug }, query: { cursor } } });
    setItems((x) => [...(x ?? []), ...(data?.items ?? [])]);
    setCursor(data?.nextCursor ?? null);
  };
  const replace = (p: Product) => setItems((x) => (x ?? []).map((y) => (y.id === p.id ? p : y)));
  const toggle = async (p: Product) => {
    setError(null);
    const { data, error } = await api.PUT("/v1/products/{id}", { params: { path: { id: p.id } }, body: { ...toInput(p), visible: !p.visible } });
    if (error || !data) return setError(errorMessage(error));
    replace(data);
  };
  const remove = async (p: Product) => {
    if (!confirm(`Delete “${p.title}”? This can't be undone.`)) return;
    const { error } = await api.DELETE("/v1/products/{id}", { params: { path: { id: p.id } } });
    if (error) return setError(errorMessage(error));
    setItems((x) => (x ?? []).filter((y) => y.id !== p.id));
  };

  const hidden = items.filter((p) => !p.visible).length;
  const saves = items.reduce((n, p) => n + p.saveCount, 0);
  const questions = items.reduce((n, p) => n + p.commentCount, 0);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <StoreLogo s={store} size={64} />
          <div>
            <Kicker>Your store</Kicker>
            <PageTitle>{store.name}</PageTitle>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/s/${store.slug}`} className="inline-flex min-h-9 items-center gap-2 rounded-full border border-stroke bg-field px-4 text-xs font-bold tracking-wide hover:bg-bg"><Icon d={icons.eye} size={16} /> VIEW</Link>
          <Link href="/store/orders" className="inline-flex min-h-9 items-center gap-2 rounded-full border border-stroke bg-field px-4 text-xs font-bold tracking-wide hover:bg-bg"><Icon d={icons.bag} size={16} /> ORDERS</Link>
          <Link href="/store/settings" className="inline-flex min-h-9 items-center gap-2 rounded-full border border-stroke bg-field px-4 text-xs font-bold tracking-wide hover:bg-bg"><Icon d={icons.settings} size={16} /> SETTINGS</Link>
          <Link href="/store/products/new" className="inline-flex min-h-9 items-center gap-2 rounded-full bg-gold px-4 text-xs font-bold tracking-wide text-on-gold"><Icon d={icons.plus} size={16} /> ADD PRODUCT</Link>
        </div>
      </div>

      {store.status === "paused" && <Alert tone="info">Your store is paused, so only you can see it. Reopen it in <Link href="/store/settings" className="underline">Settings</Link>.</Alert>}
      {store.status === "suspended" && <Alert>Your store is suspended for breaking the rules, so it&apos;s hidden from everyone. Contact Mirror support to appeal.</Alert>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Live products", store.productCount],
          ["Hidden", hidden],
          ["Saves", saves],
          ["Questions", questions],
        ].map(([label, n]) => (
          <Card key={label} className="p-4">
            <p className="font-heading text-2xl font-semibold text-heading">{n}</p>
            <p className="text-xs text-muted">{label}</p>
          </Card>
        ))}
      </div>

      <Card className="flex items-start gap-3 p-4 text-sm">
        <Icon d={icons.shield} size={18} className="mt-0.5 shrink-0 text-gold-text" />
        <p className="text-muted"><b className="text-ink">How you get paid:</b> buyers pay Mirror at checkout. When they get the order and confirm (or 48 hours pass with no problem), Mirror sends your money, minus {store.feeBps != null ? store.feeBps / 100 : 8}%, to the bank account in <Link href="/store/settings#payouts" className="underline">Store settings</Link>.{!store.payout && <b className="text-ink"> Add your bank account so payouts can reach you.</b>}</p>
      </Card>

      {error && <Alert>{error}</Alert>}

      {items.length === 0 ? (
        <EmptyState title="No products yet">
          <Link href="/store/products/new" className="text-gold-text underline">Add your first product</Link> so people have something to see.
        </EmptyState>
      ) : (
        <Card className="divide-y divide-stroke">
          {items.map((p) => {
            const label = stockLabel(p);
            return (
              <div key={p.id} className="flex items-center gap-3 p-3">
                <Link href={`/product/${p.id}`} className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.images[0]} alt="" className={`h-16 w-14 rounded-lg object-cover ${p.visible ? "" : "opacity-50"}`} />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link href={`/product/${p.id}`} className="block truncate font-medium text-ink hover:underline">{p.title}</Link>
                  <p className="text-sm text-heading">{priceLabel(p)} {label && <span className="text-xs text-muted">· {label}</span>}</p>
                  <p className="text-xs text-muted">{p.visible ? "Visible" : "Hidden"} · {p.saveCount} saves · {p.commentCount} questions</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button onClick={() => toggle(p)} title={p.visible ? "Hide" : "Show"} aria-label={p.visible ? `Hide ${p.title}` : `Show ${p.title}`} className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-bg hover:text-ink"><Icon d={p.visible ? icons.eye : icons.eyeOff} size={18} /></button>
                  <Link href={`/store/products/${p.id}/edit`} title="Edit" aria-label={`Edit ${p.title}`} className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-bg hover:text-ink"><Icon d={icons.edit} size={18} /></Link>
                  <button onClick={() => remove(p)} title="Delete" aria-label={`Delete ${p.title}`} className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-bg hover:text-error"><Icon d={icons.trash} size={18} /></button>
                </div>
              </div>
            );
          })}
        </Card>
      )}
      {cursor && <Button variant="outline" onClick={more} className="self-center">Show more</Button>}
    </div>
  );
}
