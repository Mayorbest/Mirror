import Link from "next/link";
import { Icon, icons } from "./icons";
import { timeAgo, type Post } from "@/lib/api";
import { Avatar } from "./ui";
import { VerifiedTick } from "./verified";

/** The small card of a quoted post, shown inside a quote. */
export function QuotedPost({ post, link = false }: { post: Post; link?: boolean }) {
  const name = post.author.displayName || post.author.username;
  const inner = (
    <div className="flex gap-3 rounded-[12px] border border-stroke bg-bg p-3 text-left">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 truncate text-xs text-muted">
          <Avatar src={post.author.avatarUrl} name={name} size={20} />
          <b className="truncate text-ink">{name}</b><VerifiedTick kind={post.author.verified} size={13} /> @{post.author.username} · {timeAgo(post.createdAt)}
        </p>
        {post.body && <p className="mt-1.5 line-clamp-3 text-sm leading-5 whitespace-pre-line">{post.body}</p>}
        {!post.body && post.isQuote && <p className="mt-1.5 text-sm text-muted italic">Reposted a post</p>}
      </div>
      {post.media[0] && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.media[0]} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
      )}
      {post.video && (
        <span className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-navy text-white" aria-label="Video">
          {post.video.poster && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={post.video.poster} alt="" className="absolute inset-0 h-full w-full object-cover" />
          )}
          <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-navy/70"><Icon d={icons.play} size={14} /></span>
        </span>
      )}
    </div>
  );
  return link ? (
    <Link href={`/p/${post.id}`} onClick={(e) => e.stopPropagation()} className="block hover:opacity-90">{inner}</Link>
  ) : (
    inner
  );
}
