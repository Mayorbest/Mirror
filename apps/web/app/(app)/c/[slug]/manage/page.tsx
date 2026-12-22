"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { CommunityIcon } from "@/components/community-card";
import { Icon, icons } from "@/components/icons";
import { Alert, Avatar, Button, Card, EmptyState, Field, inputClass, Kicker, PageTitle, Spinner } from "@/components/ui";
import { api, coverGradient, errorMessage, timeAgo, uploadImage, type Community, type Member } from "@/lib/api";
import { useSession } from "@/lib/session";

type Tab = "settings" | "requests" | "members" | "restricted";
type Action = "approve" | "decline" | "remove" | "mute" | "unmute" | "ban" | "unban" | "make_moderator" | "make_member" | "make_owner";

function Manage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading } = useSession();
  const [c, setC] = useState<Community | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "settings");

  useEffect(() => {
    if (loading) return;
    if (!user) return router.replace(`/login?next=/c/${slug}/manage`);
    api.GET("/v1/communities/{slug}", { params: { path: { slug } } }).then(({ data }) => setC(data ?? null));
  }, [slug, user, loading, router]);

  if (c === undefined) return <Spinner />;
  if (!c || !c.canModerate) return <EmptyState title="Admins only">Only this community&apos;s owners and moderators can manage it.</EmptyState>;

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: "settings", label: "Settings" },
    { key: "requests", label: "Requests", count: c.pendingCount },
    { key: "members", label: "Members" },
    { key: "restricted", label: "Muted & banned" },
  ];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div className="flex items-center gap-3">
        <Link href={`/c/${c.slug}`} aria-label="Back to community" className="flex h-10 w-10 items-center justify-center rounded-full border border-stroke hover:bg-bg"><Icon d={icons.left} size={18} /></Link>
        <div>
          <Kicker>Manage</Kicker>
          <PageTitle>{c.name}</PageTitle>
        </div>
      </div>
      <div role="tablist" className="-mx-4 flex gap-1 overflow-x-auto border-b border-stroke px-4 md:mx-0 md:px-0">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`shrink-0 px-4 py-3 text-sm ${tab === t.key ? "border-b-2 border-gold font-semibold text-heading" : "text-muted"}`}>
            {t.label}{t.count ? <span className="ml-1.5 rounded-full bg-gold px-1.5 text-[10px] font-bold text-on-gold">{t.count}</span> : null}
          </button>
        ))}
      </div>
      {tab === "settings" && <Settings c={c} onSaved={setC} />}
      {tab === "requests" && <People c={c} status="pending" onChanged={(n) => setC({ ...c, pendingCount: Math.max(0, c.pendingCount - n) })} />}
      {tab === "members" && <People c={c} status="active" />}
      {tab === "restricted" && <People c={c} status="restricted" />}
    </div>
  );
}

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[10px] border border-stroke px-4 py-3">
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full transition peer-focus-visible:ring-2 peer-focus-visible:ring-gold ${on ? "bg-gold" : "bg-stroke"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </label>
  );
}

