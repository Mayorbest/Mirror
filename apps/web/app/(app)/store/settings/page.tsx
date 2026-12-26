"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PayoutCard } from "@/components/payout-card";
import { StoreForm } from "@/components/store-form";
import { Alert, Kicker, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage, type Store } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function StoreSettingsPage() {
  const { user, loading, reload } = useSession();
  const router = useRouter();
  const [store, setStore] = useState<Store | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) return router.replace("/login?next=/store/settings");
    if (!user.storeSlug) return router.replace("/store/new");
    api.GET("/v1/stores/{slug}", { params: { path: { slug: user.storeSlug } } }).then(({ data }) => setStore(data ?? null));
  }, [user, loading, router]);

  if (!store) return <Spinner />;
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <div>
        <Kicker><Link href="/store" className="hover:underline">Your store</Link></Kicker>
        <PageTitle>Store settings</PageTitle>
      </div>
      {store.status === "suspended" && <Alert>Your store is suspended for breaking the rules, so it&apos;s hidden from everyone. Contact Mirror support to appeal.</Alert>}
      {saved && <Alert tone="success">Saved.</Alert>}
      <PayoutCard store={store} onSaved={() => api.GET("/v1/stores/{slug}", { params: { path: { slug: store.slug } } }).then(({ data }) => data && setStore(data))} />
      <StoreForm key={store.slug + store.status} store={store} saveLabel="Save changes" onSave={async (input) => {
        setSaved(false);
        const { data, error } = await api.PUT("/v1/stores/{slug}", { params: { path: { slug: store.slug } }, body: input });
        if (error || !data) return errorMessage(error);
        setStore(data);
        setSaved(true);
        if (data.slug !== store.slug) await reload();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return null;
      }} />
    </div>
  );
}
