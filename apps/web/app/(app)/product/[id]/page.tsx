"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, icons } from "@/components/icons";
import { Lightbox } from "@/components/lightbox";
import { ReportDialog } from "@/components/report-dialog";
import { StoreLogo } from "@/components/shop";
import { Alert, Avatar, Button, Card, EmptyState, inputClass, Spinner } from "@/components/ui";
import { api, categoryLabel, errorMessage, measurementLabel, naira, priceLabel, stockLabel, timeAgo, type Product, type ProductComment, type Store } from "@/lib/api";
import { useCheckout } from "@/lib/checkout";
import { useSession } from "@/lib/session";

type ReportTarget = { type: "product" | "product_comment"; id: string; label: string } | null;

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useSession();
  const checkout = useCheckout();
  const [p, setP] = useState<Product | null | undefined>(undefined);
  const [store, setStore] = useState<Store | null>(null);
  const [shown, setShown] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [report, setReport] = useState<ReportTarget>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.GET("/v1/products/{id}", { params: { path: { id } } }).then(({ data }) => {
      setP(data ?? null);
      if (data) api.GET("/v1/stores/{slug}", { params: { path: { slug: data.store.slug } } }).then(({ data: s }) => setStore(s ?? null));
    });
  }, [id, user]);

  if (p === undefined) return <Spinner />;
  const chosen = p?.options.find((o) => o.id === size) ?? null;
  if (p === null) return <EmptyState title="Product not found">It may have been sold, hidden or removed. <Link href="/shop" className="text-gold-text underline">Back to the Shop</Link>.</EmptyState>;

  const soldOut = !p.madeToOrder && (chosen ? chosen.stock === 0 : p.stock === 0);
  const label = chosen ? stockLabel({ madeToOrder: p.madeToOrder, stock: chosen.stock ?? null }) : stockLabel(p);
  const needLogin = () => router.push(`/login?next=/product/${p.id}`);

  const setSave = async (saved: boolean, notify: boolean) => {
    if (!user) return needLogin();
    setError(null);
    const prev = p;
    setP({ ...p, savedByMe: saved, notifyMe: saved && notify, saveCount: p.saveCount + (saved === p.savedByMe ? 0 : saved ? 1 : -1) });
    const res = saved
      ? await api.PUT("/v1/products/{id}/save", { params: { path: { id: p.id } }, body: { notify } })
      : await api.DELETE("/v1/products/{id}/save", { params: { path: { id: p.id } } });
    if (res.error) { setP(prev); return setError(errorMessage(res.error)); }
    if (saved && notify && !prev.notifyMe) setNote("We'll tell you in Activity when you can buy this.");
  };

  const share = async () => {
    const url = `${window.location.origin}/product/${p.id}`;
    try {
      if (navigator.share) await navigator.share({ url, title: `${p.title} on Mirror` });
      else { await navigator.clipboard.writeText(url); setNote("Link copied."); }
    } catch { /* share sheet closed */ }
  };

  const remove = async () => {
    if (!confirm(p.isMine ? `Delete “${p.title}”? This can't be undone.` : `Remove “${p.title}” for breaking the rules? The seller will be told.`)) return;
    const { error } = await api.DELETE("/v1/products/{id}", { params: { path: { id: p.id } } });
    if (error) return setError(errorMessage(error));
    router.push(p.isMine ? "/store" : "/shop");
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Link href={`/s/${p.store.slug}`} className="flex items-center gap-1 self-start text-sm text-muted hover:text-ink"><Icon d={icons.left} size={16} /> {p.store.name}</Link>

      {!p.visible && p.isMine && <Alert tone="info">This listing is hidden. Only you can see it.</Alert>}

      <div className="grid gap-6 md:grid-cols-[1.1fr_1fr] md:gap-8">
        {/* Photos */}
        <div className="flex flex-col gap-2">
          <button onClick={() => setViewer(shown)} className="relative aspect-[4/5] overflow-hidden rounded-card border border-stroke bg-field" aria-label="View photo full screen">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.images[shown]} alt={p.title} className={`h-full w-full object-cover ${soldOut ? "opacity-70 grayscale" : ""}`} />
            {p.images.length > 1 && <span className="absolute right-3 bottom-3 rounded-full bg-ink/70 px-2.5 py-1 text-xs font-semibold text-bg">{shown + 1}/{p.images.length}</span>}
          </button>
          {p.images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {p.images.map((src, i) => (
                <button key={src} onClick={() => setShown(i)} aria-label={`Photo ${i + 1}`} className={`h-20 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${i === shown ? "border-gold" : "border-transparent opacity-70"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details */}
        <div className="flex flex-col gap-5">
          <div>
            <Link href={`/shop?category=${p.category}`} className="text-xs font-bold tracking-wide text-gold-text uppercase">{categoryLabel(p.category)}</Link>
            <h1 className="mt-1 font-heading text-2xl font-semibold text-heading md:text-3xl">{p.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <p className="font-heading text-2xl font-semibold text-heading">{chosen ? naira(chosen.priceKobo) : priceLabel(p)}</p>
              {label && <span className={`rounded-full px-3 py-1 text-xs font-bold ${soldOut ? "bg-ink text-bg" : "bg-gold-tint text-gold-text"}`}>{label}</span>}
            </div>
          </div>

          {p.options.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-bold tracking-wide">{p.sizeType === "volume" ? "BOTTLE SIZE" : p.sizeType === "length" ? "LENGTH" : "SIZE"}{chosen ? `: ${chosen.label}` : ""}</p>
              <div className="flex flex-wrap gap-2">
                {p.options.map((o) => {
                  const out = !p.madeToOrder && o.stock === 0;
                  const differs = p.minPriceKobo !== p.maxPriceKobo;
                  return (
                    <button key={o.id} disabled={out} onClick={() => setSize(size === o.id ? null : o.id)} aria-pressed={size === o.id}
                      className={`flex min-h-10 min-w-12 flex-col items-center justify-center rounded-lg border px-3 py-1 text-sm ${size === o.id ? "border-heading bg-heading text-bg" : out ? "border-stroke bg-field text-muted line-through opacity-60" : "border-stroke bg-field hover:border-gold"}`}>
                      <span>{o.label}</span>
                      {differs && !out && <span className={`text-[11px] ${size === o.id ? "text-bg/80" : "text-muted"}`}>{naira(o.priceKobo)}</span>}
                      {out && <span className="text-[10px] no-underline">sold out</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {p.sizeType === "one_size" && <p className="text-sm text-muted">One size</p>}
          {p.madeToOrder && p.measurements.length > 0 && (
            <div className="rounded-lg bg-bg p-3 text-sm">
              <p className="font-semibold text-heading">{p.sizeType === "measure" ? "Made to your measurements" : "Can be made to your measurements"}</p>
              <p className="text-muted">You&apos;ll enter these at checkout: {p.measurements.map(measurementLabel).join(", ")}.</p>
            </div>
          )}

          <p className="flex items-center gap-2 text-sm text-muted">
            <Icon d={icons.truck} size={18} className="text-gold-text" />
            {p.madeToOrder ? `Made for you, delivered in about ${p.deliveryDays} days` : `Delivered in about ${p.deliveryDays} ${p.deliveryDays === 1 ? "day" : "days"}`}
          </p>

          <div className="flex flex-col gap-2">
            {p.isMine ? (
              <Button variant="gold" disabled className="w-full">YOUR PRODUCT</Button>
            ) : soldOut ? (
              <Button variant="gold" disabled className="w-full">SOLD OUT</Button>
            ) : !checkout?.enabled ? (
              <Button variant="gold" disabled className="w-full">{checkout ? "CHECKOUT OPENS SOON" : "BUY NOW"}</Button>
            ) : (
              <Button variant="gold" className="w-full" onClick={() => {
                if (!user) return needLogin();
                if (p.options.length > 0 && !chosen) return setError("Pick a size first.");
                router.push(`/checkout/${p.id}${chosen ? `?option=${encodeURIComponent(chosen.label)}` : ""}`);
              }}>BUY NOW</Button>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => setSave(!p.savedByMe, p.notifyMe)} aria-pressed={p.savedByMe}>
                <Icon d={icons.heart} size={16} className={p.savedByMe ? "fill-current text-error" : ""} /> {p.savedByMe ? "Saved" : "Save"}
              </Button>
              <Button variant={p.notifyMe ? "navy" : "outline"} onClick={() => setSave(true, !p.notifyMe)} aria-pressed={p.notifyMe}>
                <Icon d={icons.bell} size={16} /> {p.notifyMe ? "We'll tell you" : "Notify me"}
              </Button>
            </div>
            <p className="flex items-start gap-2 text-xs text-muted"><Icon d={icons.shield} size={14} className="mt-0.5 shrink-0" /> Mirror holds your payment until you get your order and confirm it&apos;s as described.</p>
          </div>

          {note && <Alert tone="success">{note}</Alert>}
          {error && <Alert>{error}</Alert>}

          <div className="flex flex-wrap gap-2 border-t border-stroke pt-4">
            <button onClick={share} className="inline-flex min-h-9 items-center gap-2 rounded-full border border-stroke bg-field px-4 text-xs font-bold tracking-wide hover:bg-bg"><Icon d={icons.share} size={14} /> SHARE</button>
            {p.isMine && <Link href={`/store/products/${p.id}/edit`} className="inline-flex min-h-9 items-center gap-2 rounded-full border border-stroke bg-field px-4 text-xs font-bold tracking-wide hover:bg-bg"><Icon d={icons.edit} size={14} /> EDIT</Link>}
            {(p.isMine || p.canModerate) && <button onClick={remove} className="inline-flex min-h-9 items-center gap-2 rounded-full border border-error/40 bg-field px-4 text-xs font-bold tracking-wide text-error hover:bg-error/5"><Icon d={icons.trash} size={14} /> {p.isMine ? "DELETE" : "REMOVE"}</button>}
            {user && !p.isMine && <button onClick={() => setReport({ type: "product", id: p.id, label: "this product" })} className="inline-flex min-h-9 items-center gap-2 rounded-full px-3 text-xs font-semibold text-muted hover:text-error"><Icon d={icons.shield} size={14} /> Report</button>}
          </div>

          <Link href={`/s/${p.store.slug}`} className="flex items-center gap-3 rounded-card border border-stroke bg-card p-3 hover:border-gold">
            <StoreLogo s={p.store} size={48} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-heading">{p.store.name}</p>
              <p className="truncate text-xs text-muted">@{p.store.owner}{p.store.location ? ` · ${p.store.location}` : ""}</p>
            </div>
            <span className="text-xs font-bold tracking-wide text-gold-text">VISIT</span>
          </Link>
        </div>
      </div>

      {(p.description || store?.deliveryNote || store?.returnsNote) && (
        <div className="grid gap-4 md:grid-cols-[1.1fr_1fr] md:gap-8">
          {p.description ? (
            <Card className="p-5">
              <h2 className="mb-2 font-heading text-lg font-semibold text-heading">Details</h2>
              <p className="whitespace-pre-line text-ink">{p.description}</p>
            </Card>
          ) : <div className="hidden md:block" />}
          {(store?.deliveryNote || store?.returnsNote) && (
            <Card className="flex flex-col gap-3 p-5 text-sm">
              {store?.deliveryNote && <div><p className="font-semibold text-heading">Delivery</p><p className="whitespace-pre-line text-muted">{store.deliveryNote}</p></div>}
              {store?.returnsNote && <div><p className="font-semibold text-heading">Returns and exchanges</p><p className="whitespace-pre-line text-muted">{store.returnsNote}</p></div>}
            </Card>
          )}
        </div>
      )}

      <Questions product={p} onCount={(n) => setP((x) => (x ? { ...x, commentCount: n } : x))} onReport={setReport} />

      {viewer !== null && <Lightbox images={p.images} start={viewer} onClose={() => setViewer(null)} />}
      <ReportDialog target={report} onClose={() => setReport(null)} />
    </div>
  );
}

function Questions({ product, onCount, onReport }: { product: Product; onCount: (n: number) => void; onReport: (t: ReportTarget) => void }) {
  const { user } = useSession();
  const [list, setList] = useState<ProductComment[] | null>(null);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<ProductComment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.GET("/v1/products/{id}/comments", { params: { path: { id: product.id } } }).then(({ data }) => setList(data ?? []));
  }, [product.id, user]);

  const send = async () => {
    setBusy(true);
    setError(null);
    const { data, error } = await api.POST("/v1/products/{id}/comments", { params: { path: { id: product.id } }, body: { body, parentId: replyTo?.id ?? null } });
    setBusy(false);
    if (error || !data) return setError(errorMessage(error));
    const next = [...(list ?? []), { ...data, author: { ...data.author, displayName: user?.displayName ?? null, avatarUrl: user?.avatarUrl ?? null } }];
    setList(next);
    onCount(next.filter((c) => !c.deleted).length);
    setBody("");
    setReplyTo(null);
  };
  const del = async (c: ProductComment) => {
    if (!confirm("Delete this?")) return;
    const { error } = await api.DELETE("/v1/product-comments/{id}", { params: { path: { id: c.id } } });
    if (error) return setError(errorMessage(error));
    const next = (list ?? []).map((x) => (x.id === c.id ? { ...x, deleted: true, body: "", canDelete: false } : x));
    setList(next);
    onCount(next.filter((x) => !x.deleted).length);
  };

  const top = (list ?? []).filter((c) => !c.parentId);
  const replies = (id: string) => (list ?? []).filter((c) => c.parentId === id);

  return (
    <Card className="flex flex-col gap-4 p-5">
      <h2 className="font-heading text-lg font-semibold text-heading">Questions {product.commentCount > 0 && <span className="text-muted">({product.commentCount})</span>}</h2>
      {!list ? <Spinner /> : top.length === 0 ? (
        <p className="text-sm text-muted">No questions yet. Ask about fit, fabric or delivery, and the seller will answer here for everyone to see.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {top.map((c) => (
            <div key={c.id} className="flex flex-col gap-3">
              <QuestionRow c={c} onReply={setReplyTo} onDelete={del} onReport={onReport} />
              {replies(c.id).map((r) => <QuestionRow key={r.id} c={r} small onReply={setReplyTo} onDelete={del} onReport={onReport} />)}
            </div>
          ))}
        </div>
      )}
      {user ? (
        <div className="flex flex-col gap-2 border-t border-stroke pt-4">
          {replyTo && (
            <p className="flex items-center justify-between text-xs text-muted">
              <span>Replying to @{replyTo.author.username}</span>
              <button onClick={() => setReplyTo(null)} className="font-semibold hover:text-ink">Cancel</button>
            </p>
          )}
          <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={2}
            placeholder={product.isMine ? "Answer or add an update…" : "Ask the seller a question…"} className={`${inputClass} py-2`} />
          {error && <Alert>{error}</Alert>}
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted">Questions are public. Don&apos;t share phone numbers or bank details.</p>
            <Button size="sm" onClick={send} disabled={busy || !body.trim()}>{busy ? "Sending…" : replyTo ? "Reply" : "Ask"}</Button>
          </div>
        </div>
      ) : (
        <p className="border-t border-stroke pt-4 text-sm"><Link href={`/login?next=/product/${product.id}`} className="font-semibold text-gold-text underline">Sign in</Link> to ask a question.</p>
      )}
    </Card>
  );
}

function QuestionRow({ c, small, onReply, onDelete, onReport }: {
  c: ProductComment;
  small?: boolean;
  onReply: (c: ProductComment) => void;
  onDelete: (c: ProductComment) => void;
  onReport: (t: ReportTarget) => void;
}) {
  const { user } = useSession();
  return (
    <div className={`flex gap-3 ${small ? "pl-11" : ""}`}>
      <Avatar src={c.author.avatarUrl} name={c.author.displayName || c.author.username} size={small ? 28 : 36} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          <Link href={`/u/${c.author.username}`} className="font-semibold text-heading hover:underline">{c.author.displayName || c.author.username}</Link>
          {c.isSeller && <span className="rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold text-on-gold">SELLER</span>}
          <span className="text-xs text-muted">{timeAgo(c.createdAt)}</span>
        </p>
        {c.deleted ? <p className="text-sm text-muted italic">Deleted</p> : <p className="text-sm whitespace-pre-line text-ink">{c.body}</p>}
        {!c.deleted && (
          <div className="mt-1 flex gap-3 text-xs font-semibold text-muted">
            {user && !small && <button onClick={() => onReply(c)} className="hover:text-ink">Reply</button>}
            {c.canDelete && <button onClick={() => onDelete(c)} className="hover:text-error">Delete</button>}
            {user && c.author.username !== user.username && <button onClick={() => onReport({ type: "product_comment", id: c.id, label: "this question" })} className="hover:text-error">Report</button>}
          </div>
        )}
      </div>
    </div>
  );
}
