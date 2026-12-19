"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Composer } from "@/components/composer";
import { Feed } from "@/components/feed";
import { Card, EmptyState, Kicker, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function HomePage() {
  const { user, loading } = useSession();
  const [reloadKey, setReloadKey] = useState(0);

  const loadHome = useCallback(async (cursor?: string) => (await api.GET("/v1/feed/home", { params: { query: { cursor } } })).data, []);
  const loadExplore = useCallback(async (cursor?: string) => (await api.GET("/v1/feed/explore", { params: { query: { cursor } } })).data, []);

  if (loading) return <Spinner />;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      {user ? (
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
      ) : (
        <>
          <Card className="bg-navy p-6 text-on-navy">
            <Kicker>Fashion · culture · lifestyle</Kicker>
            <h1 className="mt-2 font-heading text-2xl font-semibold">Where the work of independent designers finds the people who&apos;ll wear it.</h1>
            <p className="mt-2 text-sm text-on-navy-muted">Browse freely. Join to post, comment and follow.</p>
            <div className="mt-4 flex gap-2">
              <Link href="/signup" className="rounded-full bg-gold px-5 py-2.5 text-xs font-bold text-navy">JOIN MIRROR</Link>
              <Link href="/login" className="rounded-full border border-white/30 px-5 py-2.5 text-xs font-bold">SIGN IN</Link>
            </div>
          </Card>
          <Feed load={loadExplore} empty={<EmptyState title="No posts yet">Be the first to post.</EmptyState>} />
        </>
      )}
    </div>
  );
}
