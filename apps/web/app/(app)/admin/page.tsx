"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Card, EmptyState, Field, inputClass, PageTitle, Spinner } from "@/components/ui";
import { Modal } from "@/components/modal";
import { api, errorMessage, naira, type MoneySummary, timeAgo, uploadImage, type Ad, type AdInput, type AdminCommunity, type AdminStore, type Order, type ProfileSummary, type Report } from "@/lib/api";
import { useSession } from "@/lib/session";
import { VerifiedTick, VERIFIED_LABEL } from "@/components/verified";

export default function AdminPage() {
  const { user, loading } = useSession();
  const router = useRouter();
  const [tab, setTab] = useState<"reports" | "orders" | "money" | "ads" | "communities" | "stores" | "verified">("reports");

  useEffect(() => {
    if (!loading && user?.role !== "admin") router.replace("/home");
  }, [loading, user, router]);
  if (user?.role !== "admin") return <Spinner />;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <PageTitle>Admin</PageTitle>
      <div role="tablist" className="chip-row flex gap-1 overflow-x-auto border-b border-stroke">
        {(["reports", "orders", "money", "ads", "communities", "stores", "verified"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`shrink-0 px-4 py-3 text-sm capitalize ${tab === t ? "border-b-2 border-gold font-medium" : "text-muted"}`}>
            {t}
          </button>
        ))}
      </div>
      {tab === "reports" ? <Reports /> : tab === "orders" ? <Orders /> : tab === "money" ? <Money /> : tab === "ads" ? <Ads /> : tab === "stores" ? <Stores /> : tab === "verified" ? <Verified /> : <Communities />}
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

  const setFounding = async (s: AdminStore, on: boolean) => {
    setMsg(null);
    const { error } = await api.POST("/v1/admin/stores/{slug}/founding", { params: { path: { slug: s.slug } }, body: { on } });
    if (error) return setMsg({ tone: "error", text: errorMessage(error) });
    setMsg({ tone: "success", text: on ? `${s.name} pays 5% for the next 6 months.` : `${s.name} is back on the standard 8%.` });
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
                <p className="text-xs text-muted">@{s.owner} · {s.productCount} live products · opened {timeAgo(s.createdAt)} · <b className={s.status === "suspended" ? "text-error" : ""}>{s.status}</b>{s.foundingUntil ? ` · founding 5% until ${new Date(s.foundingUntil).toLocaleDateString("en-NG", { dateStyle: "medium" })}` : ""}</p>
              </div>
              <Button size="sm" variant={s.foundingUntil ? "outline" : "gold"} onClick={() => setFounding(s, !s.foundingUntil)}>{s.foundingUntil ? "Remove founding rate" : "Founding rate (5%)"}</Button>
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

function Orders() {
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const [list, setList] = useState<Order[] | null>(null);
  const [open, setOpen] = useState<Order | null>(null);
  const load = useCallback((showAll: boolean, query: string) => {
    api.GET("/v1/admin/orders", { params: { query: { status: showAll ? "all" : "disputed", q: query || undefined } } }).then(({ data }) => setList(data ?? []));
  }, []);
  useEffect(() => {
    const t = setTimeout(() => load(all, q.trim()), 250);
    return () => clearTimeout(t);
  }, [all, q, load]);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">Problems buyers reported. The money is on hold until you decide: pay the seller, refund the buyer, or refund part. Both sides see your note.</p>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setAll(false)} className={`rounded-full border px-4 py-1.5 text-sm ${!all ? "border-heading bg-heading text-bg" : "border-stroke bg-field"}`}>Problems</button>
        <button onClick={() => setAll(true)} className={`rounded-full border px-4 py-1.5 text-sm ${all ? "border-heading bg-heading text-bg" : "border-stroke bg-field"}`}>All orders</button>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Order code or @username" className={`${inputClass} h-9 max-w-xs flex-1 rounded-full`} />
      </div>
      {!list ? <Spinner /> : list.length === 0 ? <EmptyState title={all ? "No orders yet" : "No open problems"} /> : (
        <Card className="divide-y divide-stroke">
          {list.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
              <div className="min-w-0 flex-[1_1_240px]">
                <Link href={`/orders/${o.id}`} className="font-heading font-semibold hover:underline">{o.code} · {o.title}</Link>
                <p className="text-xs text-muted">@{o.buyer ?? "deleted"} bought from {o.storeName ?? "a deleted store"} · {naira(o.totalKobo)} · {o.status}</p>
                {o.disputeReason && <p className="mt-1 text-sm text-ink">“{o.disputeReason}”</p>}
              </div>
              {["disputed", "delivered", "shipped", "paid"].includes(o.status) && <Button size="sm" onClick={() => setOpen(o)}>Decide</Button>}
            </div>
          ))}
        </Card>
      )}
      {open && <Resolve o={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(all, q.trim()); }} />}
    </div>
  );
}

