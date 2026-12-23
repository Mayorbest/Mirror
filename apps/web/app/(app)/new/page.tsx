"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Composer } from "@/components/composer";
import { EmptyState, PageTitle, Spinner } from "@/components/ui";
import { api, type Community } from "@/lib/api";
import { useSession } from "@/lib/session";

function NewPost() {
  const { user, loading } = useSession();
  const router = useRouter();
  const slug = useSearchParams().get("community") ?? undefined;
  const [community, setCommunity] = useState<Community | null | undefined>(slug ? undefined : null);

  useEffect(() => {
    if (!loading && !user) router.replace(`/login?next=${encodeURIComponent(slug ? `/new?community=${slug}` : "/new")}`);
  }, [loading, user, router, slug]);
  useEffect(() => {
    if (slug) api.GET("/v1/communities/{slug}", { params: { path: { slug } } }).then(({ data }) => setCommunity(data ?? null));
  }, [slug]);

  if (!user || community === undefined) return <Spinner />;
  if (slug && (!community || !community.canPost)) {
    return <EmptyState title="You can't post here">{community?.posting === "moderators" ? "Only this community's admins can post." : "Join the community first."}</EmptyState>;
  }
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <PageTitle>{community ? `Post in ${community.name}` : "Create a post"}</PageTitle>
      <Composer community={community?.slug} onPosted={(p) => router.push(`/p/${p.id}`)} />
      {!community && user.storeSlug && (
        <Link href="/store/products/new" className="self-start text-sm font-semibold text-gold-text hover:underline">Selling something? List it in your store instead →</Link>
      )}
    </div>
  );
}

export default function NewPostPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <NewPost />
    </Suspense>
  );
}
