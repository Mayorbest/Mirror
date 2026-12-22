"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Feed } from "@/components/feed";
import { EmptyState, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

type Scope = "all" | "following";

export default function HomePage() {
  const { user, loading } = useSession();
  const router = useRouter();
  const [scope, setScope] = useState<Scope>("all");
  useEffect(() => {
    if (!loading && !user) router.replace("/");
  }, [loading, user, router]);

  const loadHome = useCallback(
    async (cursor?: string) => (await api.GET("/v1/feed/home", { params: { query: { cursor, scope } } })).data,
    [scope],
  );

  if (loading || !user) return <Spinner />;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div role="tablist" aria-label="Feed" className="sticky top-[60px] z-10 -mx-4 flex border-b border-stroke bg-bg/95 px-4 backdrop-blur md:top-0 md:mx-0 md:px-0">
        {(["all", "following"] as const).map((s) => (
          <button key={s} role="tab" aria-selected={scope === s} onClick={() => setScope(s)}
            className={`flex-1 py-3 text-sm font-semibold md:flex-none md:px-6 ${scope === s ? "border-b-2 border-gold text-heading" : "text-muted"}`}>
            {s === "all" ? "All" : "Following"}
          </button>
        ))}
      </div>
      <Feed
        load={loadHome}
        reloadKey={scope}
        empty={
          scope === "all" ? (
            <EmptyState title="No posts yet">Be the first: tap <b>+</b> to share a look.</EmptyState>
          ) : (
            <EmptyState title="Nothing from your follows yet">
              Join a few <Link href="/explore" className="text-gold-text underline">communities</Link> or follow people to fill this feed.
            </EmptyState>
          )
        }
      />
    </div>
  );
}
