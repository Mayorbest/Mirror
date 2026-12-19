"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar, Card, EmptyState, PageTitle, Spinner } from "@/components/ui";
import { api, timeAgo, type Notification } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function NotificationsPage() {
  const { user, loading } = useSession();
  const router = useRouter();
  const [items, setItems] = useState<Notification[] | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) return router.replace("/login?next=/notifications");
    api.GET("/v1/notifications").then(({ data }) => {
      setItems(data?.items ?? []);
      if (data?.unread) api.POST("/v1/notifications/read");
    });
  }, [user, loading, router]);

  if (!items) return <Spinner />;
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <PageTitle>Notifications</PageTitle>
      {items.length === 0 ? (
        <EmptyState title="Nothing yet">Likes, comments, follows and messages from Mirror show up here.</EmptyState>
      ) : (
        <Card className="divide-y divide-stroke">
          {items.map((n) => {
            const inner = (
              <div className={`flex items-start gap-3 px-5 py-4 ${n.read ? "" : "bg-gold-tint/60"}`}>
                {n.actor ? (
                  <Avatar src={n.actor.avatarUrl} name={n.actor.displayName || n.actor.username} size={36} />
                ) : (
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-bold text-white">M</span>
                )}
                <p className="flex-1 text-sm leading-5">
                  {n.actor ? <b>{n.actor.displayName || n.actor.username}</b> : <b>Mirror</b>} {n.message}
                  <span className="block text-xs text-muted">{timeAgo(n.createdAt)}</span>
                </p>
              </div>
            );
            const href = n.postId ? `/p/${n.postId}` : n.actor ? `/u/${n.actor.username}` : null;
            return href ? <Link key={n.id} href={href} className="block hover:bg-bg">{inner}</Link> : <div key={n.id}>{inner}</div>;
          })}
        </Card>
      )}
    </div>
  );
}
