"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Composer } from "@/components/composer";
import { asFeed, Feed } from "@/components/feed";
import { Button, Card, EmptyState, Spinner } from "@/components/ui";
import { api, type Community } from "@/lib/api";
import { useSession } from "@/lib/session";

const rules = [
  "Ask in the comments. Mirror has no DMs.",
  "Credit the designer, tailor or photographer.",
  "No counterfeit or copied designs for sale.",
  "Disagree with the look, not the person.",
  "Five strikes and the account is banned. Scams, threats and anything sexual involving a minor mean an instant ban.",
];

export default function CommunityPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useSession();
  const router = useRouter();
  const [c, setC] = useState<Community | null | undefined>(undefined);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    api.GET("/v1/communities/{slug}", { params: { path: { slug } } }).then(({ data }) => setC(data ?? null));
  }, [slug]);

  const load = useCallback(
    async (cursor?: string) => asFeed((await api.GET("/v1/communities/{slug}/posts", { params: { path: { slug }, query: { cursor } } })).data),
    [slug],
  );

  const toggle = async () => {
    if (!user) return router.push("/login");
    if (!c) return;
    const opts = { params: { path: { slug } } };
    const { error } = c.isMember ? await api.DELETE("/v1/communities/{slug}/membership", opts) : await api.POST("/v1/communities/{slug}/membership", opts);
    if (!error) setC({ ...c, isMember: !c.isMember, memberCount: c.memberCount + (c.isMember ? -1 : 1) });
  };

  if (c === undefined) return <Spinner />;
  if (c === null) return <EmptyState title="Community not found">It may be for adults only, or it doesn&apos;t exist.</EmptyState>;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Card className="overflow-hidden">
        <div className="h-28 bg-navy" />
        <div className="-mt-9 flex flex-wrap items-end gap-4 px-6 pb-5">
          <div className="flex h-[72px] w-[72px] items-center justify-center rounded-full border-4 border-card bg-gold font-heading text-2xl font-semibold text-on-gold">
            {c.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-[1_1_220px]">
            <h1 className="flex items-center gap-2 font-heading text-2xl font-semibold text-heading">
              {c.name}
              {c.minAge === 18 && <span className="rounded bg-navy px-1.5 py-0.5 font-body text-[11px] font-bold text-white">18+</span>}
            </h1>
            <p className="text-sm text-muted">c/{c.slug} · {c.memberCount} members</p>
          </div>
          <Button variant={c.isMember ? "outline" : "navy"} onClick={toggle}>{c.isMember ? "Joined" : "Join"}</Button>
        </div>
      </Card>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-4">
          {user && <Composer community={slug} onPosted={() => setReloadKey((k) => k + 1)} />}
          <Feed load={load} reloadKey={reloadKey} empty={<EmptyState title="No posts yet">Start the conversation.</EmptyState>} />
        </div>
        <aside className="flex flex-[1_1_260px] flex-col gap-4 md:max-w-xs">
          {c.description && (
            <Card className="bg-navy p-5 text-on-navy">
              <p className="mb-1 text-[10px] tracking-[0.2em] text-gold">ABOUT</p>
              <p className="text-sm leading-5 text-on-navy-muted">{c.description}</p>
            </Card>
          )}
          <Card className="p-5">
            <h2 className="mb-3 font-heading font-semibold text-heading">Community rules</h2>
            <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm leading-5">
              {rules.map((r) => <li key={r}>{r}</li>)}
            </ol>
          </Card>
        </aside>
      </div>
    </div>
  );
}
