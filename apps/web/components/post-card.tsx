"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, compact, errorMessage, timeAgo, type Post } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useCountView } from "@/lib/views";
import { Composer } from "./composer";
import { Icon, icons } from "./icons";
import { Lightbox } from "./lightbox";
import { Modal } from "./modal";
import { QuotedPost } from "./quoted-post";
import { ReportDialog } from "./report-dialog";
import { RichText } from "./rich-text";
import { Avatar, Card } from "./ui";
import { VerifiedTick } from "./verified";

/** A post's video: shows its cover until tapped, loads nothing until then (saves data). */
function PostVideoPlayer({ video }: { video: NonNullable<Post["video"]> }) {
  return (
    <div className="mt-3 bg-black">
      <video src={video.url} poster={video.poster ?? undefined} controls playsInline preload={video.poster ? "none" : "metadata"}
        className="mx-auto max-h-[75vh] w-full" aria-label={`Video, ${video.seconds} seconds`} />
    </div>
  );
}

function PhotoGrid({ media, onOpen }: { media: string[]; onOpen: (i: number) => void }) {
  if (media.length === 0) return null;
  const many = media.length > 1;
  return (
    <div className={`grid gap-0.5 ${many ? "grid-cols-2" : ""}`}>
      {media.map((src, i) => (
        <button key={src} type="button" onClick={() => onOpen(i)} aria-label={`View photo ${i + 1} of ${media.length}`}
          className={`block overflow-hidden bg-bg ${media.length === 3 && i === 0 ? "row-span-2" : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" loading="lazy" className={`h-full w-full object-cover transition hover:opacity-95 ${many ? "aspect-square" : "max-h-[560px]"}`} />
        </button>
      ))}
    </div>
  );
}

export function PostCard({ post: initial, onDeleted, linkToPost = true }: { post: Post; onDeleted?: () => void; linkToPost?: boolean }) {
  const { user } = useSession();
  const [savedNote, setSavedNote] = useState(false);
  const router = useRouter();
  const [post, setPost] = useState(initial);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuUp, setMenuUp] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [repostOpen, setRepostOpen] = useState(false);
  const repostRef = useRef<HTMLDivElement>(null);
  const [undo, setUndo] = useState<string | null>(null);

  // Open the ⋯ menu upwards when there isn't room below it on screen.
  const toggleMenu = () => {
    const r = menuRef.current?.getBoundingClientRect();
    setMenuUp(!!r && window.innerHeight - r.bottom < 300);
    setMenuOpen((o) => !o);
  };
  // Tapping anywhere else closes the menus.
  useEffect(() => {
    if (!menuOpen && !repostOpen) return;
    const close = (e: PointerEvent) => {
      const t = e.target as Node;
      if (menuOpen && !menuRef.current?.contains(t)) setMenuOpen(false);
      if (repostOpen && !repostRef.current?.contains(t)) setRepostOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setMenuOpen(false); setRepostOpen(false); } };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [menuOpen, repostOpen]);
  const [reporting, setReporting] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  useCountView(cardRef, post.id, !!user && !post.isMine);

  const flash = (text: string) => {
    setToast(text);
    setTimeout(() => setToast(null), 2200);
  };
  const needUser = () => {
    if (!user) router.push("/login");
    return !user;
  };

  // Repost straight away: a post that quotes this one with no words of its own.
  // Reposting a repost shares the original, like everywhere else.
  const repost = async () => {
    setRepostOpen(false);
    const target = post.isQuote && !post.body && post.media.length === 0 && post.quote ? post.quote.id : post.id;
    const { data, error } = await api.POST("/v1/posts", { body: { body: "", media: [], tags: [], quoteOf: target } });
    if (error || !data) return alert(errorMessage(error));
    setPost((x) => ({ ...x, quoteCount: x.quoteCount + 1 }));
    setUndo(data.id);
    setToast("Reposted");
    setTimeout(() => { setToast(null); setUndo(null); }, 5000);
  };
  const undoRepost = async () => {
    if (!undo) return;
    const id = undo;
    setUndo(null);
    setToast(null);
    const { error } = await api.DELETE("/v1/posts/{id}", { params: { path: { id } } });
    if (!error) setPost((x) => ({ ...x, quoteCount: Math.max(0, x.quoteCount - 1) }));
  };

  const toggleLike = async () => {
    if (needUser()) return;
    const next = !post.likedByMe;
    setPost((p) => ({ ...p, likedByMe: next, likeCount: p.likeCount + (next ? 1 : -1) }));
    const opts = { params: { path: { id: post.id } } };
    const { error } = next ? await api.POST("/v1/posts/{id}/like", opts) : await api.DELETE("/v1/posts/{id}/like", opts);
    if (error) setPost((p) => ({ ...p, likedByMe: !next, likeCount: p.likeCount + (next ? -1 : 1) }));
  };

  const toggleBookmark = async () => {
    if (needUser()) return;
    const next = !post.bookmarkedByMe;
    setPost((p) => ({ ...p, bookmarkedByMe: next }));
    setSavedNote(next);
    if (next) setTimeout(() => setSavedNote(false), 3500);
    const opts = { params: { path: { id: post.id } } };
    const { error } = next ? await api.POST("/v1/posts/{id}/bookmark", opts) : await api.DELETE("/v1/posts/{id}/bookmark", opts);
    if (error) setPost((p) => ({ ...p, bookmarkedByMe: !next }));
    else if (!next) flash("Removed from saved");
  };

  const share = async () => {
    const url = `${window.location.origin}/p/${post.id}`;
    try {
      if (navigator.share) await navigator.share({ url, title: "Post on Mirror" });
      else {
        await navigator.clipboard.writeText(url);
        flash("Link copied");
      }
    } catch {
      // share sheet closed
    }
  };

  const setLocked = async (locked: boolean) => {
    setMenuOpen(false);
    const { data, error } = await api.PATCH("/v1/posts/{id}", { params: { path: { id: post.id } }, body: { commentsLocked: locked } });
    if (error || !data) return alert(errorMessage(error));
    setPost(data);
    flash(locked ? "Comments turned off" : "Comments turned on");
  };

  const setRevealing = async (sensitive: boolean) => {
    setMenuOpen(false);
    const { data, error } = await api.PATCH("/v1/posts/{id}", { params: { path: { id: post.id } }, body: { sensitive } });
    if (error || !data) return alert(errorMessage(error));
    setPost(data);
    flash(sensitive ? "Tagged as revealing content" : "Revealing tag removed");
  };

  const remove = async () => {
    setMenuOpen(false);
    const question = post.isMine ? "Delete this post?" : "Remove this post from the community? The author will be told.";
    if (!confirm(question)) return;
    const { error } = await api.DELETE("/v1/posts/{id}", { params: { path: { id: post.id } } });
    if (error) return alert(errorMessage(error));
    onDeleted?.();
  };

  const name = post.author.displayName || post.author.username;
  const canLock = post.isMine || post.canModerate;
  const plainRepost = post.isQuote && !post.body && post.media.length === 0;

  return (
    <div ref={cardRef}>
    <Card className="relative">
      {plainRepost && (
        <p className="flex items-center gap-2 px-4 pt-3 text-xs font-semibold text-muted">
          <Icon d={icons.quote} size={14} /> {post.isMine ? "You" : name} reposted
        </p>
      )}
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <Link href={`/u/${post.author.username}`}><Avatar src={post.author.avatarUrl} name={name} /></Link>
        <div className="min-w-0 flex-1">
          <Link href={`/u/${post.author.username}`} className="flex items-center gap-1 font-heading font-semibold hover:underline"><span className="truncate">{name}</span><VerifiedTick kind={post.author.verified} size={15} /></Link>
          <p className="truncate text-xs text-muted">
            @{post.author.username}
            {post.community && (
              <>
                {" · in "}
                <Link href={`/c/${post.community.slug}`} className="hover:underline">{post.community.name}</Link>
                {post.community.visibility === "private" && <Icon d={icons.lock} size={11} className="ml-1 inline align-[-1px]" />}
              </>
            )}
            {" · "}
            {timeAgo(post.createdAt)}
          </p>
        </div>
        <div className="relative" ref={menuRef}>
          <button aria-label="Post options" title="More options" aria-expanded={menuOpen} onClick={toggleMenu} className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-bg">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
          </button>
          {menuOpen && (
            <div role="menu" className={`absolute right-0 z-30 w-56 rounded-[10px] border border-stroke bg-field p-1 shadow-lg ${menuUp ? "bottom-full mb-1" : "top-full mt-1"}`}>
              <button role="menuitem" onClick={() => { setMenuOpen(false); share(); }} className="block min-h-10 w-full rounded-md px-3 text-left text-sm hover:bg-bg">Share link</button>
              {canLock && (
                <button role="menuitem" onClick={() => setLocked(!post.commentsLocked)} className="block min-h-10 w-full rounded-md px-3 text-left text-sm hover:bg-bg">
                  {post.commentsLocked ? "Turn comments on" : "Turn comments off"}
                </button>
              )}
              {(post.isMine || post.canModerate) && (
                <button role="menuitem" onClick={() => setRevealing(!post.sensitive)} className="block min-h-10 w-full rounded-md px-3 text-left text-sm hover:bg-bg">
                  {post.sensitive ? "Remove revealing tag" : "Tag as revealing content"}
                </button>
              )}
              {(post.isMine || post.canModerate) && (
                <button role="menuitem" onClick={remove} className="block min-h-10 w-full rounded-md px-3 text-left text-sm text-error hover:bg-bg">
                  {post.isMine ? "Delete post" : "Remove post"}
                </button>
              )}
              {!post.isMine && (
                <button role="menuitem" onClick={() => { setMenuOpen(false); if (needUser()) return; setReporting(true); }} className="block min-h-10 w-full rounded-md px-3 text-left text-sm hover:bg-bg">Report post</button>
              )}
            </div>
          )}
        </div>
      </div>

      <PhotoGrid media={post.media} onOpen={setViewing} />
      {post.video && <PostVideoPlayer video={post.video} />}
      {post.body && (
        <p className="px-4 pt-3 text-[15px] leading-6">
          {linkToPost ? (
            <span role="link" tabIndex={0} className="cursor-pointer" onClick={() => router.push(`/p/${post.id}`)} onKeyDown={(e) => e.key === "Enter" && router.push(`/p/${post.id}`)}>
              <RichText text={post.body} />
            </span>
          ) : (
            <RichText text={post.body} />
          )}
        </p>
      )}
      {post.quote && <div className="px-4 pt-3"><QuotedPost post={post.quote} link /></div>}
      {post.quoteUnavailable && (
        <div className="mx-4 mt-3 rounded-[12px] border border-dashed border-stroke px-3 py-3 text-sm text-muted">The original post is no longer available.</div>
      )}
      {post.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-4 pt-3">
          {post.tags.map((t) => (
            <Link key={t} href={`/t/${t}`} className="rounded-full bg-gold-tint px-2.5 py-1 text-xs font-semibold text-gold-text hover:brightness-95">#{t}</Link>
          ))}
        </div>
      )}

      {post.sensitive && (post.isMine || post.canModerate) && (
        <p className="px-4 pt-3 text-xs text-muted">Revealing content · hidden from under-16s, and from 16–17s unless they turn it on</p>
      )}
      <div className="flex items-center gap-0.5 px-2 py-2 text-sm text-muted">
        <button onClick={toggleLike} aria-pressed={post.likedByMe} title={post.likedByMe ? "Unlike" : "Like"} className={`flex min-h-10 items-center gap-1.5 rounded-full px-3 hover:bg-bg ${post.likedByMe ? "text-gold-text" : ""}`}>
          <Icon d={icons.heart} size={18} filled={post.likedByMe} />{compact(post.likeCount)}<span className="sr-only">likes</span>
        </button>
        <Link href={`/p/${post.id}`} className="flex min-h-10 items-center gap-1.5 rounded-full px-3 hover:bg-bg" title={post.commentsLocked ? "Comments are off" : "Comment"}>
          <Icon d={post.commentsLocked ? icons.lock : icons.comment} size={18} />{compact(post.commentCount)}<span className="sr-only">comments</span>
        </Link>
        {post.canQuote || !user ? (
          <div className="relative" ref={repostRef}>
            <button onClick={() => { if (needUser()) return; setRepostOpen((o) => !o); }} aria-expanded={repostOpen} aria-haspopup="menu"
              title="Repost or quote" className="flex min-h-10 items-center gap-1.5 rounded-full px-3 hover:bg-bg">
              <Icon d={icons.quote} size={18} />{post.quoteCount > 0 && compact(post.quoteCount)}<span className="sr-only">Repost or quote</span>
            </button>
            {repostOpen && (
              <div role="menu" className="absolute bottom-full left-0 z-30 mb-1 w-52 rounded-[10px] border border-stroke bg-field p-1 shadow-lg">
                <button role="menuitem" onClick={repost} className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm hover:bg-bg">
                  <Icon d={icons.quote} size={16} /><span><b className="block font-semibold">Repost</b><span className="text-xs text-muted">Share it now, as it is</span></span>
                </button>
                <button role="menuitem" onClick={() => { setRepostOpen(false); setQuoting(true); }} className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm hover:bg-bg">
                  <Icon d={icons.comment} size={16} /><span><b className="block font-semibold">Quote</b><span className="text-xs text-muted">Add your own words</span></span>
                </button>
              </div>
            )}
          </div>
        ) : null}
        {post.isMine && post.viewCount != null && (
          <span className="flex min-h-10 items-center gap-1.5 px-2.5" title="Views (only you can see this)">
            <Icon d={icons.eye} size={18} />{compact(post.viewCount)}<span className="sr-only text-xs sm:not-sr-only">{post.viewCount === 1 ? "view" : "views"}</span>
          </span>
        )}
        <div className="relative ml-auto flex">
          {savedNote && user && (
            <Link href={`/u/${user.username}?tab=saved`} role="status"
              className="absolute right-0 bottom-full z-10 mb-1 rounded-full bg-heading px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-bg shadow-lg">
              Saved to your profile · <span className="underline">View</span>
            </Link>
          )}
          <button onClick={toggleBookmark} aria-pressed={post.bookmarkedByMe} aria-label={post.bookmarkedByMe ? "Remove from saved" : "Save post"}
            title={post.bookmarkedByMe ? "Remove from saved" : "Save"}
            className={`flex h-10 w-10 items-center justify-center rounded-full hover:bg-bg ${post.bookmarkedByMe ? "text-gold-text" : ""}`}>
            <Icon d={icons.bookmark} size={18} filled={post.bookmarkedByMe} />
          </button>
        </div>
      </div>

      {toast && (
        <div role="status" className={`absolute inset-x-0 bottom-14 z-20 flex justify-center ${undo ? "" : "pointer-events-none"}`}>
          <span className="flex items-center gap-3 rounded-full bg-navy px-4 py-2 text-xs font-semibold text-white shadow-lg">
            {toast}
            {undo && <button onClick={undoRepost} className="font-bold text-gold underline">Undo</button>}
          </span>
        </div>
      )}
      {viewing !== null && <Lightbox images={post.media} start={viewing} onClose={() => setViewing(null)} />}
      {quoting && (
        <Modal title="Quote post" onClose={() => setQuoting(false)}>
          <Composer quote={post} onPosted={(p) => { setQuoting(false); setPost((x) => ({ ...x, quoteCount: x.quoteCount + 1 })); router.push(`/p/${p.id}`); }} />
        </Modal>
      )}
      <ReportDialog target={reporting ? { type: "post", id: post.id, label: "post" } : null} onClose={() => setReporting(false)} />
    </Card>
    </div>
  );
}
