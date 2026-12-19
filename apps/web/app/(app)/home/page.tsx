"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Composer } from "@/components/composer";
import { Feed } from "@/components/feed";
import { EmptyState, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function HomePage() {
  const { user, loading } = useSession();
  const router = useRouter();
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    if (!loading && !user) router.replace("/");
  }, [loading, user, router]);

  const loadHome = useCallback(async (cursor?: string) => (await api.GET("/v1/feed/home", { params: { query: { cursor } } })).data, []);

  if (loading || !user) return <Spinner />;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      {user && (
        <>
          <Composer onPosted={() => setReloadKey((k) => k + 1)} />
          <Feed
            load={loadHome}
            reloadKey={reloadKey}
            empty={
              <EmptyState title="Your feed is quiet">
                Join a few <Link href="/communities" className="text-gold-text underline">communities</Link> or follow people from{" "}
                <Link href="/explore" className="text-gold-text underline">Explore</Link>.
              </EmptyState>
            }
          />
        </>
      )}
    </div>
  );
}
