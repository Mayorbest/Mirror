"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, icons } from "@/components/icons";
import { InstallApp } from "@/components/install-app";
import { Modal } from "@/components/modal";
import { Alert, Avatar, Button, Card, inputClass, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage, type ContentSettings, type User } from "@/lib/api";
import { useSession } from "@/lib/session";
import { ThemePicker } from "@/components/theme";

export default function SettingsPage() {
  const { user, loading } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/settings");
  }, [user, loading, router]);
  if (!user) return <Spinner />;
  return <SettingsForm key={user.id} user={user} />;
}

function SettingsForm({ user }: { user: User }) {
  const { signOut } = useSession();
  const router = useRouter();
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <PageTitle>Settings</PageTitle>
      <Card className="flex items-center gap-4 p-5">
        <Avatar src={user.avatarUrl} name={user.displayName || user.username} size={56} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-heading font-semibold">{user.displayName || user.username}</p>
          <p className="text-sm text-muted">@{user.username}</p>
        </div>
        <Button variant="gold" size="sm" onClick={() => router.push("/profile/edit")}>EDIT PROFILE</Button>
      </Card>

      <Link href="/orders" className="flex items-center gap-4 rounded-card border border-stroke bg-card p-5 hover:border-gold">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold-tint text-gold-text"><Icon d={icons.bag} size={22} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-heading font-semibold text-heading">Your orders</span>
          <span className="block text-sm text-muted">Things you&apos;ve bought, delivery codes and refunds.</span>
        </span>
        <Icon d={icons.right} size={18} className="text-muted" />
      </Link>

      {(user.storeSlug || user.isAdult) && (
        <Link href={user.storeSlug ? "/store" : "/store/new"} className="flex items-center gap-4 rounded-card border border-stroke bg-card p-5 hover:border-gold">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold-tint text-gold-text"><Icon d={icons.store} size={22} /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-heading font-semibold text-heading">{user.storeSlug ? "Your store" : "Open a store"}</span>
            <span className="block text-sm text-muted">{user.storeSlug ? "Add products, edit details, pause or reopen." : "Sell what you make to the Mirror community."}</span>
          </span>
          <Icon d={icons.right} size={18} className="text-muted" />
        </Link>
      )}

      <Card className="flex flex-col gap-3 p-6">
        <h2 className="font-heading text-lg font-semibold text-heading">Get the app</h2>
        <InstallApp />
      </Card>

      <RevealingSetting />

      <Card className="flex flex-col gap-3 p-6">
        <h2 className="font-heading text-lg font-semibold text-heading">Appearance</h2>
        <ThemePicker />
      </Card>

      <Card className="flex flex-col gap-2 p-6 text-sm">
        <h2 className="font-heading text-lg font-semibold text-heading">Account</h2>
        <p><span className="text-muted">Username:</span> @{user.username}</p>
        {user.email && <p><span className="text-muted">Email:</span> {user.email}</p>}
        <p><span className="text-muted">Account type:</span> {user.accountType === "teen" ? "Teen (under 18)" : "Member"}</p>
        <p><span className="text-muted">Strikes in the last 12 months:</span> {user.strikeCount} of 5</p>
        <p className="text-muted">Selling and offering services arrive with stores in the next release.</p>
        <Button variant="outline" className="mt-3 self-start" onClick={async () => { await signOut(); router.push("/"); }}>Sign out</Button>
      </Card>

      <Card className="flex flex-col gap-2 p-6 text-sm">
        <h2 className="font-heading text-lg font-semibold text-heading">About Mirror</h2>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Link href="/terms" className="text-gold-text hover:underline">Terms</Link>
          <Link href="/guidelines" className="text-gold-text hover:underline">Community Guidelines</Link>
          <Link href="/privacy" className="text-gold-text hover:underline">Privacy Policy</Link>
        </div>
      </Card>

      <DeleteAccount username={user.username} />
    </div>
  );
}

function RevealingSetting() {
  const [s, setS] = useState<ContentSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.GET("/v1/me/content").then(({ data }) => data && setS(data));
  }, []);
  if (!s) return null;
  const change = async (on: boolean) => {
    setError(null);
    setS({ ...s, showRevealing: on });
    const { data, error } = await api.PUT("/v1/me/content", { body: { showRevealing: on } });
    if (error || !data) {
      setS(s);
      return setError(errorMessage(error));
    }
    setS(data);
  };
  return (
    <Card className="flex flex-col gap-3 p-6 text-sm">
      <h2 className="font-heading text-lg font-semibold text-heading">Revealing posts</h2>
      {s.canChange ? (
        <label className="flex cursor-pointer items-start gap-3">
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Show posts tagged as revealing content</span>
            <span className="block text-muted">Swimwear, lingerie, sheer outfits and similar, in your feeds and search. {s.ageGroup === "adult" ? "On unless you turn it off." : "Off until you turn it on."}</span>
          </span>
          <input type="checkbox" role="switch" checked={s.showRevealing} onChange={(e) => change(e.target.checked)} className="peer sr-only" />
          <span aria-hidden="true" className="relative mt-0.5 h-7 w-12 shrink-0 rounded-full bg-muted/40 transition peer-checked:bg-gold peer-focus-visible:ring-2 peer-focus-visible:ring-gold after:absolute after:top-1 after:left-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5" />
        </label>
      ) : (
        <p className="text-muted">Posts tagged as revealing content (swimwear, lingerie and similar) stay hidden until you&apos;re 16.</p>
      )}
      {error && <Alert>{error}</Alert>}
    </Card>
  );
}

function DeleteAccount({ username }: { username: string }) {
  const { setUser } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = confirm.trim().replace(/^@/, "").toLowerCase() === username.toLowerCase();

  const remove = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/account", { method: "DELETE", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm }) }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) {
      const body = await res?.json().catch(() => null);
      return setError(body?.message ?? "Couldn't delete your account. Check your connection and try again.");
    }
    setUser(null);
    router.replace("/?deleted=1");
  };

  return (
    <Card className="flex flex-col gap-3 border-error/40 p-6 text-sm">
      <h2 className="font-heading text-lg font-semibold text-error">Delete account</h2>
      <p className="text-muted">Permanently delete your account, profile, posts, photos, comments and saved posts. This can&apos;t be undone.</p>
      <Button variant="danger" className="self-start" onClick={() => setOpen(true)}>Delete account…</Button>
      {open && (
        <Modal title="Delete your account?" onClose={() => { setOpen(false); setConfirm(""); setError(null); }}>
          <div className="flex flex-col gap-4 text-sm">
            <p>This permanently deletes <b>@{username}</b> and everything you&apos;ve posted. Other people&apos;s quotes of your posts will show &ldquo;no longer available&rdquo;. You can&apos;t undo this.</p>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-bold tracking-wide">TYPE YOUR USERNAME TO CONFIRM</span>
              <input className={inputClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={username} autoCapitalize="none" autoComplete="off" />
            </label>
            {error && <Alert>{error}</Alert>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button variant="danger" onClick={remove} disabled={!matches || busy}>{busy ? "Deleting…" : "Delete my account"}</Button>
            </div>
          </div>
        </Modal>
      )}
    </Card>
  );
}
