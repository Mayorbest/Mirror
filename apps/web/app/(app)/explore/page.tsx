"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Feed } from "@/components/feed";
import { Card, EmptyState, PageTitle } from "@/components/ui";
import { api, type Community } from "@/lib/api";

export default function ExplorePage() {
  const [communities, setCommunities] = useState<Community[]>([]);
  useEffect(() => {
    api.GET("/v1/communities").then(({ data }) => data && setCommunities(data.slice(0, 8)));
  }, []);
  const load = useCallback(async (cursor?: string) => (await api.GET("/v1/feed/explore", { params: { query: { cursor } } })).data, []);

  return (
    <div className="mx-auto flex max-w-5xl flex-wrap items-start gap-6">
      <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-5">
        <PageTitle>Explore</PageTitle>
        <Feed load={load} empty={<EmptyState title="Nothing here yet">Posts from communities show up here.</EmptyState>} />
      </div>
      <aside className="flex-[1_1_260px] md:max-w-xs">
        <Card className="p-5">
          <h2 className="mb-3 font-heading font-semibold text-heading">Communities</h2>
          <ul className="flex flex-col gap-3">
            {communities.map((c) => (
              <li key={c.slug} className="flex items-center justify-between gap-2 text-sm">
                <Link href={`/c/${c.slug}`} className="hover:underline">{c.name}</Link>
                <span className="text-xs text-muted">{c.memberCount} members</span>
              </li>
            ))}
          </ul>
          <Link href="/communities" className="mt-4 block text-sm font-medium text-gold-text hover:underline">See all →</Link>
        </Card>
      </aside>
    </div>
  );
}