function Resolve({ o, onClose, onDone }: { o: Order; onClose: () => void; onDone: () => void }) {
  const [action, setAction] = useState<"release" | "refund" | "partial">("release");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    const { error } = await api.POST("/v1/admin/orders/{id}/resolve", { params: { path: { id: o.id } }, body: { action, note, amountKobo: action === "partial" ? (parseInt(amount || "0", 10) || 0) * 100 : 0 } });
    setBusy(false);
    if (error) return setError(errorMessage(error));
    onDone();
  };
  return (
    <Modal title={`Decide ${o.code}`} onClose={onClose}>
      <div className="flex flex-col gap-3 text-left text-sm">
        <p className="text-muted">{o.title} · paid {naira(o.totalKobo)} · seller would get {naira(o.sellerKobo ?? 0)}</p>
        {([["release", "Pay the seller", "The buyer's complaint doesn't hold up."], ["refund", "Refund the buyer in full", "Wrong, fake, damaged or never delivered."], ["partial", "Refund part", "Minor problem; the seller gets the rest."]] as const).map(([k, t, d]) => (
          <label key={k} className="flex items-start gap-2"><input type="radio" className="mt-1 accent-navy" checked={action === k} onChange={() => setAction(k)} /> <span><b>{t}.</b> <span className="text-muted">{d}</span></span></label>
        ))}
        {action === "partial" && <input className={inputClass} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} placeholder="Amount to refund in ₦" />}
        <textarea className={`${inputClass} py-2`} rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Your decision and why (both sides see this)" />
        {error && <Alert>{error}</Alert>}
        <Button onClick={send} disabled={busy || note.trim().length < 5}>{busy ? "Saving…" : "Confirm decision"}</Button>
      </div>
    </Modal>
  );
}

