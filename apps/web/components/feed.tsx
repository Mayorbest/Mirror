"use client";

import { useEffect, useState } from "react";
import type { FeedItem, Post } from "@/lib/api";
import { AdCard } from "./ad-card";
import { PostCard } from "./post-card";
import { Button, EmptyState, Spinner } from "./ui";

type Page = { items: FeedItem[]; nextCursor?: string | null };

/**
 * A list of posts (and ads) with "Load more". `load` fetches one page; give it a
 * stable identity (useCallback) or a `reloadKey` to start over.
 */
export function Feed({
  load,
  empty,
  reloadKey,
}: {
  load: (cursor?: string) => Promise<Page | undefined>;
  empty: React.ReactNode;
  reloadKey?: string | number;
}) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  // First page, and again whenever `load` or `reloadKey` changes.
  useEffect(() => {
    let cancelled = false;
    load()
      .catch(() => undefined)
      .then((page) => {
        if (cancelled) return;
        setLoading(false);
        setFailed(!page);
        if (page) {
          setItems(page.items);
          setCursor(page.nextCursor ?? null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [load, reloadKey]);

  const loadMore = async () => {
    if (!cursor) return;
    setLoading(true);
    const page = await load(cursor).catch(() => undefined);
    setLoading(false);
    if (page) {
      // Mixed feeds can shift a little between pages (likes come in), so skip any post already shown.
      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.post?.id).filter(Boolean));
        return [...prev, ...page.items.filter((i) => !i.post || !seen.has(i.post.id))];
      });
      setCursor(page.nextCursor ?? null);
    }
  };

  const removePost = (id: string) => setItems((prev) => prev.filter((i) => i.post?.id !== id));

  if (loading && items.length === 0) return <Spinner />;
  if (failed && items.length === 0) return <EmptyState title="Couldn't load posts">Check your connection and refresh.</EmptyState>;
  if (items.length === 0) return <>{empty}</>;

  return (
    <div className="flex flex-col gap-4">
      {items.map((item, i) =>
        item.kind === "ad" && item.ad ? (
          <AdCard key={`ad-${item.ad.id}-${i}`} ad={item.ad} />
        ) : item.post ? (
          <PostCard key={item.post.id} post={item.post} onDeleted={() => removePost(item.post!.id)} />
        ) : null,
      )}
      {cursor && (
        <Button variant="outline" onClick={loadMore} disabled={loading} className="self-center">
          {loading ? "Loading…" : "Load more"}
        </Button>
      )}
    </div>
  );
}

/** Wraps a plain list of posts as feed items. */
export function asFeed(page: { items: Post[]; nextCursor?: string | null } | undefined): Page | undefined {
  return page && { items: page.items.map((post) => ({ kind: "post" as const, post })), nextCursor: page.nextCursor };
}
