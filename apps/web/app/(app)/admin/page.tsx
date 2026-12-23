"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Card, EmptyState, Field, inputClass, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage, timeAgo, uploadImage, type Ad, type AdInput, type AdminCommunity, type AdminStore, type Report } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function AdminPage() {
  const { user, loading } = useSession();
  const router = useRouter();
  const [tab, setTab] = useState<"reports" | "ads" | "communities" | "stores">("reports");

  useEffect(() => {
    if (!loading && user?.role !== "admin") router.replace("/home");
  }, [loading, user, router]);
  if (user?.role !== "admin") return <Spinner />;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <PageTitle>Admin</PageTitle>
      <div role="tablist" className="flex gap-1 border-b border-stroke">
        {(["reports", "ads", "communities", "stores"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`px-4 py-3 text-sm capitalize ${tab === t ? "border-b-2 border-gold font-medium" : "text-muted"}`}>
            {t}
          </button>
        ))}
      </div>
      {tab === "reports" ? <Reports /> : tab === "ads" ? <Ads /> : tab === "stores" ? <Stores /> : <Communities />}
    </div>
  );
}

// ------------------------------------------------------------------ reports

const reasonLabel: Record<string, string> = {
  minor_safety: "Child safety", threat: "Threat", scam: "Scam", pornography: "Pornography",
  harassment: "Harassment", spam: "Spam", other: "Other",
};

