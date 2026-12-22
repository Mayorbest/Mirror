"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback } from "react";
import { asFeed, Feed } from "@/components/feed";
import { EmptyState, Kicker, PageTitle } from "@/components/ui";
import { api } from "@/lib/api";

export default function TagPage() {
  const { tag } = useParams<{ tag: string }>();
  const clean = decodeURIComponent(tag).replace(/^#/, "").toLowerCase();
  const load = useCallback(
    async (cursor?: string) => asFeed((await api.GET("/v1/tags/{tag}/posts", { params: { path: { tag: clean }, query: { cursor } } })).data),
    [clean],
  );
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <div>
        <Kicker>Tag</Kicker>
        <PageTitle>#{clean}</PageTitle>
      </div>
      <Feed load={load} empty={<EmptyState title={`No posts tagged #${clean} yet`}>Tap <b>+</b> and add the tag to be the first. <Link href="/explore" className="text-gold-text underline">Explore</Link></EmptyState>} />
    </div>
  );
}
