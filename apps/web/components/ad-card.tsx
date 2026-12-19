"use client";

import { useEffect, useRef } from "react";
import { api, API_URL } from "@/lib/api";
import type { Schemas } from "@mirror/api-client";
import { Card } from "./ui";

/** A sponsored item in a feed. Counts one impression when it is half on screen. */
export function AdCard({ ad }: { ad: Schemas["SponsoredAd"] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let counted = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !counted) {
          counted = true;
          api.POST("/v1/ads/{id}/impression", { params: { path: { id: ad.id } } });
          io.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ad.id]);

  return (
    <Card className="overflow-hidden">
      <div ref={ref}>
        <a href={`${API_URL}/v1/ads/${ad.id}/click`} target="_blank" rel="noopener sponsored" className="block">
          <div className="flex items-center justify-between px-4 pt-3 pb-2">
            <span className="text-sm font-medium">{ad.advertiser}</span>
            <span className="text-[11px] tracking-[0.15em] text-muted uppercase">Sponsored</span>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={ad.imageUrl} alt="" loading="lazy" className="max-h-[420px] w-full bg-bg object-cover" />
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0">
              <p className="font-heading font-semibold">{ad.title}</p>
              {ad.body && <p className="text-sm text-muted">{ad.body}</p>}
            </div>
            <span className="shrink-0 rounded-full bg-navy px-4 py-2 text-xs font-bold text-on-navy">VIEW</span>
          </div>
        </a>
      </div>
    </Card>
  );
}