function Settings({ c, onSaved }: { c: Community; onSaved: (c: Community) => void }) {
  const [form, setForm] = useState({
    description: c.description ?? "",
    rules: c.rules ?? "",
    iconUrl: c.iconUrl ?? "",
    coverUrl: c.coverUrl ?? "",
    visibility: c.visibility,
    posting: c.posting,
    allowQuotes: c.allowQuotes,
  });
  const [status, setStatus] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState<"" | "icon" | "cover" | "save">("");
  const iconRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);

  const upload = async (which: "icon" | "cover", file?: File) => {
    if (!file) return;
    setBusy(which);
    try {
      const url = await uploadImage(file);
      setForm((f) => ({ ...f, [which === "icon" ? "iconUrl" : "coverUrl"]: url }));
    } catch (e) {
      setStatus({ tone: "error", text: errorMessage(e) });
    } finally {
      setBusy("");
    }
  };
  const save = async () => {
    if (form.visibility === "public" && c.visibility === "private" && c.pendingCount > 0 &&
      !confirm(`Making it public lets the ${c.pendingCount} people waiting in straight away. Continue?`)) return;
    setBusy("save");
    setStatus(null);
    const { data, error } = await api.PATCH("/v1/communities/{slug}", { params: { path: { slug: c.slug } }, body: form });
    setBusy("");
    if (error || !data) return setStatus({ tone: "error", text: errorMessage(error) });
    onSaved(data);
    setStatus({ tone: "success", text: "Saved." });
  };

  return (
    <div className="flex flex-col gap-5">
      <Card className="overflow-hidden">
        <div className="relative h-32 bg-cover bg-center" style={form.coverUrl ? { backgroundImage: `url(${form.coverUrl})` } : { background: coverGradient(c.slug) }}>
          <button onClick={() => coverRef.current?.click()} className="absolute right-3 bottom-3 flex min-h-9 items-center gap-1.5 rounded-full bg-white/90 px-3 text-xs font-semibold text-navy">
            <Icon d={icons.image} size={14} /> {busy === "cover" ? "Uploading…" : "Change cover"}
          </button>
        </div>
        <div className="-mt-8 flex items-end gap-3 px-5 pb-5">
          <CommunityIcon c={{ ...c, iconUrl: form.iconUrl || null }} size={72} />
          <Button variant="outline" size="sm" onClick={() => iconRef.current?.click()}>{busy === "icon" ? "Uploading…" : "Change icon"}</Button>
          {(form.iconUrl || form.coverUrl) && (
            <button className="ml-auto text-xs text-muted hover:text-error" onClick={() => setForm({ ...form, iconUrl: "", coverUrl: "" })}>Remove images</button>
          )}
        </div>
        <input ref={iconRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => upload("icon", e.target.files?.[0])} />
        <input ref={coverRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => upload("cover", e.target.files?.[0])} />
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <Field label="DESCRIPTION" hint={`${form.description.length}/500`}>
          <textarea className={`${inputClass} py-2`} rows={3} maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <Field label="RULES" hint="One rule per line. Leave empty to use Mirror's standard rules.">
          <textarea className={`${inputClass} py-2`} rows={5} maxLength={2000} value={form.rules} onChange={(e) => setForm({ ...form, rules: e.target.value })} placeholder={"Credit the designer.\nNo selling fakes."} />
        </Field>
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <h2 className="font-heading text-lg font-semibold text-heading">Who can join</h2>
        {(["public", "private"] as const).map((v) => (
          <label key={v} className="flex items-start gap-3 rounded-[10px] border border-stroke px-4 py-3 text-sm">
            <input type="radio" checked={form.visibility === v} onChange={() => setForm({ ...form, visibility: v })} className="mt-1 accent-navy" />
            <span>{v === "public" ? <><b>Public.</b> Anyone can join and see posts.</> : <><b>Private.</b> People ask to join; you approve them. Only members see posts.</>}</span>
          </label>
        ))}
        <h2 className="mt-3 font-heading text-lg font-semibold text-heading">Who can post</h2>
        {(["members", "moderators"] as const).map((v) => (
          <label key={v} className="flex items-start gap-3 rounded-[10px] border border-stroke px-4 py-3 text-sm">
            <input type="radio" checked={form.posting === v} onChange={() => setForm({ ...form, posting: v })} className="mt-1 accent-navy" />
            <span>{v === "members" ? <><b>All members.</b> Anyone in the community can post.</> : <><b>Admins only (announcements).</b> Members can read and comment, but only owners and moderators post.</>}</span>
          </label>
        ))}
        <div className="mt-3">
          <Toggle on={form.allowQuotes} onChange={(v) => setForm({ ...form, allowQuotes: v })} label="Allow quotes"
            hint={form.visibility === "private" ? "Private communities can't be quoted anyway." : "People can quote and repost this community's posts."} />
        </div>
      </Card>

      {status && <Alert tone={status.tone}>{status.text}</Alert>}
      <Button variant="gold" onClick={save} disabled={busy !== ""} className="self-end">{busy === "save" ? "Saving…" : "SAVE CHANGES"}</Button>
      <p className="text-xs text-muted">To remove a single post, open it and choose <b>Remove post</b> from its ⋯ menu. To turn comments off on a post, choose <b>Turn comments off</b>.</p>
    </div>
  );
}

