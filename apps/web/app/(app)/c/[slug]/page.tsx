"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CommunityBadges, CommunityIcon, JoinButton } from "@/components/community-card";
import { asFeed, Feed } from "@/components/feed";
import { Icon, icons } from "@/components/icons";
import { Card, EmptyState, Spinner } from "@/components/ui";
import { api, compact, coverGradient, type Community } from "@/lib/api";
import { useSession } from "@/lib/session";
import { BackButton } from "@/components/back-button";

const defaultRules = [
  "Ask in the comments. Mirror has no DMs.",
  "Credit the designer, tailor or photographer.",
  "No counterfeit or copied designs for sale.",
  "Disagree with the look, not the person.",
  "Five strikes and the account is banned. Scams, threats and anything sexual involving a minor mean an instant ban.",
];

export default function CommunityPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useSession();
  const [c, setC] = useState<Community | null | undefined>(undefined);

  useEffect(() => {
    api.GET("/v1/communities/{slug}", { params: { path: { slug } } }).then(({ data }) => setC(data ?? null));
  }, [slug, user]);

  const load = useCallback(
    async (cursor?: string) => asFeed((await api.GET("/v1/communities/{slug}/posts", { params: { path: { slug }, query: { cursor } } })).data),
    [slug],
  );

  if (c === undefined) return <Spinner />;
  if (c === null) return <EmptyState title="Community not found">It may be for adults only, or it doesn&apos;t exist.</EmptyState>;

  const locked = c.visibility === "private" && c.membership !== "member";
  const rules = c.rules ? c.rules.split("\n").map((r) => r.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim()).filter(Boolean) : defaultRules;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <BackButton fallback="/communities" />
      <Card className="overflow-hidden">
        <div className="h-32 bg-cover bg-center md:h-44" style={c.coverUrl ? { backgroundImage: `url(${c.coverUrl})` } : { background: coverGradient(c.slug) }} />
        <div className="-mt-10 flex flex-wrap items-end gap-4 px-5 pb-5 md:px-6">
          <CommunityIcon c={c} size={84} />
          <div className="min-w-0 flex-[1_1_220px]">
            <h1 className="font-heading text-2xl font-semibold text-heading">{c.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted">
              <CommunityBadges c={c} />
              <span>{compact(c.memberCount)} {c.memberCount === 1 ? "member" : "members"}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {c.canModerate && (
              <Link href={`/c/${c.slug}/manage`} className="relative inline-flex min-h-11 items-center gap-2 rounded-full border border-stroke bg-field px-5 text-sm font-bold hover:bg-bg">
                <Icon d={icons.settings} size={16} /> Manage
                {c.pendingCount > 0 && <span className="absolute -top-1 -right-1 rounded-full bg-gold px-1.5 text-[10px] leading-5 font-bold text-on-gold">{c.pendingCount}</span>}
              </Link>
            )}
            <JoinButton community={c} onChange={setC} size="md" />
          </div>
        </div>
      </Card>

      {c.restriction === "mute" && (
        <p className="rounded-[10px] border border-gold/40 bg-gold-tint px-4 py-3 text-sm">The moderators have paused your posting and commenting here.</p>
      )}

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-4">
          {c.canPost && (
            <Link href={`/new?community=${c.slug}`} className="flex min-h-14 items-center gap-3 rounded-card border border-stroke bg-card px-4 text-sm text-muted hover:border-gold">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gold text-on-gold"><Icon d={icons.plus} size={18} /></span>
              Post in {c.name}
            </Link>
          )}
          {c.posting === "moderators" && !c.canModerate && (
            <p className="flex items-center gap-2 text-sm text-muted"><Icon d={icons.megaphone} size={16} /> Announcements only: just the admins post here. You can still comment.</p>
          )}
          {locked ? (
            <EmptyState title="This community is private">
              {c.membership === "pending"
                ? "Your request is waiting for an admin to approve it."
                : user ? "Request to join and you'll see posts once an admin approves you." : <><Link href="/login" className="text-gold-text underline">Sign in</Link> to request to join.</>}
            </EmptyState>
          ) : (
            <Feed load={load} empty={<EmptyState title="No posts yet">Start the conversation.</EmptyState>} />
          )}
        </div>
        <aside className="flex flex-[1_1_260px] flex-col gap-4 md:max-w-xs">
          <Card className="bg-navy p-5 text-on-navy">
            <p className="mb-1 text-[10px] tracking-[0.2em] text-gold">ABOUT</p>
            <p className="text-sm leading-5 text-on-navy-muted">{c.description || "A Mirror community."}</p>
            <ul className="mt-3 flex flex-col gap-1.5 text-xs text-on-navy-muted">
              <li className="flex items-center gap-2"><Icon d={c.visibility === "private" ? icons.lock : icons.explore} size={14} />{c.visibility === "private" ? "Private: approval needed to join" : "Public: anyone can join"}</li>
              <li className="flex items-center gap-2"><Icon d={icons.quote} size={14} />{c.allowQuotes && c.visibility === "public" ? "Posts can be quoted" : "Quoting is off"}</li>
            </ul>
          </Card>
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