function Money() {
  const [m, setM] = useState<MoneySummary | null>(null);
  useEffect(() => {
    api.GET("/v1/admin/money").then(({ data }) => setM(data ?? null));
  }, []);
  if (!m) return <Spinner />;
  const tile = (label: string, value: number, note: string, strong = false) => (
    <Card className={`p-4 ${strong ? "border-gold/60 bg-gold-tint" : ""}`}>
      <p className="font-heading text-2xl font-semibold text-heading">{naira(value)}</p>
      <p className="text-sm font-semibold text-ink">{label}</p>
      <p className="text-xs text-muted">{note}</p>
    </Card>
  );
  return (
    <div className="flex flex-col gap-4">
      {m.testMode && <Alert tone="info">Test mode: these are sandbox numbers, not real money.</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        {tile("Keep in the balance", m.mustKeepKobo, `Buyers' money for ${m.openOrders} open orders, plus payouts not sent yet. Never withdraw this.`)}
        {tile("Mirror's earnings", m.earningsKobo, "Mirror's fees on completed orders, minus Flutterwave's charges. All time.", true)}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {tile("Held for open orders", m.heldKobo, "Waiting for delivery or the 48 hours")}
        {tile("Owed to sellers", m.payoutsDueKobo, "Released, transfer not sent yet")}
        {tile("Paid to sellers", m.paidOutKobo, "All time")}
        {tile("Mirror's fees", m.feesKobo, `${m.completedOrders} completed orders`)}
        {tile("Flutterwave's charges", m.gatewayFeesKobo, "Paid by Mirror on every payment")}
        {tile("Refunded to buyers", m.refundedKobo, "All time")}
      </div>
      <Card className="flex flex-col gap-2 p-5 text-sm">
        <h2 className="font-heading text-lg font-semibold text-heading">Withdrawing Mirror&apos;s money</h2>
        <p>Everything buyers pay lands in Mirror&apos;s Flutterwave balance. Part of it belongs to sellers until their orders finish. You can move <b>Mirror&apos;s earnings</b> to Mirror&apos;s bank account from the Flutterwave dashboard, as long as the balance stays above <b>Keep in the balance</b> ({naira(m.mustKeepKobo)}), plus a little extra for refunds.</p>
        <p className="text-muted">Earnings shown here are all time: subtract what you&apos;ve already withdrawn.</p>
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ verified ticks

type Person = ProfileSummary;
const TICKS = [
  { value: "official", label: "Mirror (official account)" },
  { value: "ceo", label: "Founder & CEO" },
  { value: "team", label: "Mirror team" },
  { value: "person", label: "Verified person" },
] as const;

function Verified() {
  const [list, setList] = useState<Person[] | null>(null);
  const [username, setUsername] = useState("");
  const [tick, setTick] = useState<(typeof TICKS)[number]["value"]>("team");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    api.GET("/v1/admin/verified").then(({ data }) => setList(data ?? []));
  }, []);

  const save = async (name: string, verified: string | null) => {
    setError(null);
    setDone(null);
    setBusy(true);
    const { data, error } = await api.PUT("/v1/admin/users/{username}/verified", {
      params: { path: { username: name.trim().replace(/^@/, "") } },
      body: { verified: verified as Person["verified"] },
    });
    setBusy(false);
    if (error || !data) return setError(errorMessage(error));
    setList(data);
    setDone(verified ? `@${name.replace(/^@/, "")} now has the ${VERIFIED_LABEL[verified as keyof typeof VERIFIED_LABEL]} tick.` : `Tick removed from @${name.replace(/^@/, "")}.`);
    if (verified) setUsername("");
  };

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4 p-5">
        <div>
          <h2 className="font-heading text-lg font-semibold text-heading">Give a verified tick</h2>
          <p className="text-sm text-muted">For Mirror&apos;s own account, the CEO and the founding team. Only one account can be the Mirror account and one the CEO.</p>
        </div>
        <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); if (username.trim()) save(username, tick); }}>
          <label className="flex flex-1 flex-col gap-1.5 text-sm">
            <span className="text-xs font-bold tracking-wide">USERNAME</span>
            <input className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="@username" autoCapitalize="none" autoComplete="off" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm sm:w-56">
            <span className="text-xs font-bold tracking-wide">TICK</span>
            <select className={inputClass} value={tick} onChange={(e) => setTick(e.target.value as typeof tick)}>
              {TICKS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
          <Button type="submit" variant="gold" disabled={busy || !username.trim()}>{busy ? "Saving…" : "Give tick"}</Button>
        </form>
        <div className="flex items-center gap-2 text-sm text-muted">Preview: <VerifiedTick kind={tick} size={20} /> {VERIFIED_LABEL[tick]}</div>
        {error && <Alert>{error}</Alert>}
        {done && <Alert tone="success">{done}</Alert>}
      </Card>

      {list === null ? <Spinner /> : list.length === 0 ? (
        <EmptyState title="No ticks yet">Give Mirror&apos;s account its tick first.</EmptyState>
      ) : (
        <Card className="divide-y divide-stroke">
          {list.map((p) => (
            <div key={p.username} className="flex items-center gap-3 px-4 py-3 text-sm">
              <VerifiedTick kind={p.verified} size={22} />
              <Link href={`/u/${p.username}`} className="min-w-0 flex-1 truncate hover:underline">
                <b>{p.displayName || p.username}</b> <span className="text-muted">@{p.username}</span>
              </Link>
              <span className="hidden text-muted sm:inline">{p.verified ? VERIFIED_LABEL[p.verified as keyof typeof VERIFIED_LABEL] : ""}</span>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (confirm(`Remove the tick from @${p.username}?`)) save(p.username, null); }}>Remove</Button>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
