"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { asFeed, Feed } from "@/components/feed";
import { Icon, icons } from "@/components/icons";
import { PostCard } from "@/components/post-card";
import { Avatar, Button, Card, EmptyState, Spinner } from "@/components/ui";
import { JoinButton } from "@/components/community-card";
import { StoreLogo } from "@/components/shop";
import { api, compact, coverGradient, errorMessage, type Community, type PersonResult, type SearchResult, type Store, type TagCount } from "@/lib/api";
import { useSession } from "@/lib/session";
import { VerifiedTick } from "@/components/verified";

const TABS = [
  { key: "top", label: "Top" },
  { key: "posts", label: "Posts" },
  { key: "people", label: "People" },
  { key: "topics", label: "Topics" },
  { key: "communities", label: "Communities" },
  { key: "stores", label: "Stores" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default function SearchPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Search />
    </Suspense>
  );
}

function Search() {
  const params = useSearchParams();
  const router = useRouter();
  const urlQ = params.get("q") ?? "";
  const tab = (TABS.some((t) => t.key === params.get("type")) ? params.get("type") : "top") as Tab;
  const [text, setText] = useState(urlQ);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep the address bar in step with the box (after a short pause), so Back and shared links work.
  useEffect(() => {
    if (text.trim() === urlQ) return;
    const t = setTimeout(() => {
      const next = new URLSearchParams({ q: text.trim() });
      if (tab !== "top") next.set("type", tab);
      router.replace(`/search?${next}`, { scroll: false });
    }, 350);
    return () => clearTimeout(t);
  }, [text, urlQ, tab, router]);

  useEffect(() => {
    if (!urlQ) inputRef.current?.focus();
  }, [urlQ]);

  const go = (t: Tab) => {
    const next = new URLSearchParams({ q: text.trim() });
    if (t !== "top") next.set("type", t);
    router.replace(`/search?${next}`, { scroll: false });
  };

  const q = urlQ.replace(/^[@\s]+/, "");
  const ready = q.replace(/^#/, "").length >= 2;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="sticky top-[64px] z-10 -mx-4 flex flex-col gap-3 bg-bg px-4 pt-1 pb-3 md:top-0 md:mx-0 md:px-0 md:pt-0">
        <label className="flex min-h-12 items-center gap-2.5 rounded-full border-2 border-gold bg-card px-4">
          <Icon d={icons.search} size={20} className="text-muted" />
          <span className="sr-only">Search Mirror</span>
          <input
            ref={inputRef}
            type="text"
            inputMode="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search people, posts, #topics…"
            enterKeyHint="search"
            autoCapitalize="none"
            maxLength={60}
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none"
          />
          {text && (
            <button type="button" aria-label="Clear search" onClick={() => { setText(""); inputRef.current?.focus(); }}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-stroke text-heading">
              <Icon d={icons.close} size={14} />
            </button>
          )}
        </label>
        <div role="tablist" aria-label="Search results" className="chip-row flex gap-2 overflow-x-auto">
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => go(t.key)}
              className={`min-h-9 shrink-0 rounded-full px-4 text-sm ${tab === t.key ? "bg-navy font-bold text-white" : "border border-stroke bg-card"}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {!ready ? (
        <EmptyState title="Find people, posts, communities and stores">Type at least 2 letters. Start with # to search topics, like <b>#asoebi</b>.</EmptyState>
      ) : tab === "posts" ? (
        <PostResults q={q} />
      ) : (
        <Results key={`${tab}:${q}`} q={q} tab={tab} onMore={go} />
      )}
    </div>
  );
}

function PostResults({ q }: { q: string }) {
  const load = useCallback(
    async (cursor?: string) => asFeed((await api.GET("/v1/search", { params: { query: { q, type: "posts", cursor } } })).data?.posts),
    [q],
  );
  return <Feed load={load} empty={<EmptyState title="No posts found">Try a different word or a #topic.</EmptyState>} />;
}

function Results({ q, tab, onMore }: { q: string; tab: Exclude<Tab, "posts">; onMore: (t: Tab) => void }) {
  const [data, setData] = useState<SearchResult | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.GET("/v1/search", { params: { query: { q, type: tab } } })
      .then(({ data, error, response }) => {
        if (cancelled) return;
        if (data) return setData(data);
        if (response.status === 404 && process.env.NODE_ENV !== "production") {
          return setFailed("The API doesn't know search yet. Stop it and start it again (pnpm api) so it runs the new code.");
        }
        setFailed(response.status >= 500 ? `${errorMessage(error)} (server error ${response.status})` : errorMessage(error));
      })
      .catch(() => !cancelled && setFailed("Can't reach Mirror. Check your connection and try again."));
    return () => { cancelled = true; };
  }, [q, tab]);

  if (failed) return <EmptyState title="Couldn't search">{failed}</EmptyState>;
  if (!data) return <Spinner />;

  if (tab === "people") {
    return data.people.length ? <People people={data.people} /> : <EmptyState title="No people found">Try their username or name.</EmptyState>;
  }
  if (tab === "topics") {
    return data.topics.length ? <Topics topics={data.topics} /> : <EmptyState title="No topics found">Topics come from #tags on posts.</EmptyState>;
  }
  if (tab === "communities") {
    return data.communities.length ? <Communities list={data.communities} /> : <EmptyState title="No communities found">Try another word, or start one from Explore.</EmptyState>;
  }
  if (tab === "stores") {
    return data.stores.length ? <Stores list={data.stores} /> : <EmptyState title="No stores found">Try the store&apos;s name or its town.</EmptyState>;
  }

  const nothing = !data.people.length && !data.topics.length && !data.communities.length && !data.stores.length && !data.posts.items.length;
  if (nothing) return <EmptyState title={`Nothing found for "${q}"`}>Try a different word or a #topic.</EmptyState>;
  return (
    <div className="flex flex-col gap-6">
      {data.people.length > 0 && (
        <Section title="People" onMore={() => onMore("people")}><People people={data.people} /></Section>
      )}
      {data.communities.length > 0 && (
        <Section title="Communities" onMore={() => onMore("communities")}><Communities list={data.communities} /></Section>
      )}
      {data.stores.length > 0 && (
        <Section title="Stores" onMore={() => onMore("stores")}><Stores list={data.stores} /></Section>
      )}
      {data.topics.length > 0 && (
        <Section title="Topics" onMore={() => onMore("topics")}><Topics topics={data.topics} /></Section>
      )}
      {data.posts.items.length > 0 && (
        <Section title="Posts" onMore={() => onMore("posts")}>
          <div className="flex flex-col gap-4">
            {data.posts.items.map((p) => <PostCard key={p.id} post={p} />)}
          </div>
        </Section>
      )}
    </div>
  );
}

function Section({ title, onMore, children }: { title: string; onMore: () => void; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[11px] font-bold tracking-[0.2em] text-gold-text uppercase">{title}</h2>
        <button onClick={onMore} className="text-sm font-medium text-gold-text hover:underline">See all</button>
      </div>
      {children}
    </section>
  );
}

function People({ people }: { people: PersonResult[] }) {
  return (
    <Card className="divide-y divide-stroke">
      {people.map((p) => <PersonRow key={p.username} person={p} />)}
    </Card>
  );
}

function PersonRow({ person }: { person: PersonResult }) {
  const { user } = useSession();
  const router = useRouter();
  const [following, setFollowing] = useState(person.isFollowing);
  const name = person.displayName || person.username;
  const toggle = async () => {
    if (!user) return router.push("/login");
    const next = !following;
    setFollowing(next);
    const opts = { params: { path: { username: person.username } } };
    const { error } = next ? await api.POST("/v1/users/{username}/follow", opts) : await api.DELETE("/v1/users/{username}/follow", opts);
    if (error) setFollowing(!next);
  };
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Link href={`/u/${person.username}`} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar src={person.avatarUrl} name={name} />
        <span className="min-w-0">
          <span className="flex items-center gap-1 font-heading font-semibold"><span className="truncate">{name}</span><VerifiedTick kind={person.verified} size={14} /></span>
          <span className="block truncate text-xs text-muted">@{person.username}{person.bio ? ` · ${person.bio}` : ""}</span>
        </span>
      </Link>
      {!person.isMe && (
        <Button size="sm" variant={following ? "outline" : "navy"} onClick={toggle}>{following ? "Following" : "Follow"}</Button>
      )}
    </div>
  );
}

function Topics({ topics }: { topics: TagCount[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {topics.map((t) => (
        <Link key={t.tag} href={`/t/${t.tag}`} className="flex min-h-9 items-center gap-1.5 rounded-full border border-stroke bg-card px-3.5 text-sm hover:border-gold">
          <Icon d={icons.hash} size={14} className="text-gold-text" />{t.tag}
          <span className="text-muted">· {compact(t.count)} {t.count === 1 ? "post" : "posts"}</span>
        </Link>
      ))}
    </div>
  );
}

function Communities({ list }: { list: Community[] }) {
  const [items, setItems] = useState(list);
  return (
    <Card className="divide-y divide-stroke">
      {items.map((c) => (
        <div key={c.slug} className="flex items-center gap-3 px-4 py-3">
          <Link href={`/c/${c.slug}`} className="flex min-w-0 flex-1 items-center gap-3">
            {c.iconUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.iconUrl} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
            ) : (
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-heading font-semibold text-white" style={{ background: coverGradient(c.slug) }}>
                {c.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="min-w-0">
              <span className="flex items-center gap-1 truncate font-heading font-semibold">
                {c.name}{c.visibility === "private" && <Icon d={icons.lock} size={12} className="shrink-0 text-muted" />}
              </span>
              <span className="block truncate text-xs text-muted">{compact(c.memberCount)} {c.memberCount === 1 ? "member" : "members"}{c.description ? ` · ${c.description}` : ""}</span>
            </span>
          </Link>
          <JoinButton community={c} onChange={(n) => setItems((all) => all.map((x) => (x.slug === n.slug ? n : x)))} />
        </div>
      ))}
    </Card>
  );
}

function Stores({ list }: { list: Store[] }) {
  return (
    <Card className="divide-y divide-stroke">
      {list.map((s) => (
        <Link key={s.slug} href={`/s/${s.slug}`} className="flex items-center gap-3 px-4 py-3 hover:bg-bg">
          <StoreLogo s={s} size={40} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-heading font-semibold">{s.name}</span>
            <span className="block truncate text-xs text-muted">
              {[s.location, `${s.productCount} ${s.productCount === 1 ? "item" : "items"}`, `@${s.owner.username}`].filter(Boolean).join(" · ")}
            </span>
          </span>
          <Icon d={icons.right} size={18} className="text-muted" />
        </Link>
      ))}
    </Card>
  );
}
