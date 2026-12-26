"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CommunityCard } from "@/components/community-card";
import { Icon, icons } from "@/components/icons";
import { Modal } from "@/components/modal";
import { ExploreTabs } from "@/components/shop";
import { Alert, Button, EmptyState, Field, inputClass, Kicker, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage, type Community, type TagCount } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function ExplorePage() {
  const { user, loading } = useSession();
  const [q, setQ] = useState("");
  const [mine, setMine] = useState<Community[] | null>(null);
  const [recommended, setRecommended] = useState<Community[] | null>(null);
  const [results, setResults] = useState<Community[] | null>(null);
  const [tags, setTags] = useState<TagCount[]>([]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (loading) return;
    api.GET("/v1/communities/recommended").then(({ data }) => setRecommended(data ?? []));
    api.GET("/v1/tags").then(({ data }) => setTags((data ?? []).slice(0, 12)));
    if (user) api.GET("/v1/communities", { params: { query: { mine: "1" } } }).then(({ data }) => setMine(data ?? []));
  }, [user, loading]);

  useEffect(() => {
    if (!q.trim()) return;
    const t = setTimeout(() => {
      api.GET("/v1/communities", { params: { query: { q } } }).then(({ data }) => setResults(data ?? []));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const searching = q.trim() !== "";

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <ExploreTabs />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Kicker>Explore</Kicker>
          <PageTitle>Find your communities</PageTitle>
        </div>
        {user && <Button variant="gold" size="sm" onClick={() => setCreating(true)}><Icon d={icons.plus} size={16} /> NEW COMMUNITY</Button>}
      </div>

      <label className="relative block">
        <span className="sr-only">Search communities</span>
        <Icon d={icons.search} size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" />
        <input value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value.trim()) setResults(null); }} placeholder="Search communities…" className={`${inputClass} rounded-full pl-11`} />
      </label>

      {searching ? (
        <Section title={`Results for “${q.trim()}”`}>
          {!results ? <Spinner /> : results.length === 0 ? <EmptyState title="No communities found">Try another word, or start one yourself.</EmptyState> : <Grid list={results} />}
        </Section>
      ) : (
        <>
          {tags.length > 0 && (
            <div className="chip-row -mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:px-0" aria-label="Trending tags">
              {tags.map((t) => (
                <Link key={t.tag} href={`/t/${t.tag}`} className="shrink-0 rounded-full border border-stroke bg-field px-3 py-1.5 text-sm hover:border-gold">
                  <span className="text-gold-text">#</span>{t.tag} <span className="text-xs text-muted">{t.count}</span>
                </Link>
              ))}
            </div>
          )}
          {user && mine && mine.length > 0 && (
            <Section title="Your communities">
              <Grid list={mine} />
            </Section>
          )}
          <Section title={user ? "Recommended for you" : "Popular communities"}>
            {!recommended ? (
              <Spinner />
            ) : recommended.length === 0 ? (
              <EmptyState title="You've joined them all">Start a new community for your corner of fashion.</EmptyState>
            ) : (
              <Grid list={recommended} />
            )}
          </Section>
        </>
      )}

      {creating && <CreateCommunity onClose={() => setCreating(false)} />}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-heading text-xl font-semibold text-heading">{title}</h2>
      {children}
    </section>
  );
}

function Grid({ list }: { list: Community[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((c) => <CommunityCard key={c.id} community={c} />)}
    </div>
  );
}

function CreateCommunity({ onClose }: { onClose: () => void }) {
  const { user } = useSession();
  const router = useRouter();
  const [form, setForm] = useState({ name: "", description: "", minAge: 13 as 13 | 18, visibility: "public" as "public" | "private" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setError(null);
    setBusy(true);
    const { data, error } = await api.POST("/v1/communities", { body: form });
    setBusy(false);
    if (error || !data) return setError(errorMessage(error));
    router.push(`/c/${data.slug}`);
  };
  return (
    <Modal title="New community" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Field label="NAME"><input className={inputClass} value={form.name} maxLength={50} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="DESCRIPTION"><textarea className={`${inputClass} py-2`} rows={2} maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-xs font-bold tracking-wide">WHO CAN JOIN</legend>
          <label className="flex items-start gap-2 text-sm"><input type="radio" checked={form.visibility === "public"} onChange={() => setForm({ ...form, visibility: "public" })} className="mt-1 accent-navy" /> <span><b>Public.</b> Anyone can join and see posts.</span></label>
          <label className="flex items-start gap-2 text-sm"><input type="radio" checked={form.visibility === "private"} onChange={() => setForm({ ...form, visibility: "private" })} className="mt-1 accent-navy" /> <span><b>Private.</b> People ask to join, and only members see posts.</span></label>
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-xs font-bold tracking-wide">AGE</legend>
          <label className="flex items-center gap-2 text-sm"><input type="radio" checked={form.minAge === 13} onChange={() => setForm({ ...form, minAge: 13 })} className="accent-navy" /> Everyone 13+</label>
          <label className={`flex items-center gap-2 text-sm ${user?.isAdult ? "" : "opacity-50"}`}>
            <input type="radio" disabled={!user?.isAdult} checked={form.minAge === 18} onChange={() => setForm({ ...form, minAge: 18 })} className="accent-navy" /> Adults only (18+). Hidden from teen accounts.
          </label>
        </fieldset>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={create} disabled={busy || form.name.trim().length < 3}>{busy ? "Creating…" : "Create"}</Button>
        </div>
      </div>
    </Modal>
  );
}
