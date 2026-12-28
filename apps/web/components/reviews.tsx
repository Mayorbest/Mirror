"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorMessage, timeAgo, type Rating, type Review, type ReviewList } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Alert, Avatar, Button, Card, inputClass, Spinner } from "./ui";
import { VerifiedTick } from "./verified";


type Source = Review["source"];
/** How the reviewer got the product. "mirror" is only offered to someone with a delivered Mirror order. */
const SOURCES: { value: Source; label: string; tag: string }[] = [
  { value: "mirror", label: "I bought it on Mirror", tag: "" },
  { value: "in_person", label: "I bought it from the seller in person", tag: "Bought in person" },
  { value: "online", label: "I bought it from the seller online, not on Mirror", tag: "Bought elsewhere" },
  { value: "gift", label: "I got it as a gift", tag: "Got it as a gift" },
  { value: "other", label: "Other", tag: "" },
];

const STAR = "M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z";

/** Read-only stars, e.g. 4.5 → four and a half gold stars. */
export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5 stars`} role="img">
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - (i - 1)));
        return (
          <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
            <defs><linearGradient id={`s${i}-${Math.round(fill * 100)}`}><stop offset={fill} stopColor="#C18B2C" /><stop offset={fill} stopColor="#D3D8E0" /></linearGradient></defs>
            <path d={STAR} fill={`url(#s${i}-${Math.round(fill * 100)})`} />
          </svg>
        );
      })}
    </span>
  );
}

/** "★ 4.8 (12)" next to a price or store name; nothing when there are no reviews. */
export function RatingBadge({ rating, href, size = 14 }: { rating?: Rating | null; href?: string; size?: number }) {
  if (!rating || rating.count === 0) return null;
  const inner = (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <Stars value={rating.average} size={size} />
      <b className="text-heading">{rating.average.toFixed(1)}</b>
      <span className="text-muted">({rating.count} {rating.count === 1 ? "review" : "reviews"})</span>
    </span>
  );
  return href ? <a href={href} className="hover:underline">{inner}</a> : inner;
}

function StarPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [hover, setHover] = useState(0);
  const labels = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];
  const shown = hover || value;
  return (
    <div className="flex items-center gap-3">
      <div role="radiogroup" aria-label="Your rating" className="flex" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} title={labels[n]}
            onClick={() => onChange(n)} onMouseEnter={() => setHover(n)} className="flex h-11 w-10 items-center justify-center">
            <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} fill={n <= shown ? "#C18B2C" : "#D3D8E0"} /></svg>
          </button>
        ))}
      </div>
      <span className="text-sm font-semibold text-heading">{labels[shown]}</span>
    </div>
  );
}

