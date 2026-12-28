"use client";

import { useEffect, useRef, useState } from "react";
import { api, errorMessage, uploadImage, type Community, type Post, type TagCount } from "@/lib/api";
import { uploadVideo, videoLimits, type ReadyVideo } from "@/lib/video";
import { useSession } from "@/lib/session";
import { Icon, icons } from "./icons";
import { QuotedPost } from "./quoted-post";
import { Alert, Avatar, Button, Card } from "./ui";

const MAX_TAGS = 5;
const STARTER_TAGS = ["ootd", "asoebi", "owambe", "native", "streetwear", "thrift", "tailoring", "fyb", "detty_december", "lagos"];

function cleanTag(t: string) {
  return t.trim().replace(/^#/, "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 30);
}

/** Pick up to five tags: tap suggestions or type your own. */
export function TagPicker({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [text, setText] = useState("");
  const [suggested, setSuggested] = useState<TagCount[]>([]);
  const full = tags.length >= MAX_TAGS;

  useEffect(() => {
    const q = cleanTag(text);
    const t = setTimeout(() => {
      api.GET("/v1/tags", { params: { query: { q: q || undefined } } }).then(({ data }) => setSuggested(data ?? []));
    }, 200);
    return () => clearTimeout(t);
  }, [text]);

  const add = (raw: string) => {
    const t = cleanTag(raw);
    if (!t || tags.includes(t) || full) return;
    onChange([...tags, t]);
    setText("");
  };
  const options = Array.from(new Set([...suggested.map((s) => s.tag), ...(text ? [] : STARTER_TAGS)]))
    .filter((t) => !tags.includes(t))
    .slice(0, 10);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-[10px] border border-stroke bg-bg px-2 py-1.5 focus-within:border-heading">
        <Icon d={icons.hash} size={16} className="ml-1 text-muted" />
        {tags.map((t) => (
          <span key={t} className="flex items-center gap-1 rounded-full bg-gold-tint px-2.5 py-1 text-xs font-semibold text-gold-text">
            #{t}
            <button type="button" aria-label={`Remove #${t}`} onClick={() => onChange(tags.filter((x) => x !== t))} className="-mr-1 h-5 w-5 rounded-full leading-none hover:bg-gold/20">×</button>
          </span>
        ))}
        {!full && (
          <input
            aria-label="Add a tag"
            value={text}
            onChange={(e) => {
              const v = e.target.value;
              if (/[\s,]$/.test(v)) add(v);
              else setText(v);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add(text);
              } else if (e.key === "Backspace" && !text && tags.length) {
                onChange(tags.slice(0, -1));
              }
            }}
            placeholder={tags.length ? "Add another" : "Add tags, e.g. fyb, asoebi"}
            className="min-w-[8rem] flex-1 bg-transparent py-1 text-sm outline-none"
          />
        )}
      </div>
      {!full && options.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Suggested tags">
          {options.map((t) => (
            <button key={t} type="button" onClick={() => add(t)} className="rounded-full border border-stroke bg-field px-2.5 py-1 text-xs text-muted hover:border-gold hover:text-ink">
              #{t}
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-muted">{tags.length}/{MAX_TAGS} tags. #hashtags you write in the post count too.</p>
    </div>
  );
}

export function Composer({ community, quote, onPosted }: { community?: string; quote?: Post; onPosted?: (p: Post) => void }) {
  const { user } = useSession();
  const [body, setBody] = useState("");
  const [media, setMedia] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [sensitive, setSensitive] = useState(false);
  const [target, setTarget] = useState(community ?? "");
  const [communities, setCommunities] = useState<Community[]>([]);
  const [busy, setBusy] = useState<"" | "upload" | "post">("");
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const [videosOn, setVideosOn] = useState(false);
  const [video, setVideo] = useState<{ preview: string; progress: number; ready?: ReadyVideo } | null>(null);
  useEffect(() => { videoLimits().then((l) => setVideosOn(l.enabled)); }, []);

  useEffect(() => {
    api.GET("/v1/communities").then(({ data }) => {
      if (!data) return;
      // Communities you can post in, yours first.
      const usable = data.filter((c) => c.canPost);
      usable.sort((a, b) => Number(b.isMember) - Number(a.isMember) || a.name.localeCompare(b.name));
      setCommunities(usable);
    });
  }, []);

  if (!user) return null;

  const addImages = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    setBusy("upload");
    try {
      const room = 4 - media.length;
      const urls = await Promise.all(Array.from(files).slice(0, room).map(uploadImage));
      setMedia((m) => [...m, ...urls]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const addVideo = async (files: FileList | null) => {
    const file = files?.[0];
    if (videoRef.current) videoRef.current.value = "";
    if (!file) return;
    setError(null);
    const preview = URL.createObjectURL(file);
    setVideo({ preview, progress: 0 });
    setBusy("upload");
    try {
      const ready = await uploadVideo(file, (progress) => setVideo((v) => (v ? { ...v, progress } : v)));
      setVideo({ preview, progress: 1, ready });
    } catch (e) {
      URL.revokeObjectURL(preview);
      setVideo(null);
      setError(errorMessage(e));
    } finally {
      setBusy("");
    }
  };
  const removeVideo = () => {
    if (video) URL.revokeObjectURL(video.preview);
    setVideo(null);
  };

  const submit = async () => {
    setError(null);
    setBusy("post");
    const { data, error } = await api.POST("/v1/posts", {
      body: { body, media, tags, community: target || undefined, quoteOf: quote?.id, sensitive, video: video?.ready },
    });
    setBusy("");
    if (error || !data) return setError(errorMessage(error));
    setBody("");
    setMedia([]);
    removeVideo();
    setTags([]);
    setSensitive(false);
    onPosted?.(data);
  };

  const selected = communities.find((c) => c.slug === target);
  const canSubmit = busy === "" && (!video || !!video.ready) && (body.trim() !== "" || media.length > 0 || !!video?.ready || !!quote);

  return (
    <Card className="p-4">
      <div className="flex gap-3">
        <Avatar src={user.avatarUrl} name={user.displayName || user.username} />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <label className="sr-only" htmlFor="compose">Write a post</label>
          <textarea
            id="compose"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={3000}
            rows={quote ? 2 : 4}
            placeholder={quote ? "Add your thoughts (optional)" : "Share a look, a find or your take… Use @ to mention someone."}
            className="w-full resize-y rounded-[10px] border border-stroke bg-bg px-3 py-2.5 text-[15px] outline-none focus:border-heading"
          />
          {quote && <QuotedPost post={quote} />}
          {media.length > 0 && (
            <div className="grid grid-cols-4 gap-2">
              {media.map((src) => (
                <div key={src} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" className="aspect-square w-full rounded-lg object-cover" />
                  <button aria-label="Remove image" onClick={() => setMedia((m) => m.filter((x) => x !== src))} className="absolute top-1 right-1 h-7 w-7 rounded-full bg-navy/80 text-sm text-white">×</button>
                </div>
              ))}
            </div>
          )}
          {video && (
            <div className="relative overflow-hidden rounded-lg bg-black">
              <video src={video.preview} controls playsInline muted className="max-h-80 w-full" />
              {!video.ready && (
                <div className="absolute inset-x-0 bottom-0 bg-navy/85 px-3 py-2 text-xs font-semibold text-white">
                  Uploading video… {Math.round(video.progress * 100)}%
                  <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-white/25"><span className="block h-full bg-gold transition-[width]" style={{ width: `${video.progress * 100}%` }} /></span>
                </div>
              )}
              <button aria-label="Remove video" onClick={removeVideo} disabled={!video.ready} className="absolute top-2 right-2 h-8 w-8 rounded-full bg-navy/80 text-white disabled:opacity-50">×</button>
            </div>
          )}
          <TagPicker tags={tags} onChange={setTags} />
          <label className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-stroke bg-bg px-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">Contains revealing content</span>
              <span className="block text-xs text-muted">Swimwear, lingerie, sheer outfits and similar. Adults still see it normally; it&apos;s hidden from younger members. Nudity isn&apos;t allowed.</span>
            </span>
            <input type="checkbox" role="switch" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} className="peer sr-only" />
            <span aria-hidden="true" className="relative mt-0.5 h-7 w-12 shrink-0 rounded-full bg-muted/40 transition peer-checked:bg-gold peer-focus-visible:ring-2 peer-focus-visible:ring-gold after:absolute after:top-1 after:left-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5" />
          </label>
          {error && <Alert>{error}</Alert>}
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => addImages(e.target.files)} />
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={media.length >= 4 || !!video || busy !== ""}>
              <Icon d={icons.image} size={16} /> {busy === "upload" && !video ? "Uploading…" : "Photos"}
            </Button>
            {videosOn && !quote && (
              <>
                <input ref={videoRef} type="file" accept="video/mp4,video/quicktime,video/webm" hidden onChange={(e) => addVideo(e.target.files)} />
                <Button variant="outline" size="sm" onClick={() => videoRef.current?.click()} disabled={media.length > 0 || !!video || busy !== ""} title="Up to 60 seconds and 50 MB">
                  <Icon d={icons.video} size={16} /> Video
                </Button>
              </>
            )}
            {!community && (
              <>
                <label className="sr-only" htmlFor="compose-community">Post in</label>
                <select id="compose-community" value={target} onChange={(e) => setTarget(e.target.value)} className="min-h-9 max-w-[12rem] rounded-full border border-stroke bg-field px-3 text-xs">
                  <option value="">My profile</option>
                  {communities.map((c) => (
                    <option key={c.slug} value={c.slug}>{c.name}{c.visibility === "private" ? " (private)" : ""}</option>
                  ))}
                </select>
              </>
            )}
            <Button variant="gold" size="sm" className="ml-auto" onClick={submit} disabled={!canSubmit}>
              {busy === "post" ? "Posting…" : quote ? "QUOTE" : "POST"}
            </Button>
          </div>
          {selected?.visibility === "private" && <p className="text-xs text-muted">Only members of {selected.name} will see this post.</p>}
        </div>
      </div>
    </Card>
  );
}
