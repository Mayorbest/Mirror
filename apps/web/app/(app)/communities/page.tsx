"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert, Button, Card, Field, inputClass, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage, type Community } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function CommunitiesPage() {
  const { user } = useSession();
  const router = useRouter();
  const [list, setList] = useState<Community[] | null>(null);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", minAge: 13 as 13 | 18 });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .GET("/v1/communities", { params: { query: { q: q || undefined } } })
        .then(({ data }) => setList(data ?? []))
        .catch(() => setList([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const create = async () => {
    setError(null);
    const { data, error } = await api.POST("/v1/communities", { body: form });
    if (error || !data) return setError(errorMessage(error));
    router.push(`/c/${data.slug}`);
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle>Communities</PageTitle>
        {user && !creating && <Button variant="gold" size="sm" onClick={() => setCreating(true)}>NEW COMMUNITY</Button>}
      </div>

      {creating && (
        <Card className="flex flex-col gap-4 p-5">
          <Field label="NAME"><input className={inputClass} value={form.name} maxLength={50} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="DESCRIPTION"><textarea className={`${inputClass} py-2`} rows={2} maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-xs font-bold tracking-wide">WHO CAN SEE IT</legend>
            <label className="flex items-center gap-2 text-sm"><input type="radio" checked={form.minAge === 13} onChange={() => setForm({ ...form, minAge: 13 })} className="accent-navy" /> Everyone 13+</label>
            <label className={`flex items-center gap-2 text-sm ${user?.isAdult ? "" : "opacity-50"}`}>
              <input type="radio" disabled={!user?.isAdult} checked={form.minAge === 18} onChange={() => setForm({ ...form, minAge: 18 })} className="accent-navy" /> Adults only (18+). Hidden from teen accounts.
            </label>
          </fieldset>
          {error && <Alert>{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
            <Button onClick={create} disabled={form.name.trim().length < 3}>Create</Button>
          </div>
        </Card>
      )}

      <label className="sr-only" htmlFor="search">Search communities</label>
      <input id="search" placeholder="Search communities…" value={q} onChange={(e) => setQ(e.target.value)} className={inputClass} />

      {!list ? (
        <Spinner />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {list.map((c) => (
            <Link key={c.slug} href={`/c/${c.slug}`}>
              <Card className="flex h-full flex-col gap-1 p-5 hover:border-gold">
                <div className="flex items-center gap-2">
                  <h2 className="font-heading text-lg font-semibold text-heading">{c.name}</h2>
                  {c.minAge === 18 && <span className="rounded bg-navy px-1.5 py-0.5 text-[10px] font-bold text-white">18+</span>}
                  {c.isMember && <span className="rounded bg-gold-tint px-1.5 py-0.5 text-[10px] font-bold text-gold-text">JOINED</span>}
                </div>
                {c.description && <p className="text-sm text-muted">{c.description}</p>}
                <p className="mt-auto pt-2 text-xs text-muted">{c.memberCount} members</p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
