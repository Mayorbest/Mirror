"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon, icons } from "@/components/icons";
import { PostCard } from "@/components/post-card";
import { ReportDialog } from "@/components/report-dialog";
import { Alert, Avatar, Button, Card, EmptyState, Spinner } from "@/components/ui";
import { api, errorMessage, timeAgo, type Comment, type Post } from "@/lib/api";
import { useSession } from "@/lib/session";
import { VerifiedTick } from "@/components/verified";

const MAX_DEPTH = 3;

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const router = useRouter();
  const [post, setPost] = useState<Post | null | undefined>(undefined);
  const [comments, setComments] = useState<Comment[]>([]);
  const [reporting, setReporting] = useState<string | null>(null);

  const loadComments = useCallback(async () => {
    const { data } = await api.GET("/v1/posts/{id}/comments", { params: { path: { id } } });
    if (data) setComments(data);
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    api.GET("/v1/posts/{id}", { params: { path: { id } } }).then(({ data }) => !cancelled && setPost(data ?? null));
    api.GET("/v1/posts/{id}/comments", { params: { path: { id } } }).then(({ data }) => !cancelled && data && setComments(data));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const children = useMemo(() => {
    const map = new Map<string, Comment[]>();
    for (const c of comments) {
      const key = c.parentId ?? "root";
      map.set(key, [...(map.get(key) ?? []), c]);
    }
    return map;
  }, [comments]);

  const remove = async (commentId: string) => {
    if (!confirm("Delete this comment?")) return;
    const { error } = await api.DELETE("/v1/comments/{id}", { params: { path: { id: commentId } } });
    if (!error) loadComments();
  };

  if (post === undefined) return <Spinner />;
  if (post === null) return <EmptyState title="Post not found">It may have been removed, or it&apos;s in a private community.</EmptyState>;
  const canComment = !post.commentsLocked || post.canModerate;

  const renderThread = (parent: string, depth: number): React.ReactNode =>
    (children.get(parent) ?? []).map((c) => (
      <div key={c.id} className={depth > 0 ? "mt-4 border-l-2 border-stroke pl-4" : ""}>
        <div className="flex gap-3">
          <Avatar src={c.author.avatarUrl} name={c.author.displayName || c.author.username} size={depth === 0 ? 32 : 26} />
          <div className="min-w-0 flex-1">
            <p className="text-sm">
              <Link href={`/u/${c.author.username}`} className="font-medium hover:underline">{c.author.displayName || c.author.username}</Link>
              <VerifiedTick kind={c.author.verified} size={13} />
              {c.author.username === post.author.username && (
                <span className="ml-1.5 rounded bg-navy px-1.5 py-0.5 text-[10px] font-bold text-white">AUTHOR</span>
              )}
              <span className="text-muted"> · {timeAgo(c.createdAt)}</span>
            </p>
            <p className={`mt-1 text-[15px] leading-6 whitespace-pre-line ${c.deleted ? "text-muted italic" : ""}`}>
              {c.deleted ? "[removed]" : c.body}
            </p>
            {!c.deleted && (
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                {user && depth < MAX_DEPTH - 1 && canComment && <ReplyBox postId={id} parentId={c.id} onDone={loadComments} />}
                {user && c.author.username !== user.username && (
                  <button onClick={() => setReporting(c.id)} className="hover:text-ink">Report</button>
                )}
                {c.canDelete && (
                  <button onClick={() => remove(c.id)} className="hover:text-error">Delete</button>
                )}
              </div>
            )}
            {depth < MAX_DEPTH - 1
              ? renderThread(c.id, depth + 1)
              : (children.get(c.id)?.length ?? 0) > 0 && <p className="mt-2 text-xs text-gold-text">{children.get(c.id)!.length} more replies</p>}
          </div>
        </div>
      </div>
    ));

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <button onClick={() => router.back()} className="self-start text-sm text-gold-text hover:underline">← Back</button>
      <PostCard key={post.id} post={post} linkToPost={false} onDeleted={() => router.push("/home")} />
      <Card className="flex flex-col gap-5 p-5">
        {post.commentsLocked && (
          <p className="flex items-center gap-2 rounded-[10px] bg-bg px-3 py-2.5 text-sm text-muted">
            <Icon d={icons.lock} size={16} /> Comments are turned off for this post{post.canModerate ? ". As an admin, you can still reply." : "."}
          </p>
        )}
        {user ? (
          canComment && <CommentBox postId={id} onDone={loadComments} />
        ) : (
          <p className="text-sm text-muted"><Link href="/login" className="text-gold-text underline">Sign in</Link> to comment.</p>
        )}
        {comments.length === 0 ? <p className="text-sm text-muted">No comments yet.</p> : renderThread("root", 0)}
      </Card>
      <ReportDialog target={reporting ? { type: "comment", id: reporting, label: "comment" } : null} onClose={() => setReporting(null)} />
    </div>
  );
}

function CommentBox({ postId, parentId, onDone, autoFocus }: { postId: string; parentId?: string; onDone: () => void; autoFocus?: boolean }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    const { error } = await api.POST("/v1/posts/{id}/comments", { params: { path: { id: postId } }, body: { body, parentId } });
    setBusy(false);
    if (error) return setError(errorMessage(error));
    setBody("");
    onDone();
  };
  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs text-muted" htmlFor={`c-${parentId ?? "root"}`}>
        {parentId ? "Your reply" : "Comment publicly. Questions help other shoppers too."}
      </label>
      <textarea id={`c-${parentId ?? "root"}`} autoFocus={autoFocus} value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={2000}
        className="w-full rounded-[10px] border border-stroke bg-bg px-3 py-2 text-[15px] outline-none focus:border-navy" />
      {error && <Alert>{error}</Alert>}
      <Button size="sm" className="self-end" onClick={send} disabled={busy || !body.trim()}>{parentId ? "REPLY" : "COMMENT"}</Button>
    </div>
  );
}

function ReplyBox(props: { postId: string; parentId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button onClick={() => setOpen(true)} className="hover:text-ink">Reply</button>;
  return (
    <div className="mt-2 w-full basis-full">
      <CommentBox {...props} autoFocus onDone={() => { setOpen(false); props.onDone(); }} />
    </div>
  );
}
