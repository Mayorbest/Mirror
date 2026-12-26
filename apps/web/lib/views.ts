"use client";

import { useEffect, type RefObject } from "react";
import { api } from "./api";

// Post views: a post counts as seen once at least half of it has been on screen for a
// second. Views are sent in small batches (one server call every few seconds at most),
// and each post is sent only once per visit. The server keeps one view per person.
const sent = new Set<string>();
const queue = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  if (queue.size === 0) return;
  const ids = Array.from(queue).slice(0, 50);
  ids.forEach((id) => queue.delete(id));
  api.POST("/v1/posts/views", { body: { ids } }).catch(() => undefined);
  if (queue.size) timer = setTimeout(flush, 5000);
}

function add(id: string) {
  if (sent.has(id)) return;
  sent.add(id);
  queue.add(id);
  if (!timer) timer = setTimeout(flush, 5000);
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}

export function useCountView(ref: RefObject<HTMLElement | null>, id: string, enabled: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el || sent.has(id) || typeof IntersectionObserver === "undefined") return;
    let wait: ReturnType<typeof setTimeout> | null = null;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          wait ??= setTimeout(() => { add(id); io.disconnect(); }, 1000);
        } else if (wait) {
          clearTimeout(wait);
          wait = null;
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => { io.disconnect(); if (wait) clearTimeout(wait); };
  }, [ref, id, enabled]);
}
