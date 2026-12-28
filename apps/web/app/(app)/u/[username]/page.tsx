"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CommunityCard } from "@/components/community-card";
import { asFeed, Feed } from "@/components/feed";
import { ProductGrid } from "@/components/shop";
import { Icon, icons } from "@/components/icons";
import { Lightbox } from "@/components/lightbox";
import { ReportDialog } from "@/components/report-dialog";
import { Avatar, Button, EmptyState, Spinner } from "@/components/ui";
import { api, compact, coverGradient, type Community, type Post, type Profile } from "@/lib/api";
import { useSession } from "@/lib/session";
import { VerifiedTick } from "@/components/verified";
import { BackButton } from "@/components/back-button";

type Tab = "posts" | "store" | "media" | "communities" | "saved";

export default function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { user } = useSession();
  const router = useRouter();
  const [p, setP] = useState<Profile | null | undefined>(undefined);
  // ?tab=saved opens Saved straight away (used by the "View saved posts" link).
  const [tab, setTab] = useState<Tab>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "saved" ? "saved" : "posts");
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [copied, setCopied] = useState(false);

  const reload = useCallback(() => {
    api.GET("/v1/users/{username}", { params: { path: { username } } }).then(async ({ data }) => {
      if (data) return setP(data);
      // "@mayorwears" in a post links here; if no person has that name but a store does, open the store.
      const store = await api.GET("/v1/stores/{slug}", { params: { path: { slug: username } } });
      if (store.data) return router.replace(`/s/${store.data.slug}`);
      setP(null);
    });
  }, [username, router]);
  useEffect(reload, [reload]);

  const follow = async () => {
    if (!user) return router.push("/login");
    if (!p) return;
    const opts = { params: { path: { username } } };
    const { error } = p.isFollowing ? await api.DELETE("/v1/users/{username}/follow", opts) : await api.POST("/v1/users/{username}/follow", opts);
    if (!error) setP({ ...p, isFollowing: !p.isFollowing, followers: p.followers + (p.isFollowing ? -1 : 1) });
  };

  const block = async () => {
    setMenu(false);
    if (!p) return;
    const opts = { params: { path: { username } } };
    if (!p.isBlocked && !confirm(`Block @${username}? You won't see each other's posts or comments.`)) return;
    const { error } = p.isBlocked ? await api.DELETE("/v1/users/{username}/block", opts) : await api.POST("/v1/users/{username}/block", opts);
    if (!error) reload();
  };

  const share = async () => {
    const url = `${window.location.origin}/u/${username}`;
    try {
      if (navigator.share) await navigator.share({ url, title: `@${username} on Mirror` });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // closed
    }
  };

  if (p === undefined) return <Spinner />;
  if (p === null) return <EmptyState title="Profile not found" />;
  const name = p.displayName || p.username;
  const joined = new Date(p.createdAt).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const websiteLabel = p.website?.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const tabs: { key: Tab; label: string; count?: number; icon?: string }[] = [
    { key: "posts", label: "Posts", count: p.posts },
    ...(p.storeSlug ? [{ key: "store" as const, label: "Store" }] : []),
    { key: "media", label: "Media" },
    { key: "communities", label: "Communities", count: p.communities },
    ...(p.isMe ? [{ key: "saved" as const, label: "Saved", icon: icons.bookmark }] : []),
  ];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      {!p.isMe && <BackButton />}
      <section className="overflow-hidden rounded-card border border-stroke bg-card">
        <div className="h-32 bg-cover bg-center md:h-48" style={p.bannerUrl ? { backgroundImage: `url(${p.bannerUrl})` } : { background: coverGradient(p.username) }} />
        <div className="px-5 pb-5 md:px-6">
          <div className="-mt-12 flex flex-wrap items-end justify-between gap-3">
            <span className="rounded-full border-4 border-card bg-card">
              <Avatar src={p.avatarUrl} name={name} size={96} />
            </span>
            <div className="relative flex gap-2">
              <Button variant="outline" size="sm" onClick={share}><Icon d={icons.share} size={14} /> {copied ? "Copied" : "Share"}</Button>
              {p.isMe ? (
                <Button variant="gold" size="sm" onClick={() => router.push("/profile/edit")}><Icon d={icons.edit} size={14} /> EDIT PROFILE</Button>
              ) : (
                <>
                  {!p.isBlocked && <Button size="sm" variant={p.isFollowing ? "outline" : "navy"} onClick={follow}>{p.isFollowing ? "Following" : "Follow"}</Button>}
                  {user && (
                    <>
                      <button aria-label="More options" aria-expanded={menu} onClick={() => setMenu((m) => !m)} className="h-9 w-9 rounded-full border border-stroke text-muted hover:bg-bg">⋯</button>
                      {menu && (
                        <div role="menu" className="absolute top-11 right-0 z-10 w-44 rounded-[10px] border border-stroke bg-field p-1 shadow-lg">
                          <button role="menuitem" onClick={() => { setMenu(false); setReporting(true); }} className="block min-h-10 w-full rounded-md px-3 text-left text-sm hover:bg-bg">Report account</button>
                          <button role="menuitem" onClick={block} className="block min-h-10 w-full rounded-md px-3 text-left text-sm text-error hover:bg-bg">{p.isBlocked ? "Unblock" : "Block"}</button>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-baseline gap-x-3">
            <h1 className="flex items-center gap-2 font-logo text-3xl text-heading italic">{name}<VerifiedTick kind={p.verified} size={22} /></h1>
            {p.pronouns && <span className="text-sm text-muted">{p.pronouns}</span>}
          </div>
          <p className="text-sm text-muted">@{p.username}</p>
          {p.bio && <p className="mt-3 max-w-xl text-[15px] leading-6 whitespace-pre-line">{p.bio}</p>}

          {p.badges.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {p.badges.map((b) => <span key={b} className="rounded-full border border-gold/40 bg-gold-tint px-3 py-1 text-xs font-semibold text-gold-text">{b}</span>)}
            </div>
          )}

          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted">
            {p.location && <li className="flex items-center gap-1.5"><Icon d={icons.pin} size={15} />{p.location}</li>}
            {p.website && (
              <li className="flex items-center gap-1.5"><Icon d={icons.link} size={15} />
                <a href={p.website} target="_blank" rel="noopener noreferrer nofollow" className="text-gold-text hover:underline">{websiteLabel}</a>
              </li>
            )}
            <li className="flex items-center gap-1.5"><Icon d={icons.calendar} size={15} />Joined {joined}</li>
            {p.openForCommissions && <li className="flex items-center gap-1.5 font-semibold text-success"><span className="h-2 w-2 rounded-full bg-success" />Open for commissions</li>}
          </ul>

          {(p.instagram || p.xHandle || p.tiktok) && (
            <div className="mt-3 flex gap-2">
              {p.instagram && <Social href={`https://instagram.com/${p.instagram}`} label={`Instagram @${p.instagram}`} d={icons.instagram} />}
              {p.xHandle && <Social href={`https://x.com/${p.xHandle}`} label={`X @${p.xHandle}`} d={icons.x} />}
              {p.tiktok && <Social href={`https://www.tiktok.com/@${p.tiktok}`} label={`TikTok @${p.tiktok}`} d={icons.tiktok} />}
            </div>
          )}

          {p.currently && (
            <div className="mt-4 rounded-[12px] bg-navy px-4 py-3 text-on-navy">
              <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.16em] text-gold uppercase"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-gold" />Currently</p>
              <p className="mt-1 font-logo text-[15px] italic">{p.currently}</p>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span><b className="font-heading text-base">{compact(p.posts)}</b> <span className="text-muted">posts</span></span>
            <span><b className="font-heading text-base">{compact(p.followers)}</b> <span className="text-muted">followers</span></span>
            <span><b className="font-heading text-base">{compact(p.following)}</b> <span className="text-muted">following</span></span>
            <span><b className="font-heading text-base">{compact(p.communities)}</b> <span className="text-muted">communities</span></span>
          </div>
        </div>
      </section>

      {p.isBlocked ? (
        <EmptyState title="You blocked this account">Unblock to see their posts.</EmptyState>
      ) : (
        <>
          <div role="tablist" className="-mx-4 flex overflow-x-auto border-b border-stroke px-4 md:mx-0 md:px-0">
            {tabs.map((t) => (
              <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
                className={`flex shrink-0 items-center gap-1.5 px-4 py-3 text-sm ${tab === t.key ? "border-b-2 border-gold font-semibold text-heading" : "text-muted"}`}>
                {t.icon ? <Icon d={t.icon} size={15} filled={tab === t.key} /> : null}{t.label}{t.count !== undefined && <span className="ml-1.5 text-xs text-gold-text">{compact(t.count)}</span>}
              </button>
            ))}
          </div>
          {tab === "posts" && <ProfilePosts username={username} />}
          {tab === "store" && p.storeSlug && <ProfileStore slug={p.storeSlug} isMe={p.isMe} />}
          {tab === "media" && <MediaGrid username={username} />}
          {tab === "communities" && <ProfileCommunities username={username} />}
          {tab === "saved" && p.isMe && <Saved />}
        </>
      )}
      <ReportDialog target={reporting ? { type: "user", id: p.username, label: `@${p.username}` } : null} onClose={() => setReporting(false)} />
    </div>
  );
}

function Social({ href, label, d }: { href: string; label: string; d: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" aria-label={label} title={label}
      className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-stroke text-ink hover:border-gold">
      <Icon d={d} size={17} />
    </a>
  );
}

function ProfilePosts({ username }: { username: string }) {
  const load = useCallback(
    async (cursor?: string) => asFeed((await api.GET("/v1/users/{username}/posts", { params: { path: { username }, query: { cursor } } })).data),
    [username],
  );
  return <Feed load={load} empty={<EmptyState title="No posts yet" />} />;
}

function ProfileStore({ slug, isMe }: { slug: string; isMe: boolean }) {
  const load = useCallback(async (cursor?: string) => (await api.GET("/v1/stores/{slug}/products", { params: { path: { slug }, query: { cursor } } })).data, [slug]);
  return (
    <div className="flex flex-col gap-4">
      <Link href={`/s/${slug}`} className="flex items-center justify-between rounded-card border border-stroke bg-card px-4 py-3 text-sm hover:border-gold">
        <span className="flex items-center gap-2 font-semibold text-heading"><Icon d={icons.store} size={18} className="text-gold-text" /> {isMe ? "Manage and view your store" : "Visit the full store"}</span>
        <Icon d={icons.right} size={16} className="text-muted" />
      </Link>
      <ProductGrid load={load} showStore={false} empty={<EmptyState title="No products yet" />} />
    </div>
  );
}

function Saved() {
  const [kind, setKind] = useState<"posts" | "products">("posts");
  const productLoad = useCallback(async (cursor?: string) => (await api.GET("/v1/me/saved-products", { params: { query: { cursor } } })).data, []);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        {(["posts", "products"] as const).map((k) => (
          <button key={k} onClick={() => setKind(k)} className={`rounded-full border px-4 py-1.5 text-sm capitalize ${kind === k ? "border-heading bg-heading text-bg" : "border-stroke bg-field"}`}>{k}</button>
        ))}
      </div>
      {kind === "posts" ? <SavedPosts /> : (
        <ProductGrid load={productLoad} empty={<EmptyState title="No saved products">Tap Save on anything in the Shop to keep it here. Only you can see your saved items.</EmptyState>} />
      )}
    </div>
  );
}

function SavedPosts() {
  const load = useCallback(async (cursor?: string) => asFeed((await api.GET("/v1/me/bookmarks", { params: { query: { cursor } } })).data), []);
  return <Feed load={load} empty={<EmptyState title="Nothing saved yet">Tap the bookmark on any post to keep it here. Only you can see your saved posts.</EmptyState>} />;
}

function MediaGrid({ username }: { username: string }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ images: string[]; i: number } | null>(null);
  useEffect(() => {
    api.GET("/v1/users/{username}/posts", { params: { path: { username }, query: { media: "1" } } }).then(({ data }) => {
      setPosts(data?.items ?? []);
      setCursor(data?.nextCursor ?? null);
    });
  }, [username]);
  const more = async () => {
    if (!cursor) return;
    const { data } = await api.GET("/v1/users/{username}/posts", { params: { path: { username }, query: { media: "1", cursor } } });
    setPosts((p) => [...(p ?? []), ...(data?.items ?? [])]);
    setCursor(data?.nextCursor ?? null);
  };
  if (!posts) return <Spinner />;
  if (posts.length === 0) return <EmptyState title="No photos yet" />;
  return (
    <>
      <div className="grid grid-cols-3 gap-1">
        {posts.map((post) => (
          <button key={post.id} onClick={() => setViewing({ images: post.media, i: 0 })} className="relative aspect-square overflow-hidden rounded-md bg-bg" aria-label="View photos">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={post.media[0]} alt="" loading="lazy" className="h-full w-full object-cover transition hover:scale-105" />
            {post.media.length > 1 && <span className="absolute top-1.5 right-1.5 rounded bg-navy/70 px-1.5 text-[10px] font-bold text-white">{post.media.length}</span>}
          </button>
        ))}
      </div>
      {cursor && <Button variant="outline" onClick={more} className="self-center">Load more</Button>}
      {viewing && <Lightbox images={viewing.images} start={viewing.i} onClose={() => setViewing(null)} />}
    </>
  );
}

function ProfileCommunities({ username }: { username: string }) {
  const [list, setList] = useState<Community[] | null>(null);
  useEffect(() => {
    api.GET("/v1/users/{username}/communities", { params: { path: { username } } }).then(({ data }) => setList(data ?? []));
  }, [username]);
  if (!list) return <Spinner />;
  if (list.length === 0) return <EmptyState title="No communities yet"><Link href="/explore" className="text-gold-text underline">Explore communities</Link></EmptyState>;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {list.map((c) => <CommunityCard key={c.id} community={c} />)}
    </div>
  );
}
