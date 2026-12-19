"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, timeAgo, type Post } from "@/lib/api";
import { useSession } from "@/lib/session";
import { ReportDialog } from "./report-dialog";
import { Avatar, Card } from "./ui";

export function PostCard({ post, onDeleted, linkToPost = true }: { post: Post; onDeleted?: () => void; linkToPost?: boolean }) {
  const { user } = useSession();
  const router = useRouter();
  const [liked, setLiked] = useState(post.likedByMe);
  const [likes, setLikes] = useState(post.likeCount);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const mine = user?.username === post.author.username;

  const toggleLike = async () => {
    if (!user) return router.push("/login");
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    const opts = { params: { path: { id: post.id } } };
    const { error } = next ? await api.POST("/v1/posts/{id}/like", opts) : await api.DELETE("/v1/posts/{id}/like", opts);
    if (error) {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
    }
  };

  const remove = async () => {
    setMenuOpen(false);
    if (!confirm("Delete this post?")) return;
    const { error } = await api.DELETE("/v1/posts/{id}", { params: { path: { id: post.id } } });
    if (!error) onDeleted?.();
  };

  const name = post.author.displayName || post.author.username;

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <Link href={`/u/${post.author.username}`}>
          <Avatar src={post.author.avatarUrl} name={name} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link href={`/u/${post.author.username}`} className="block truncate font-heading font-semibold hover:underline">
            {name}
          </Link>
          <p className="truncate text-xs text-muted">
            @{post.author.username}
            {post.community && (
              <>
                {" · in "}
                <Link href={`/c/${post.community.slug}`} className="hover:underline">{post.community.name}</Link>
              </>
            )}
            {" · "}
            {timeAgo(post.createdAt)}
          </p>
        </div>
        <div className="relative">
          <button aria-label="Post options" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)} className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-bg">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
          </button>
          {menuOpen && (
            <div role="menu" className="absolute right-0 z-10 mt-1 w-48 rounded-[10px] border border-stroke bg-white p-1 shadow-lg">
              {mine || user?.role === "admin" ? (
                <button role="menuitem" onClick={remove} className="block min-h-10 w-full rounded-md px-3 text-left text-sm text-error hover:bg-bg">Delete post</button>
              ) : null}
              {!mine && (
                <button role="menuitem" onClick={() => { setMenuOpen(false); if (!user) return router.push("/login"); setReporting(true); }} className="block min-h-10 w-full rounded-md px-3 text-left text-sm hover:bg-bg">
                  Report post
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {post.media.length > 0 && (
        <div className={`grid gap-0.5 ${post.media.length > 1 ? "grid-cols-2" : ""}`}>
          {post.media.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" loading="lazy" className={`w-full bg-bg object-cover ${post.media.length > 1 ? "aspect-square" : "max-h-[560px]"}`} />
          ))}
        </div>
      )}
      {post.body && (
        <p className="px-4 pt-3 text-[15px] leading-6 whitespace-pre-line">
          {linkToPost ? <Link href={`/p/${post.id}`}>{post.body}</Link> : post.body}
        </p>
      )}

      <div className="flex items-center gap-1 px-2 py-2 text-sm text-muted">
        <button onClick={toggleLike} aria-pressed={liked} className={`flex min-h-10 items-center gap-1.5 rounded-full px-3 hover:bg-bg ${liked ? "text-gold-text" : ""}`}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" /></svg>
          {likes}
          <span className="sr-only">likes</span>
        </button>
        <Link href={`/p/${post.id}`} className="flex min-h-10 items-center gap-1.5 rounded-full px-3 hover:bg-bg">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
          {post.commentCount}
          <span className="sr-only">comments</span>
        </Link>
      </div>
      <ReportDialog target={reporting ? { type: "post", id: post.id, label: "post" } : null} onClose={() => setReporting(false)} />
    </Card>
  );
}
