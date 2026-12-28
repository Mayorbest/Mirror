"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Icon, icons } from "@/components/icons";
import { ReportDialog } from "@/components/report-dialog";
import { NoProducts, ProductGrid, StoreLogo } from "@/components/shop";
import { Alert, EmptyState, Spinner } from "@/components/ui";
import { api, coverGradient, type Store } from "@/lib/api";
import { useSession } from "@/lib/session";
import { VerifiedTick } from "@/components/verified";
import { BackButton } from "@/components/back-button";
import { RatingBadge } from "@/components/reviews";

export default function StorePage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useSession();
  const [s, setS] = useState<Store | null | undefined>(undefined);
  const [reporting, setReporting] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api.GET("/v1/stores/{slug}", { params: { path: { slug } } }).then(({ data }) => setS(data ?? null));
  }, [slug, user]);
  const load = useCallback(async (cursor?: string) => (await api.GET("/v1/stores/{slug}/products", { params: { path: { slug }, query: { cursor } } })).data, [slug]);

  if (s === undefined) return <Spinner />;
  if (s === null) return <EmptyState title="Store not found">It may be paused or the link may be wrong. <Link href="/shop" className="text-gold-text underline">Browse the Shop</Link>.</EmptyState>;

  const share = async () => {
    const url = `${window.location.origin}/s/${s.slug}`;
    try {
      if (navigator.share) await navigator.share({ url, title: `${s.name} on Mirror` });
      else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    } catch { /* share sheet closed */ }
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <BackButton fallback="/shop" />
      <section className="overflow-hidden rounded-card border border-stroke bg-card">
        <div className="h-32 bg-cover bg-center md:h-52" style={s.bannerUrl ? { backgroundImage: `url(${s.bannerUrl})` } : { background: coverGradient(s.slug) }} />
        <div className="flex flex-col gap-4 px-5 pb-5 md:px-6">
          <div className="-mt-10 flex flex-wrap items-end justify-between gap-3">
            <span className="rounded-xl ring-4 ring-card"><StoreLogo s={s} size={88} /></span>
            <div className="flex gap-2">
              <button onClick={share} className="inline-flex min-h-9 items-center gap-2 rounded-full border border-stroke bg-field px-4 text-xs font-bold tracking-wide hover:bg-bg">
                <Icon d={icons.share} size={16} /> {copied ? "LINK COPIED" : "SHARE"}
              </button>
              {s.isMine ? (
                <Link href="/store" className="inline-flex min-h-9 items-center gap-2 rounded-full bg-heading px-4 text-xs font-bold tracking-wide text-bg"><Icon d={icons.settings} size={16} /> MANAGE STORE</Link>
              ) : user ? (
                <button onClick={() => setReporting(true)} aria-label="Report store" className="flex h-9 w-9 items-center justify-center rounded-full border border-stroke bg-field text-muted hover:text-error"><Icon d={icons.shield} size={16} /></button>
              ) : null}
            </div>
          </div>
          <div>
            <h1 className="font-heading text-2xl font-semibold text-heading md:text-3xl">{s.name}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              <Link href={`/u/${s.owner.username}`} className="inline-flex items-center gap-1 hover:underline">by @{s.owner.username}<VerifiedTick kind={s.owner.verified} size={13} /></Link>
              {s.rating && s.rating.count > 0 && <RatingBadge rating={s.rating} size={13} />}
              {s.location && <span className="flex items-center gap-1"><Icon d={icons.pin} size={14} /> {s.location}</span>}
              <span>{s.productCount} {s.productCount === 1 ? "product" : "products"}</span>
            </p>
          </div>
          {s.bio && <p className="whitespace-pre-line text-ink">{s.bio}</p>}
          {(s.deliveryNote || s.returnsNote) && (
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              {s.deliveryNote && <Note icon={icons.truck} title="Delivery" text={s.deliveryNote} />}
              {s.returnsNote && <Note icon={icons.quote} title="Returns and exchanges" text={s.returnsNote} />}
            </div>
          )}
        </div>
      </section>

      {s.isMine && s.status !== "active" && (
        <Alert tone="info">{s.status === "paused" ? "Your store is paused. Only you can see this page." : "Your store is suspended and hidden from everyone."}</Alert>
      )}

      <ProductGrid load={load} showStore={false}
        empty={<NoProducts>{s.isMine ? <Link href="/store/products/new" className="text-gold-text underline">Add your first product</Link> : "This store hasn't listed anything yet."}</NoProducts>} />

      <ReportDialog target={reporting ? { type: "user", id: s.owner.username, label: `the owner of ${s.name}` } : null} onClose={() => setReporting(false)} />
    </div>
  );
}

function Note({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="flex gap-3 rounded-lg bg-bg p-3">
      <Icon d={icon} size={18} className="mt-0.5 shrink-0 text-gold-text" />
      <div><p className="font-semibold text-heading">{title}</p><p className="whitespace-pre-line text-muted">{text}</p></div>
    </div>
  );
}