function People({ c, status, onChanged }: { c: Community; status: "active" | "pending" | "restricted"; onChanged?: (n: number) => void }) {
  const { user } = useSession();
  const [q, setQ] = useState("");
  const [list, setList] = useState<Member[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const isOwner = c.myRole === "owner" || user?.role === "admin";

  const load = useCallback(() => {
    api.GET("/v1/communities/{slug}/members", { params: { path: { slug: c.slug }, query: { status, q: q || undefined } } }).then(({ data }) => setList(data ?? []));
  }, [c.slug, status, q]);
  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const act = async (m: Member, action: Action) => {
    setOpenMenu(null);
    const confirmText: Partial<Record<Action, string>> = {
      remove: `Remove @${m.username} from ${c.name}? They can join again.`,
      ban: `Ban @${m.username}? They'll be removed and can't rejoin.`,
      mute: `Mute @${m.username}? They can read but not post or comment here.`,
      make_moderator: `Make @${m.username} a moderator? They'll be able to remove posts and manage members.`,
      make_owner: `Make @${m.username} an owner? Owners have full control.`,
    };
    if (confirmText[action] && !confirm(confirmText[action])) return;
    setError(null);
    const { error } = await api.POST("/v1/communities/{slug}/members/{username}", { params: { path: { slug: c.slug, username: m.username } }, body: { action } });
    if (error) return setError(errorMessage(error));
    if (action === "approve" || action === "decline") onChanged?.(1);
    load();
  };

  const actionsFor = (m: Member): { action: Action; label: string; danger?: boolean }[] => {
    if (status === "pending") return [{ action: "approve", label: "Approve" }, { action: "decline", label: "Decline", danger: true }];
    if (status === "restricted") return m.restriction === "ban" ? [{ action: "unban", label: "Unban" }] : [{ action: "unmute", label: "Unmute" }];
    if (m.username === user?.username || (m.role === "owner" && user?.role !== "admin")) return [];
    if (m.role === "moderator" && !isOwner) return [];
    const list: { action: Action; label: string; danger?: boolean }[] = [];
    if (isOwner) {
      if (m.role === "member") list.push({ action: "make_moderator", label: "Make moderator" });
      if (m.role === "moderator") list.push({ action: "make_member", label: "Make regular member" });
      if (user?.role === "admin" && m.role !== "owner") list.push({ action: "make_owner", label: "Make owner" });
    }
    list.push(m.restriction === "mute" ? { action: "unmute", label: "Unmute" } : { action: "mute", label: "Mute" });
    list.push({ action: "remove", label: "Remove", danger: true }, { action: "ban", label: "Ban", danger: true });
    return list;
  };

  return (
    <div className="flex flex-col gap-3">
      {status !== "pending" && (
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by username" aria-label="Search members" className={inputClass} />
      )}
      {status === "pending" && c.visibility === "public" && <Alert tone="info">This community is public, so people join without asking.</Alert>}
      {error && <Alert>{error}</Alert>}
      {!list ? (
        <Spinner />
      ) : list.length === 0 ? (
        <EmptyState title={status === "pending" ? "No requests waiting" : status === "restricted" ? "Nobody is muted or banned" : "No members found"} />
      ) : (
        <Card className="divide-y divide-stroke">
          {list.map((m) => (
            <div key={m.username} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Link href={`/u/${m.username}`}><Avatar src={m.avatarUrl} name={m.displayName || m.username} size={40} /></Link>
              <div className="min-w-0 flex-[1_1_160px]">
                <Link href={`/u/${m.username}`} className="block truncate text-sm font-semibold hover:underline">{m.displayName || m.username}</Link>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  @{m.username}
                  {m.role !== "member" && <span className="rounded bg-navy px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">{m.role}</span>}
                  {m.restriction && <span className="rounded bg-error/10 px-1.5 py-0.5 text-[10px] font-bold text-error uppercase">{m.restriction === "ban" ? "banned" : "muted"}</span>}
                  <span>· {status === "pending" ? "asked" : status === "restricted" ? "since" : "joined"} {timeAgo(m.joinedAt)}</span>
                </p>
              </div>
              {status === "active" ? (
                actionsFor(m).length > 0 && (
                  <div className="relative">
                    <Button size="sm" variant="outline" aria-expanded={openMenu === m.username} onClick={() => setOpenMenu(openMenu === m.username ? null : m.username)}>Manage ▾</Button>
                    {openMenu === m.username && (
                      <div role="menu" className="absolute right-0 z-10 mt-1 w-52 rounded-[10px] border border-stroke bg-field p-1 shadow-lg">
                        {actionsFor(m).map((a) => (
                          <button key={a.action} role="menuitem" onClick={() => act(m, a.action)}
                            className={`block min-h-10 w-full rounded-md px-3 text-left text-sm hover:bg-bg ${a.danger ? "text-error" : ""}`}>{a.label}</button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {actionsFor(m).map((a) => (
                    <Button key={a.action} size="sm" variant={a.action === "approve" ? "navy" : a.danger ? "danger" : "outline"} onClick={() => act(m, a.action)}>{a.label}</Button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

export default function ManageCommunityPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Manage />
    </Suspense>
  );
}
