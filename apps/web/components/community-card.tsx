"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, compact, coverGradient, errorMessage, type Community } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Icon, icons } from "./icons";

/** Join / Request / Requested / Joined, used on cards and the community page. */
export function JoinButton({ community, onChange, size = "sm" }: { community: Community; onChange: (c: Community) => void; size?: "sm" | "md" }) {
  const { user } = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const c = community;
  if (c.restriction === "ban") return null;
  const label = c.membership === "member" ? "Joined" : c.membership === "pending" ? "Requested" : c.visibility === "private" ? "Request" : "Join";
  const solid = c.membership === "none";

  const click = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) return router.push("/login");
    const opts = { params: { path: { slug: c.slug } } };
    if (c.membership !== "none") {
      const what = c.membership === "pending" ? "Cancel your request?" : `Leave ${c.name}?`;
      if (!confirm(what)) return;
      setBusy(true);
      const { error } = await api.DELETE("/v1/communities/{slug}/membership", opts);
      setBusy(false);
      if (error) return alert(errorMessage(error));
      onChange({ ...c, membership: "none", isMember: false, myRole: null, memberCount: c.memberCount - (c.membership === "member" ? 1 : 0) });
      return;
    }
    setBusy(true);
    const { data, error } = await api.POST("/v1/communities/{slug}/membership", opts);
    setBusy(false);
    if (error || !data) return alert(errorMessage(error));
    onChange(data);
  };

  return (
    <button onClick={click} disabled={busy}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full font-bold tracking-wide transition disabled:opacity-50 ${size === "sm" ? "min-h-9 px-4 text-xs" : "min-h-11 px-5 text-sm"} ${
        solid ? "bg-heading text-bg hover:opacity-90" : "border border-stroke bg-field text-ink hover:bg-bg"}`}>
      {c.membership === "member" && <Icon d={icons.check} size={14} />}
      {label}
    </button>
  );
}

export function CommunityIcon({ c, size = 56 }: { c: Pick<Community, "name" | "slug" | "iconUrl">; size?: number }) {
  return c.iconUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={c.iconUrl} alt="" width={size} height={size} className="shrink-0 rounded-2xl border-4 border-card bg-card object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded-2xl border-4 border-card bg-gold font-heading font-semibold text-on-gold"
      style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {c.name.slice(0, 2).toUpperCase()}
    </span>
  );
}

export function CommunityBadges({ c }: { c: Community }) {
  return (
    <>
      {c.visibility === "private" && (
        <span className="inline-flex items-center gap-1 rounded bg-navy px-1.5 py-0.5 text-[10px] font-bold text-white"><Icon d={icons.lock} size={10} /> PRIVATE</span>
      )}
      {c.minAge === 18 && <span className="rounded bg-navy px-1.5 py-0.5 text-[10px] font-bold text-white">18+</span>}
      {c.posting === "moderators" && (
        <span className="inline-flex items-center gap-1 rounded bg-gold-tint px-1.5 py-0.5 text-[10px] font-bold text-gold-text"><Icon d={icons.megaphone} size={10} /> ANNOUNCEMENTS</span>
      )}
    </>
  );
}

export function CommunityCard({ community, onChange }: { community: Community; onChange?: (c: Community) => void }) {
  const [c, setC] = useState(community);
  const update = (next: Community) => {
    setC(next);
    onChange?.(next);
  };
  return (
    <Link href={`/c/${c.slug}`} className="group flex flex-col overflow-hidden rounded-card border border-stroke bg-card transition hover:border-gold">
      <div className="h-24 bg-cover bg-center" style={c.coverUrl ? { backgroundImage: `url(${c.coverUrl})` } : { background: coverGradient(c.slug) }} />
      <div className="flex flex-1 flex-col px-4 pb-4">
        <div className="-mt-7 flex items-end justify-between gap-2">
          <CommunityIcon c={c} size={56} />
          <JoinButton community={c} onChange={update} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <h3 className="font-heading text-lg font-semibold text-heading group-hover:underline">{c.name}</h3>
          <CommunityBadges c={c} />
        </div>
        {c.description && <p className="mt-1 line-clamp-2 text-sm leading-5 text-muted">{c.description}</p>}
        <p className="mt-auto flex items-center gap-1.5 pt-3 text-xs text-muted">
          <Icon d={icons.communities} size={14} />
          <b className="text-ink">{compact(c.memberCount)}</b> {c.memberCount === 1 ? "member" : "members"}
          {c.canModerate && c.pendingCount > 0 && <span className="ml-auto rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold text-on-gold">{c.pendingCount} requests</span>}
        </p>
      </div>
    </Link>
  );
}
