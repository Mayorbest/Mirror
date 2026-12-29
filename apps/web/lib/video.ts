"use client";

import { api, errorMessage, uploadImage } from "./api";

// Video posts: picked on the phone, checked here (type, size, length), a still taken for the
// cover, then sent straight to Mirror's video storage (Cloudflare R2) with a one-time link.

export type VideoLimits = { enabled: boolean; maxBytes: number; maxSeconds: number };
let limits: Promise<VideoLimits> | null = null;

export function videoLimits(): Promise<VideoLimits> {
  limits ??= api.GET("/v1/media/video").then(({ data }) => data ?? { enabled: false, maxBytes: 0, maxSeconds: 0 }).catch(() => ({ enabled: false, maxBytes: 0, maxSeconds: 0 }));
  return limits;
}

const TYPES: Record<string, "video/mp4" | "video/quicktime" | "video/webm"> = {
  "video/mp4": "video/mp4", "video/quicktime": "video/quicktime", "video/webm": "video/webm",
};

/** Reads a video's length and takes a still about half a second in, for the cover. */
export function readVideo(file: File): Promise<{ seconds: number; poster: Blob | null }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.playsInline = true;
    v.src = url;
    const done = (r: { seconds: number; poster: Blob | null }) => { URL.revokeObjectURL(url); resolve(r); };
    v.onerror = () => { URL.revokeObjectURL(url); reject(new Error("This video is in a format browsers can't play (often HEVC or ProRes from editing and AI apps). Save or export it as MP4 (H.264) and try again.")); };
    v.onloadedmetadata = () => {
      const seconds = v.duration;
      if (!isFinite(seconds)) return done({ seconds: 0, poster: null });
      v.currentTime = Math.min(0.5, seconds / 2);
    };
    v.onseeked = () => {
      const w = Math.min(1080, v.videoWidth || 720);
      const h = Math.round(w * ((v.videoHeight || 1280) / (v.videoWidth || 720)));
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      if (!ctx) return done({ seconds: v.duration, poster: null });
      ctx.drawImage(v, 0, 0, w, h);
      c.toBlob((b) => done({ seconds: v.duration, poster: b }), "image/jpeg", 0.82);
    };
  });
}

export type ReadyVideo = { url: string; poster?: string; seconds: number };

/** Checks, uploads and returns what a post needs. onProgress gets 0–1. */
export async function uploadVideo(file: File, onProgress: (p: number) => void): Promise<ReadyVideo> {
  const lim = await videoLimits();
  if (!lim.enabled) throw new Error("Video uploads aren't switched on yet.");
  const type = TYPES[file.type];
  if (!type) throw new Error("Use an MP4, MOV or WebM video.");
  if (file.size > lim.maxBytes) throw new Error(`Videos can be up to ${Math.round(lim.maxBytes / 1048576)} MB. Try a shorter clip, or record at 720p.`);
  const { seconds, poster } = await readVideo(file);
  if (seconds > lim.maxSeconds + 0.5) throw new Error(`Videos can be up to ${lim.maxSeconds} seconds. This one is ${Math.round(seconds)}.`);

  const { data, error } = await api.POST("/v1/media/video", { body: { contentType: type, size: file.size } });
  if (error || !data) throw new Error(errorMessage(error));

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", data.uploadUrl);
    for (const [k, v] of Object.entries(data.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("The upload didn't go through. Try again.")));
    xhr.onerror = () => reject(new Error("The upload stopped. Check your connection and try again."));
    xhr.send(file);
  });
  onProgress(1);

  let posterUrl: string | undefined;
  if (poster) {
    try {
      posterUrl = await uploadImage(new File([poster], "cover.jpg", { type: "image/jpeg" }));
    } catch {
      // No cover is fine: the player shows the first frame instead.
    }
  }
  return { url: data.url, poster: posterUrl, seconds: Math.max(1, Math.round(seconds)) };
}
