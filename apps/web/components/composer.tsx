"use client";

import { useEffect, useRef, useState } from "react";
import { api, errorMessage, uploadImage, type Community, type Post } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Alert, Avatar, Button, Card } from "./ui";

export function Composer({ community, onPosted }: { community?: string; onPosted?: (p: Post) => void }) {
  const { user } = useSession();
  const [body, setBody] = useState("");
  const [media, setMedia] = useState<string[]>([]);
  const [target, setTarget] = useState(community ?? "");
  const [communities, setCommunities] = useState<Community[]>([]);
  const [busy, setBusy] = useState<"" | "upload" | "post">("");
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (community) return;
    api.GET("/v1/communities").then(({ data }) => data && setCommunities(data));
  }, [community]);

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

  const submit = async () => {
    setError(null);
    setBusy("post");
    const { data, error } = await api.POST("/v1/posts", {
      body: { body, media, community: target || undefined },
    });
    setBusy("");
    if (error || !data) return setError(errorMessage(error));
    setBody("");
    setMedia([]);
    onPosted?.(data);
  };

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
            rows={3}
            placeholder="Share a look, a find or your take…"
            className="w-full resize-y rounded-[10px] border border-stroke bg-bg px-3 py-2.5 text-[15px] outline-none focus:border-navy"
          />
          {media.length > 0 && (
            <div className="grid grid-cols-4 gap-2">
              {media.map((src) => (
                <div key={src} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" className="aspect-square w-full rounded-lg object-cover" />
                  <button aria-label="Remove image" onClick={() => setMedia((m) => m.filter((x) => x !== src))} className="absolute top-1 right-1 h-7 w-7 rounded-full bg-navy/80 text-sm text-white">
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          {error && <Alert>{error}</Alert>}
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => addImages(e.target.files)} />
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={media.length >= 4 || busy !== ""}>
              {busy === "upload" ? "Uploading…" : "Add photos"}
            </Button>
            {!community && (
              <>
                <label className="sr-only" htmlFor="compose-community">Post in</label>
                <select id="compose-community" value={target} onChange={(e) => setTarget(e.target.value)} className="min-h-9 rounded-full border border-stroke bg-white px-3 text-xs">
                  <option value="">My profile</option>
                  {communities.map((c) => (
                    <option key={c.slug} value={c.slug}>{c.name}</option>
                  ))}
                </select>
              </>
            )}
            <Button variant="gold" size="sm" className="ml-auto" onClick={submit} disabled={busy !== "" || (!body.trim() && media.length === 0)}>
              {busy === "post" ? "Posting…" : "POST"}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
