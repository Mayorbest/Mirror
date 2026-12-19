"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { asFeed, Feed } from "@/components/feed";
import { ReportDialog } from "@/components/report-dialog";
import { Avatar, Button, Card, EmptyState, Spinner } from "@/components/ui";
import { api, type Profile } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { user } = useSession();
  const router = useRouter();
  const [p, setP] = useState<Profile | null | undefined>(undefined);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);

  const reload = useCallback(() => {
    api.GET("/v1/users/{username}", { params: { path: { username } } }).then(({ data }) => setP(data ?? null));
  }, [username]);
  useEffect(reload, [reload]);

  const load = useCallback(
    async (cursor?: string) => asFeed((await api.GET("/v1/users/{username}/posts", { params: { path: { username }, query: { cursor } } })).data),
    [username],
  );

  const follow = async () => {
    if (!user) return router.push("/login");
    if (!p) return;
    const opts = { params: { path: { username } } };
    const { error } = p.isFollowing ? await api.DELETE("/v1/users/{username}/follow", opts) : await api.POST("/v1/users/{username}/follow", opts);
    if (!error) setP({ ...p, isFollowing: !p.isFollowing, followers: p.followers + (p.isFollowing ? -1 : 1) });
  };

  const block = async () => {
    setMenu(false);
    if (!p) return;
    const opts = { params: { path: { username } } };
    if (!p.isBlocked && !confirm(`Block @${username}? You won't see each other's posts or comments.`)) return;
    const { error } = p.isBlocked ? await api.DELETE("/v1/users/{username}/block", opts) : await api.POST("/v1/users/{username}/block", opts);
    if (!error) reload();
  };

  if (p === undefined) return <Spinner />;
  if (p === null) return <EmptyState title="Profile not found" />;
  const name = p.displayName || p.username;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <Card className="p-6">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar src={p.avatarUrl} name={name} size={80} />
          <div className="min-w-0 flex-[1_1_200px]">
            <h1 className="font-heading text-2xl font-semibold text-heading">{name}</h1>
            <p className="text-sm text-muted">@{p.username}</p>
            {p.bio && <p className="mt-3 text-[15px] leading-6 whitespace-pre-line">{p.bio}</p>}
            {p.instagram && (
              <a href={`https://instagram.com/${p.instagram}`} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm text-gold-text hover:underline">
                Instagram: @{p.instagram}
              </a>
            )}
            <div className="mt-4 flex gap-6 text-sm">
              <span><b>{p.posts}</b> <span className="text-muted">posts</span></span>
              <span><b>{p.followers}</b> <span className="text-muted">followers</span></span>
              <span><b>{p.following}</b> <span className="text-muted">following</span></span>
            </div>
          </div>
          <div className="relative flex gap-2">
            {p.isMe ? (
              <Button variant="gold" size="sm" onClick={() => router.push("/settings")}>EDIT PROFILE</Button>
            ) : (
              <>
                {!p.isBlocked && <Button size="sm" variant={p.isFollowing ? "outline" : "navy"} onClick={follow}>{p.isFollowing ? "Following" : "Follow"}</Button>}
                {user && (
                  <>
                    <button aria-label="More options" aria-expanded={menu} onClick={() => setMenu((m) => !m)} className="h-9 w-9 rounded-full border border-stroke text-muted hover:bg-bg">⋯</button>
                    {menu && (
                      <div role="menu" className="absolute top-11 right-0 z-10 w-44 rounded-[10px] border border-stroke bg-field p-1 shadow-lg">
                        <button role="menuitem" onClick={() => { setMenu(false); setReporting(true); }} className="block min-h-10 w-full rounded-md px-3 text-left text-sm hover:bg-bg">Report account</button>
                        <button role="menuitem" onClick={block} className="block min-h-10 w-full rounded-md px-3 text-left text-sm text-error hover:bg-bg">{p.isBlocked ? "Unblock" : "Block"}</button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </Card>
      {p.isBlocked ? (
        <EmptyState title="You blocked this account">Unblock to see their posts.</EmptyState>
      ) : (
        <Feed load={load} empty={<EmptyState title="No posts yet" />} />
      )}
      <ReportDialog target={reporting ? { type: "user", id: p.username, label: `@${p.username}` } : null} onClose={() => setReporting(false)} />
    </div>
  );
}
