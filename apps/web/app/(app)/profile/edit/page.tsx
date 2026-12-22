"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon, icons } from "@/components/icons";
import { Alert, Avatar, Button, Card, Field, inputClass, Kicker, Spinner } from "@/components/ui";
import { api, BADGES, coverGradient, errorMessage, uploadImage, type Badge, type User } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function EditProfilePage() {
  const { user, loading } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/profile/edit");
  }, [user, loading, router]);
  if (!user) return <Spinner />;
  return <EditForm key={user.id} user={user} />;
}

const PRONOUNS = ["", "she/her", "he/him", "they/them"];

function Section({ kicker, title, help, children }: { kicker: string; title: string; help?: string; children: React.ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-stroke px-5 pt-4 pb-3">
        <Kicker>{kicker}</Kicker>
        <h2 className="font-logo text-xl text-heading italic">{title}</h2>
        {help && <p className="mt-0.5 text-xs text-muted">{help}</p>}
      </div>
      <div className="flex flex-col gap-4 p-5">{children}</div>
    </Card>
  );
}

function Counter({ value, max }: { value: string; max: number }) {
  return <span className={value.length > max * 0.9 ? "text-gold-text" : ""}>{value.length} / {max}</span>;
}

function EditForm({ user }: { user: User }) {
  const { setUser } = useSession();
  const router = useRouter();
  const [form, setForm] = useState({
    displayName: user.displayName ?? "",
    bio: user.bio ?? "",
    avatarUrl: user.avatarUrl ?? "",
    bannerUrl: user.bannerUrl ?? "",
    pronouns: user.pronouns ?? "",
    location: user.location ?? "",
    website: (user.website ?? "").replace(/^https:\/\//, ""),
    currently: user.currently ?? "",
    openForCommissions: user.openForCommissions,
    badges: user.badges as Badge[],
    instagram: user.instagram ?? "",
    xHandle: user.xHandle ?? "",
    tiktok: user.tiktok ?? "",
  });
  const [customPronouns, setCustomPronouns] = useState(!PRONOUNS.includes(user.pronouns ?? ""));
  const [status, setStatus] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState<"" | "avatar" | "banner" | "save">("");
  const avatarRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const upload = async (which: "avatar" | "banner", file?: File) => {
    if (!file) return;
    setBusy(which);
    try {
      const url = await uploadImage(file);
      set(which === "avatar" ? "avatarUrl" : "bannerUrl", url);
    } catch (e) {
      setStatus({ tone: "error", text: errorMessage(e) });
    } finally {
      setBusy("");
    }
  };

  const toggleBadge = (b: Badge) =>
    set("badges", form.badges.includes(b) ? form.badges.filter((x) => x !== b) : form.badges.length >= 5 ? form.badges : [...form.badges, b]);

  const save = async () => {
    setBusy("save");
    setStatus(null);
    const { data, error } = await api.PATCH("/v1/me", { body: form });
    setBusy("");
    if (error || !data) return setStatus({ tone: "error", text: errorMessage(error) });
    setUser(data);
    router.push(`/u/${data.username}`);
  };

  const name = form.displayName || user.username;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div className="sticky top-[60px] z-10 -mx-4 flex items-center justify-between gap-3 border-b border-stroke bg-bg/95 px-4 py-3 backdrop-blur md:top-0 md:mx-0 md:rounded-card md:border md:bg-card/95 md:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Link href={`/u/${user.username}`} aria-label="Back to profile" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-stroke hover:bg-bg"><Icon d={icons.left} size={18} /></Link>
          <div className="min-w-0">
            <Kicker>Editing</Kicker>
            <p className="truncate font-logo text-xl text-heading italic">Edit your profile</p>
          </div>
        </div>
        <Button variant="gold" size="sm" onClick={save} disabled={busy !== ""}><Icon d={icons.check} size={14} /> {busy === "save" ? "Saving…" : "SAVE"}</Button>
      </div>

      {status && <Alert tone={status.tone}>{status.text}</Alert>}

      <Section kicker="Visuals" title="Banner & profile photo" help="Banner: a wide photo works best (about 1500 × 500).">
        <div className="relative">
          <button type="button" onClick={() => bannerRef.current?.click()} aria-label="Change banner"
            className="group relative block h-36 w-full overflow-hidden rounded-[12px] bg-cover bg-center md:h-44"
            style={form.bannerUrl ? { backgroundImage: `url(${form.bannerUrl})` } : { background: coverGradient(user.username) }}>
            <span className="absolute inset-0 flex items-center justify-center bg-navy/35 opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
              <span className="flex items-center gap-1.5 rounded-full bg-white/90 px-4 py-2 text-xs font-semibold text-navy"><Icon d={icons.image} size={14} />{busy === "banner" ? "Uploading…" : "Change banner"}</span>
            </span>
          </button>
          <div className="absolute -bottom-9 left-5">
            <div className="relative rounded-full border-4 border-card bg-card">
              <Avatar src={form.avatarUrl || null} name={name} size={84} />
              <button type="button" onClick={() => avatarRef.current?.click()} aria-label="Change photo"
                className="absolute right-0 bottom-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-card bg-gold text-on-gold">
                <Icon d={icons.edit} size={13} />
              </button>
            </div>
          </div>
        </div>
        <div className="mt-8 flex flex-wrap gap-2 text-xs">
          <Button variant="outline" size="sm" onClick={() => bannerRef.current?.click()}>{busy === "banner" ? "Uploading…" : "Change banner"}</Button>
          <Button variant="outline" size="sm" onClick={() => avatarRef.current?.click()}>{busy === "avatar" ? "Uploading…" : "Change photo"}</Button>
          {form.bannerUrl && <Button variant="ghost" size="sm" onClick={() => set("bannerUrl", "")}>Remove banner</Button>}
        </div>
        <input ref={avatarRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => upload("avatar", e.target.files?.[0])} />
        <input ref={bannerRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => upload("banner", e.target.files?.[0])} />
      </Section>

      <Section kicker="Identity" title="Name & bio" help="How people find and remember you.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="DISPLAY NAME" hint={undefined}>
            <input className={inputClass} maxLength={60} value={form.displayName} onChange={(e) => set("displayName", e.target.value)} />
          </Field>
          <Field label="USERNAME" hint="Usernames can't be changed yet.">
            <input className={`${inputClass} text-muted`} value={`@${user.username}`} disabled />
          </Field>
          <Field label="PRONOUNS" hint="Optional.">
            {customPronouns ? (
              <div className="flex gap-2">
                <input className={inputClass} maxLength={30} value={form.pronouns} onChange={(e) => set("pronouns", e.target.value)} placeholder="e.g. she/they" />
                <Button variant="ghost" size="sm" onClick={() => { setCustomPronouns(false); set("pronouns", ""); }}>List</Button>
              </div>
            ) : (
              <select className={inputClass} value={form.pronouns} onChange={(e) => (e.target.value === "custom" ? (setCustomPronouns(true), set("pronouns", "")) : set("pronouns", e.target.value))}>
                <option value="">Don&apos;t show</option>
                {PRONOUNS.slice(1).map((p) => <option key={p} value={p}>{p}</option>)}
                <option value="custom">Custom…</option>
              </select>
            )}
          </Field>
          <Field label="LOCATION">
            <input className={inputClass} maxLength={60} value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Lagos, Nigeria" />
          </Field>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="flex justify-between text-xs font-bold tracking-wide text-ink">BIO <span className="font-normal text-muted"><Counter value={form.bio} max={300} /></span></span>
          <textarea className={`${inputClass} py-2`} rows={3} maxLength={300} value={form.bio} onChange={(e) => set("bio", e.target.value)} placeholder="What you make, wear or love." />
        </label>
        <Field label="WEBSITE">
          <div className="flex overflow-hidden rounded-[10px] border border-stroke bg-field focus-within:border-heading">
            <span className="flex items-center border-r border-stroke bg-bg px-3 text-sm text-muted">https://</span>
            <input className="min-h-12 flex-1 bg-transparent px-3 text-[15px] outline-none" maxLength={190} value={form.website} onChange={(e) => set("website", e.target.value.replace(/^https?:\/\//, ""))} placeholder="yourshop.com" />
          </div>
        </Field>
      </Section>

      <Section kicker="Live status" title="What you're working on" help={'Shows on your profile under "Currently". Keep it fresh.'}>
        <div className="rounded-[12px] bg-navy p-4">
          <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold tracking-[0.16em] text-gold uppercase"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-gold" />Currently</p>
          <input aria-label="Currently" maxLength={120} value={form.currently} onChange={(e) => set("currently", e.target.value)}
            placeholder="Finishing the aso-oke set for Saturday's owambe"
            className="w-full rounded-lg border border-white/15 bg-white/10 px-3 py-2.5 font-logo text-[15px] text-white italic outline-none placeholder:text-white/40 focus:border-gold" />
        </div>
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[10px] border border-stroke px-4 py-3">
          <span>
            <span className="flex items-center gap-2 text-sm font-semibold"><span className="h-2 w-2 rounded-full bg-success" />Open for commissions</span>
            <span className="block text-xs text-muted">Let people know you take custom orders. They can ask in your post comments.</span>
          </span>
          <input type="checkbox" role="switch" checked={form.openForCommissions} onChange={(e) => set("openForCommissions", e.target.checked)} className="peer sr-only" />
          <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full transition peer-focus-visible:ring-2 peer-focus-visible:ring-gold ${form.openForCommissions ? "bg-gold" : "bg-stroke"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${form.openForCommissions ? "left-[22px]" : "left-0.5"}`} />
          </span>
        </label>
      </Section>

      <Section kicker="Badges" title="What defines your style" help={`Pick up to 5. They show under your name. ${form.badges.length}/5 picked.`}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {BADGES.map((b) => {
            const on = form.badges.includes(b);
            const disabled = !on && form.badges.length >= 5;
            return (
              <button key={b} type="button" aria-pressed={on} disabled={disabled} onClick={() => toggleBadge(b)}
                className={`flex min-h-11 items-center gap-2 rounded-[10px] border px-3 text-left text-sm font-semibold transition disabled:opacity-40 ${on ? "border-gold bg-gold-tint text-gold-text" : "border-stroke bg-field text-muted hover:border-heading hover:text-ink"}`}>
                <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? "border-gold bg-gold text-on-gold" : "border-stroke"}`}>{on && <Icon d={icons.check} size={10} />}</span>
                {b}
              </button>
            );
          })}
        </div>
      </Section>

      <Section kicker="Social" title="Where else to find you" help="Just your handle, without the @.">
        {([
          ["instagram", "Instagram", icons.instagram, 30],
          ["xHandle", "X", icons.x, 15],
          ["tiktok", "TikTok", icons.tiktok, 24],
        ] as const).map(([key, label, d, max]) => (
          <label key={key} className="flex items-center gap-2">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] bg-bg text-ink" aria-hidden="true"><Icon d={d} size={18} /></span>
            <span className="sr-only">{label} handle</span>
            <input className={inputClass} maxLength={max + 1} value={form[key]} onChange={(e) => set(key, e.target.value)} placeholder={`${label} handle`} />
          </label>
        ))}
      </Section>

      <Button variant="gold" onClick={save} disabled={busy !== ""} className="self-end">{busy === "save" ? "Saving…" : "SAVE CHANGES"}</Button>
    </div>
  );
}