export function Reviews({ productId, onRating }: { productId: string; onRating?: (r: Rating) => void }) {
  const { user } = useSession();
  const [data, setData] = useState<ReviewList | null>(null);
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [source, setSource] = useState<Source | "">("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replying, setReplying] = useState<string | null>(null);
  const [reply, setReply] = useState("");

  useEffect(() => {
    api.GET("/v1/products/{id}/reviews", { params: { path: { id: productId } } }).then(({ data }) => {
      setData(data ?? null);
      // A seller's "review link" ends in #write-review: open the form straight away.
      if (data?.canReview && !data.mine && window.location.hash === "#write-review") {
        setSource(data.boughtHere ? "mirror" : "");
        setEditing(true);
        document.getElementById("reviews")?.scrollIntoView({ behavior: "smooth" });
      }
    });
  }, [productId, user]);

  const take = (d: ReviewList) => { setData(d); onRating?.(d.rating); };

  const startEdit = () => {
    setRating(data?.mine?.rating ?? 0);
    setBody(data?.mine?.body ?? "");
    setSource(data?.mine?.source ?? (data?.boughtHere ? "mirror" : ""));
    setError(null);
    setEditing(true);
  };
  const save = async () => {
    if (!rating) return setError("Pick 1 to 5 stars.");
    if (!source) return setError("Tell us how you got it.");
    setBusy(true);
    setError(null);
    const { data: d, error } = await api.PUT("/v1/products/{id}/reviews/me", { params: { path: { id: productId } }, body: { rating, body, source } });
    setBusy(false);
    if (error || !d) return setError(errorMessage(error));
    take(d);
    setEditing(false);
  };
  const remove = async () => {
    if (!confirm("Delete your review?")) return;
    const { data: d } = await api.DELETE("/v1/products/{id}/reviews/me", { params: { path: { id: productId } } });
    if (d) take(d);
    setEditing(false);
  };
  const sendReply = async (r: Review) => {
    setBusy(true);
    const { data: d, error } = await api.PUT("/v1/product-reviews/{id}/reply", { params: { path: { id: r.id } }, body: { reply } });
    setBusy(false);
    if (error || !d) return alert(errorMessage(error));
    take(d);
    setReplying(null);
  };
  const adminRemove = async (r: Review) => {
    if (!confirm(`Remove @${r.author.username}'s review for breaking the rules?`)) return;
    const { error } = await api.DELETE("/v1/product-reviews/{id}", { params: { path: { id: r.id } } });
    if (error) return alert(errorMessage(error));
    const { data: d } = await api.GET("/v1/products/{id}/reviews", { params: { path: { id: productId } } });
    if (d) take(d);
  };

  const copyLink = async () => {
    const link = `${window.location.origin}/product/${productId}#write-review`;
    try {
      if (navigator.share) await navigator.share({ title: "Review my product on Mirror", text: "Thanks for buying from me! Please leave a quick review on Mirror:", url: link });
      else { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    } catch { /* closed the share sheet */ }
  };

  if (!data) return <Card className="p-5"><Spinner /></Card>;
  const total = data.rating.count;

  return (
    <div id="reviews" className="scroll-mt-24">
    <Card className="flex flex-col gap-5 p-5">
      <h2 className="font-heading text-lg font-semibold text-heading">Reviews {total > 0 && <span className="text-muted">({total})</span>}</h2>

      {total > 0 && (
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex flex-col items-start">
            <span className="font-heading text-4xl font-semibold text-heading">{data.rating.average.toFixed(1)}</span>
            <Stars value={data.rating.average} size={16} />
          </div>
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            {[5, 4, 3, 2, 1].map((n) => {
              const c = data.breakdown[n - 1] ?? 0;
              return (
                <div key={n} className="flex items-center gap-2 text-xs text-muted">
                  <span className="w-6">{n}★</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-stroke"><span className="block h-full rounded-full bg-gold" style={{ width: `${(c / total) * 100}%` }} /></span>
                  <span className="w-6 text-right">{c}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {data.canReview && !editing && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-bg p-4">
          <p className="text-sm text-ink">{data.mine ? "You reviewed this product." : data.boughtHere ? "You bought this on Mirror. How was it?" : "Have you bought or used this? Tell others how it was."}</p>
          <Button size="sm" variant={data.mine ? "outline" : "gold"} onClick={startEdit}>{data.mine ? "Edit your review" : "Write a review"}</Button>
        </div>
      )}
      {editing && (
        <div className="flex flex-col gap-3 rounded-xl border border-stroke p-4">
          <StarPicker value={rating} onChange={setRating} />
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-semibold text-heading">How did you get it?</span>
            <select value={source} onChange={(e) => setSource(e.target.value as Source)} className={inputClass}>
              <option value="" disabled>Choose one</option>
              {SOURCES.filter((o) => o.value !== "mirror" || data.boughtHere).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={3}
            placeholder="What did you like? How was the fit, fabric and delivery?" className={`${inputClass} py-2`} />
          {error && <Alert>{error}</Alert>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">Reviews are public and show your name.</p>
            <div className="flex gap-2">
              {data.mine && <Button size="sm" variant="ghost" onClick={remove}>Delete</Button>}
              <Button size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
              <Button size="sm" variant="gold" onClick={save} disabled={busy}>{busy ? "Saving…" : "Post review"}</Button>
            </div>
          </div>
        </div>
      )}
      {!user && (
        <p className="text-sm text-muted"><Link href={`/login?next=/product/${productId}%23write-review`} className="font-semibold text-heading underline">Sign in</Link> to write a review.</p>
      )}
      {data.canReply && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-bg p-4">
          <p className="max-w-md text-sm text-ink">Sold this to someone in person or on WhatsApp? Send them this link so they can review it here.</p>
          <Button size="sm" variant="outline" onClick={copyLink}>{copied ? "Link copied" : "Share review link"}</Button>
        </div>
      )}
      {data.verified > 0 && data.verified < total && (
        <p className="text-xs text-muted">{data.verified} of {total} reviews are from verified Mirror buyers.</p>
      )}

      {data.reviews.length === 0 ? (
        <p className="text-sm text-muted">No reviews yet.{data.canReply ? " Reviews from your customers will appear here, and you can reply to each one." : ""}</p>
      ) : (
        <div className="flex flex-col divide-y divide-stroke">
          {data.reviews.map((r) => (
            <div key={r.id} className="flex gap-3 py-4 first:pt-0">
              <Avatar src={r.author.avatarUrl} name={r.author.displayName || r.author.username} size={36} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 text-sm">
                  <Link href={`/u/${r.author.username}`} className="inline-flex items-center gap-1 font-semibold text-heading hover:underline">
                    {r.author.displayName || r.author.username}<VerifiedTick kind={r.author.verified} size={13} />
                  </Link>
                  {r.verifiedBuyer ? (
                    <span className="rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-bold text-success">VERIFIED BUYER</span>
                  ) : SOURCES.find((o) => o.value === r.source)?.tag ? (
                    <span className="rounded-full bg-stroke px-2 py-0.5 text-[10px] font-bold text-muted uppercase">{SOURCES.find((o) => o.value === r.source)!.tag}</span>
                  ) : null}
                  <span className="text-xs text-muted">{timeAgo(r.createdAt)}{r.updatedAt !== r.createdAt ? " · edited" : ""}</span>
                </p>
                <div className="mt-1"><Stars value={r.rating} /></div>
                {r.body && <p className="mt-1.5 text-sm whitespace-pre-line text-ink">{r.body}</p>}
                {r.sellerReply && (
                  <div className="mt-3 rounded-lg bg-bg p-3 text-sm">
                    <p className="text-xs font-bold tracking-wide text-gold-text">REPLY FROM THE SELLER</p>
                    <p className="mt-1 whitespace-pre-line text-ink">{r.sellerReply}</p>
                  </div>
                )}
                <div className="mt-2 flex gap-3 text-xs font-semibold text-muted">
                  {data.canReply && replying !== r.id && (
                    <button onClick={() => { setReplying(r.id); setReply(r.sellerReply ?? ""); }} className="hover:text-ink">{r.sellerReply ? "Edit reply" : "Reply"}</button>
                  )}
                  {data.canModerate && <button onClick={() => adminRemove(r)} className="hover:text-error">Remove</button>}
                </div>
                {replying === r.id && (
                  <div className="mt-2 flex flex-col gap-2">
                    <textarea value={reply} onChange={(e) => setReply(e.target.value)} maxLength={1000} rows={2} placeholder="Thank them, or explain what you'll do…" className={`${inputClass} py-2`} />
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setReplying(null)}>Cancel</Button>
                      <Button size="sm" onClick={() => sendReply(r)} disabled={busy}>{reply.trim() ? "Post reply" : "Remove reply"}</Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
    </div>
  );
}
