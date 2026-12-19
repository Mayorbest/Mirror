"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Alert, Avatar, Button, Card, Field, inputClass, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage, uploadImage, type User } from "@/lib/api";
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
  const { setUser, signOut } = useSession();
  const router = useRouter();
  const [form, setForm] = useState({
    displayName: user.displayName ?? "",
    bio: user.bio ?? "",
    instagram: user.instagram ?? "",
    avatarUrl: user.avatarUrl ?? "",
  });
  const [status, setStatus] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const save = async () => {
    setBusy(true);
    setStatus(null);
    const { data, error } = await api.PATCH("/v1/me", { body: form });
    setBusy(false);
    if (error || !data) return setStatus({ tone: "error", text: errorMessage(error) });
    setUser(data);
    setStatus({ tone: "success", text: "Saved." });
  };

  const pickAvatar = async (file?: File) => {
    if (!file) return;
    try {
      const url = await uploadImage(file);
      setForm((f) => ({ ...f, avatarUrl: url }));
    } catch (e) {
      setStatus({ tone: "error", text: errorMessage(e) });
    }
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <PageTitle>Settings</PageTitle>
      <Card className="flex flex-col gap-5 p-6">
        <div className="flex items-center gap-4">
          <Avatar src={form.avatarUrl || null} name={form.displayName || user.username} size={72} />
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => pickAvatar(e.target.files?.[0])} />
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>Change photo</Button>
        </div>
        <Field label="DISPLAY NAME"><input className={inputClass} maxLength={60} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></Field>
        <Field label="BIO" hint="Up to 300 characters."><textarea className={`${inputClass} py-2`} rows={3} maxLength={300} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></Field>
        <Field label="INSTAGRAM HANDLE"><input className={inputClass} placeholder="yourhandle" maxLength={31} value={form.instagram} onChange={(e) => setForm({ ...form, instagram: e.target.value })} /></Field>
        {status && <Alert tone={status.tone}>{status.text}</Alert>}
        <Button variant="gold" onClick={save} disabled={busy}>{busy ? "Saving…" : "SAVE"}</Button>
      </Card>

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
    </div>
  );
}