function Reports() {
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [list, setList] = useState<Report[] | null>(null);

  const load = useCallback(() => {
    api.GET("/v1/admin/reports", { params: { query: { status } } }).then(({ data }) => setList(data ?? []));
  }, [status]);
  useEffect(load, [load]);
  const show = (s: "open" | "resolved") => {
    setList(null);
    setStatus(s);
  };

  const resolve = async (r: Report, action: "dismiss" | "remove_and_strike" | "ban") => {
    const prompts = { dismiss: "Dismiss: no rule broken?", remove_and_strike: "Remove it and give the owner a strike?", ban: "Remove it and ban the owner now?" };
    if (!confirm(prompts[action])) return;
    const { error } = await api.POST("/v1/admin/reports/{id}/resolve", { params: { path: { id: r.id } }, body: { action } });
    if (error) return alert(errorMessage(error));
    load();
  };

  const link = (r: Report) => (r.targetType === "post" ? `/p/${r.targetId}` : r.targetType === "product" ? `/product/${r.targetId}` : r.targetType === "user" && r.targetOwner ? `/u/${r.targetOwner}` : null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        <Button size="sm" variant={status === "open" ? "navy" : "outline"} onClick={() => show("open")}>Open</Button>
        <Button size="sm" variant={status === "resolved" ? "navy" : "outline"} onClick={() => show("resolved")}>Resolved</Button>
      </div>
      <p className="text-sm text-muted">Child safety, threats and scams are listed first. Remove + strike bans the account at the 5th strike in 12 months.</p>
      {!list ? <Spinner /> : list.length === 0 ? <EmptyState title="Nothing to review" /> : list.map((r) => (
        <Card key={r.id} className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className={`rounded px-2 py-0.5 text-xs font-bold ${["minor_safety", "threat", "scam"].includes(r.reason) ? "bg-error text-white" : "bg-gold-tint text-gold-text"}`}>
              {reasonLabel[r.reason] ?? r.reason}
            </span>
            <span className="text-muted">{r.targetType} by <b className="text-ink">@{r.targetOwner ?? "unknown"}</b> · reported by @{r.reporter} · {timeAgo(r.createdAt)}</span>
          </div>
          {r.targetPreview && <blockquote className="rounded-lg bg-bg px-4 py-3 text-sm whitespace-pre-line">{r.targetPreview}</blockquote>}
          {r.details && <p className="text-sm"><span className="text-muted">Reporter says:</span> {r.details}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {link(r) && <Link href={link(r)!} className="text-sm text-gold-text hover:underline">Open</Link>}
            {r.status === "open" ? (
              <div className="ml-auto flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => resolve(r, "dismiss")}>Dismiss</Button>
                <Button size="sm" variant="navy" onClick={() => resolve(r, "remove_and_strike")}>Remove + strike</Button>
                <Button size="sm" variant="danger" onClick={() => resolve(r, "ban")}>Ban now</Button>
              </div>
            ) : (
              <span className="ml-auto text-sm text-muted">Resolved: {r.resolution?.replaceAll("_", " ")}</span>
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ ads

const categories = ["fashion", "beauty", "hair", "jewellery", "footwear", "photography", "events", "travel", "lifestyle"] as const;

const toLocal = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const blankAd = (): AdInput => {
  const start = new Date();
  const end = new Date(start.getTime() + 14 * 86400000);
  return { advertiser: "", title: "", body: "", imageUrl: "", linkUrl: "https://", category: "fashion", audience: "all", startsAt: start.toISOString(), endsAt: end.toISOString(), active: true };
};

function Ads() {
  const [list, setList] = useState<Ad[] | null>(null);
  const [editing, setEditing] = useState<{ id?: string; ad: AdInput } | null>(null);

  const load = useCallback(() => {
    api.GET("/v1/admin/ads").then(({ data }) => setList(data ?? []));
  }, []);
  useEffect(load, [load]);

  const [now] = useState(() => Date.now());
  const running = (a: Ad) => a.active && new Date(a.startsAt).getTime() <= now && now < new Date(a.endsAt).getTime();

  return (
    <div className="flex flex-col gap-4">
      {editing ? (
        <AdForm initial={editing.ad} id={editing.id} onDone={() => { setEditing(null); load(); }} onCancel={() => setEditing(null)} />
      ) : (
        <Button variant="gold" className="self-start" onClick={() => setEditing({ ad: blankAd() })}>NEW AD</Button>
      )}
      {!list ? <Spinner /> : list.length === 0 ? <EmptyState title="No ads yet">Create one above. It shows in feeds after every 6 posts.</EmptyState> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-stroke text-xs text-muted">
              <tr><th className="px-4 py-3">Ad</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Dates</th><th className="px-4 py-3 text-right">Views</th><th className="px-4 py-3 text-right">Clicks</th><th className="px-4 py-3 text-right">CTR</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-stroke">
              {list.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3"><b>{a.title}</b><span className="block text-xs text-muted">{a.advertiser} · {a.category}{a.audience === "adults" ? " · adults only" : ""}</span></td>
                  <td className="px-4 py-3">{running(a) ? <span className="text-success">Running</span> : a.active ? "Scheduled / ended" : "Paused"}</td>
                  <td className="px-4 py-3 text-xs text-muted">{new Date(a.startsAt).toLocaleDateString()} – {new Date(a.endsAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-right">{a.impressions}</td>
                  <td className="px-4 py-3 text-right">{a.clicks}</td>
                  <td className="px-4 py-3 text-right">{a.impressions ? ((a.clicks / a.impressions) * 100).toFixed(1) + "%" : "—"}</td>
                  <td className="px-4 py-3 text-right"><button className="text-gold-text hover:underline" onClick={() => setEditing({ id: a.id, ad: a })}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function AdForm({ initial, id, onDone, onCancel }: { initial: AdInput; id?: string; onDone: () => void; onCancel: () => void }) {
  const [a, setA] = useState<AdInput>({
    advertiser: initial.advertiser, title: initial.title, body: initial.body ?? "", imageUrl: initial.imageUrl, linkUrl: initial.linkUrl,
    category: initial.category, audience: initial.audience, startsAt: initial.startsAt, endsAt: initial.endsAt, active: initial.active,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    const res = id ? await api.PUT("/v1/admin/ads/{id}", { params: { path: { id } }, body: a }) : await api.POST("/v1/admin/ads", { body: a });
    setBusy(false);
    if (res.error) return setError(errorMessage(res.error));
    onDone();
  };

  return (
    <Card className="flex flex-col gap-4 p-5">
      <h2 className="font-heading text-lg font-semibold text-heading">{id ? "Edit ad" : "New ad"}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ADVERTISER"><input className={inputClass} maxLength={80} value={a.advertiser} onChange={(e) => setA({ ...a, advertiser: e.target.value })} /></Field>
        <Field label="CATEGORY">
          <select className={inputClass} value={a.category} onChange={(e) => setA({ ...a, category: e.target.value as AdInput["category"] })}>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
      </div>
      <Field label="HEADLINE"><input className={inputClass} maxLength={90} value={a.title} onChange={(e) => setA({ ...a, title: e.target.value })} /></Field>
      <Field label="TEXT (OPTIONAL)"><input className={inputClass} maxLength={200} value={a.body ?? ""} onChange={(e) => setA({ ...a, body: e.target.value })} /></Field>
      <Field label="LINK" hint="Where a click goes. Must start with https://"><input className={inputClass} value={a.linkUrl} onChange={(e) => setA({ ...a, linkUrl: e.target.value })} /></Field>
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {a.imageUrl ? <img src={a.imageUrl} alt="" className="h-20 w-32 rounded-lg object-cover" /> : <div className="flex h-20 w-32 items-center justify-center rounded-lg bg-bg text-xs text-muted">No image</div>}
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try { setA({ ...a, imageUrl: await uploadImage(f) }); } catch (err) { setError(errorMessage(err)); }
        }} />
        <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>Upload image</Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="STARTS"><input type="datetime-local" className={inputClass} value={toLocal(a.startsAt)} onChange={(e) => setA({ ...a, startsAt: new Date(e.target.value).toISOString() })} /></Field>
        <Field label="ENDS"><input type="datetime-local" className={inputClass} value={toLocal(a.endsAt)} onChange={(e) => setA({ ...a, endsAt: new Date(e.target.value).toISOString() })} /></Field>
      </div>
      <fieldset className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2"><input type="radio" checked={a.audience === "all"} onChange={() => setA({ ...a, audience: "all" })} className="accent-navy" /> Everyone (incl. teens)</label>
        <label className="flex items-center gap-2"><input type="radio" checked={a.audience === "adults"} onChange={() => setA({ ...a, audience: "adults" })} className="accent-navy" /> Adults only</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={a.active} onChange={(e) => setA({ ...a, active: e.target.checked })} className="accent-navy" /> Active</label>
      </fieldset>
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save ad"}</Button>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ communities

function Communities() {
  const [list, setList] = useState<AdminCommunity[] | null>(null);
  const [owner, setOwner] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const load = useCallback(() => {
    api.GET("/v1/admin/communities").then(({ data }) => setList(data ?? []));
  }, []);
  useEffect(load, [load]);

  const assign = async (c: AdminCommunity) => {
    const username = (owner[c.slug] ?? "").trim().replace(/^@/, "").toLowerCase();
    if (!username) return;
    if (!confirm(`Make @${username} an owner of ${c.name}? They'll get full control of it.`)) return;
    setMsg(null);
    const { error } = await api.POST("/v1/communities/{slug}/members/{username}", { params: { path: { slug: c.slug, username } }, body: { action: "make_owner" } });
    if (error) return setMsg({ tone: "error", text: errorMessage(error) });
    setMsg({ tone: "success", text: `@${username} is now an owner of ${c.name}.` });
    setOwner((o) => ({ ...o, [c.slug]: "" }));
    load();
  };

  if (!list) return <Spinner />;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">Give each community an owner. Owners can name moderators, approve members and change settings from the community&apos;s <b>Manage</b> page. The person must have a Mirror account.</p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Card className="divide-y divide-stroke">
        {list.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
            <div className="min-w-0 flex-[1_1_220px]">
              <Link href={`/c/${c.slug}`} className="font-heading font-semibold hover:underline">{c.name}</Link>
              <p className="text-xs text-muted">
                {c.memberCount} members · {c.visibility}{c.minAge === 18 ? " · 18+" : ""} · owners: {c.owners.length ? c.owners.map((o) => `@${o}`).join(", ") : <b className="text-error">none</b>}
              </p>
            </div>
            <label className="sr-only" htmlFor={`owner-${c.slug}`}>New owner for {c.name}</label>
            <input id={`owner-${c.slug}`} placeholder="@username" value={owner[c.slug] ?? ""} onChange={(e) => setOwner((o) => ({ ...o, [c.slug]: e.target.value }))}
              className={`${inputClass} min-h-9 w-40 text-sm`} />
            <Button size="sm" onClick={() => assign(c)} disabled={!(owner[c.slug] ?? "").trim()}>Make owner</Button>
            <Link href={`/c/${c.slug}/manage`} className="text-sm text-gold-text hover:underline">Manage</Link>
          </div>
        ))}
      </Card>
    </div>
  );
}

function Stores() {
  const [q, setQ] = useState("");
  const [list, setList] = useState<AdminStore[] | null>(null);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const load = useCallback((query: string) => {
    api.GET("/v1/admin/stores", { params: { query: { q: query || undefined } } }).then(({ data }) => setList(data ?? []));
  }, []);
  useEffect(() => {
    const t = setTimeout(() => load(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q, load]);

  const setStatus = async (s: AdminStore, status: "active" | "suspended") => {
    if (status === "suspended" && !confirm(`Suspend ${s.name}? It will be hidden from everyone and @${s.owner} will be told.`)) return;
    setMsg(null);
    const { error } = await api.POST("/v1/admin/stores/{slug}/status", { params: { path: { slug: s.slug } }, body: { status } });
    if (error) return setMsg({ tone: "error", text: errorMessage(error) });
    setMsg({ tone: "success", text: status === "suspended" ? `${s.name} is suspended.` : `${s.name} is open again.` });
    load(q.trim());
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">Every store on Mirror. Suspending hides the store and all its products; the owner can still see it and is told why. Remove single products from the product page or the Reports tab.</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by store or @owner" className={`${inputClass} rounded-full`} />
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {!list ? <Spinner /> : list.length === 0 ? <EmptyState title="No stores yet" /> : (
        <Card className="divide-y divide-stroke">
          {list.map((s) => (
            <div key={s.slug} className="flex flex-wrap items-center gap-3 px-5 py-4">
              <div className="min-w-0 flex-[1_1_220px]">
                <Link href={`/s/${s.slug}`} className="font-heading font-semibold hover:underline">{s.name}</Link>
                <p className="text-xs text-muted">@{s.owner} · {s.productCount} live products · opened {timeAgo(s.createdAt)} · <b className={s.status === "suspended" ? "text-error" : ""}>{s.status}</b></p>
              </div>
              {s.status === "suspended"
                ? <Button size="sm" variant="outline" onClick={() => setStatus(s, "active")}>Reopen</Button>
                : <Button size="sm" variant="danger" onClick={() => setStatus(s, "suspended")}>Suspend</Button>}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
