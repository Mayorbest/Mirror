"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, icons } from "@/components/icons";
import { LogoMark } from "@/components/logo";
import { Avatar, EmptyState, Kicker, PageTitle, Spinner } from "@/components/ui";
import { api, timeAgo, type Notification } from "@/lib/api";
import { useSession } from "@/lib/session";

const filters = [
  { key: "all", label: "All" },
  { key: "comments", label: "Comments" },
  { key: "mentions", label: "Mentions" },
  { key: "quotes", label: "Quotes" },
  { key: "likes", label: "Likes" },
  { key: "follows", label: "Follows" },
  { key: "communities", label: "Communities" },
  { key: "orders", label: "Orders" },
] as const;
type Filter = (typeof filters)[number]["key"];

const kindStyle: Record<string, { icon: string; bg: string }> = {
  like: { icon: icons.heart, bg: "bg-[#e89a9a]" },
  comment: { icon: icons.comment, bg: "bg-[#6b8aa5]" },
  reply: { icon: icons.comment, bg: "bg-[#6b8aa5]" },
  mention: { icon: icons.at, bg: "bg-gold" },
  quote: { icon: icons.quote, bg: "bg-[#8b6b8c]" },
  follow: { icon: icons.follow, bg: "bg-[#8fa886]" },
  join_request: { icon: icons.communities, bg: "bg-navy" },
  join_approved: { icon: icons.check, bg: "bg-[#8fa886]" },
  product_question: { icon: icons.bag, bg: "bg-gold" },
  product_reply: { icon: icons.bag, bg: "bg-gold" },
  product: { icon: icons.bag, bg: "bg-navy" },
  order: { icon: icons.bag, bg: "bg-[#8fa886]" },
  sale: { icon: icons.store, bg: "bg-gold" },
  community: { icon: icons.communities, bg: "bg-navy" },
  strike: { icon: icons.shield, bg: "bg-error" },
  system: { icon: icons.sparkle, bg: "bg-navy" },
};

function linkFor(n: Notification): string | null {
  if (n.kind === "join_request" && n.community) return `/c/${n.community.slug}/manage?tab=requests`;
  if (n.postId) return `/p/${n.postId}`;
  if (n.orderId) return n.kind === "sale" ? `/store/orders/${n.orderId}` : `/orders/${n.orderId}`;
  if (n.productId) return `/product/${n.productId}`;
  if (n.community) return `/c/${n.community.slug}`;
  if (n.actor) return `/u/${n.actor.username}`;
  return null;
}

function section(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const days = (new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000;
  if (days < 1) return "Today";
  if (days < 7) return "This week";
  return "Earlier";
}

export default function ActivityPage() {
  const { user, loading } = useSession();
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [items, setItems] = useState<Notification[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (loading) return;
    if (!user) return router.replace("/login?next=/notifications");
    let cancelled = false;
    api.GET("/v1/notifications", { params: { query: { filter } } }).then(({ data }) => {
      if (cancelled) return;
      setItems(data?.items ?? []);
      if (data) setCounts({ all: data.unread, ...data.unreadByFilter });
      // Opening Activity marks everything read; this visit still shows what was new.
      if (data?.unread) api.POST("/v1/notifications/read");
    });
    return () => {
      cancelled = true;
    };
  }, [user, loading, router, filter]);

  const groups: { title: string; list: Notification[] }[] = [];
  for (const n of items ?? []) {
    const title = section(n.createdAt);
    const g = groups.find((x) => x.title === title);
    if (g) g.list.push(n);
    else groups.push({ title, list: [n] });
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div>
        <Kicker>Activity</Kicker>
        <PageTitle>Notifications</PageTitle>
        <p className="mt-1 text-sm text-muted">Comments, mentions, quotes, likes and what your communities are up to.</p>
      </div>

      <div role="tablist" aria-label="Filter" className="chip-row -mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:px-0">
        {filters.map((f) => (
          <button key={f.key} role="tab" aria-selected={filter === f.key} onClick={() => { setItems(null); setFilter(f.key); }}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${filter === f.key ? "border-heading bg-heading text-bg" : "border-stroke bg-field text-muted hover:text-ink"}`}>
            {f.label}
            {(counts[f.key] ?? 0) > 0 && <span className={`ml-1.5 ${filter === f.key ? "text-gold" : "text-gold-text"}`}>{counts[f.key]}</span>}
          </button>
        ))}
      </div>

      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState title="Nothing here yet">
          {filter === "all" ? "When people comment, mention, quote, like or follow you, it shows up here." : "Nothing of this kind yet."}
        </EmptyState>
      ) : (
        groups.map((g) => (
          <section key={g.title} className="flex flex-col gap-2">
            <h2 className="px-1 text-[11px] font-bold tracking-[0.16em] text-muted uppercase">{g.title}</h2>
            <div className="overflow-hidden rounded-card border border-stroke bg-card">
              {g.list.map((n) => {
                const style = kindStyle[n.kind] ?? kindStyle.system;
                const who = n.actor ? n.actor.displayName || n.actor.username : null;
                const inner = (
                  <div className={`relative flex items-start gap-3 border-b border-stroke px-4 py-3.5 last:border-b-0 ${n.read ? "" : "bg-gold-tint/50"}`}>
                    {!n.read && <span className="absolute inset-y-0 left-0 w-[3px] bg-gold" />}
                    <div className="relative shrink-0">
                      {n.actor ? (
                        <Avatar src={n.actor.avatarUrl} name={who!} size={40} />
                      ) : n.kind === "order" || n.kind === "sale" ? (
                        <span className={`flex h-10 w-10 items-center justify-center rounded-full text-white ${n.kind === "sale" ? "bg-gold" : "bg-navy"}`}><Icon d={n.kind === "sale" ? icons.store : icons.bag} size={18} /></span>
                      ) : (
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-navy text-white"><LogoMark size={16} /></span>
                      )}
                      <span className={`absolute -right-1 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-card text-white ${style.bg}`}>
                        <Icon d={style.icon} size={10} filled={n.kind === "like"} />
                      </span>
                    </div>
                    <p className="min-w-0 flex-1 text-sm leading-5">
                      {n.kind === "sale" && <span className="mr-1.5 rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold tracking-wide text-on-gold">SALE</span>}
                      {n.kind === "order" && <span className="mr-1.5 rounded-full bg-navy px-2 py-0.5 text-[10px] font-bold tracking-wide text-white">YOUR ORDER</span>}
                      {who ? <b>{who}</b> : null} {n.message}
                      {n.community && n.kind !== "join_request" && n.kind !== "join_approved" && !n.message.includes(n.community.name) && (
                        <span className="text-muted"> · {n.community.name}</span>
                      )}
                      <span className="mt-0.5 block text-xs text-muted">{timeAgo(n.createdAt)}</span>
                    </p>
                    {n.kind === "join_request" && <span className="self-center rounded-full bg-heading px-3 py-1 text-[11px] font-bold text-bg">Review</span>}
                    {n.kind === "follow" && <span className="self-center rounded-full border border-stroke px-3 py-1 text-[11px] font-bold">View</span>}
                  </div>
                );
                const href = linkFor(n);
                return href ? <Link key={n.id} href={href} className="block hover:bg-bg">{inner}</Link> : <div key={n.id}>{inner}</div>;
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
