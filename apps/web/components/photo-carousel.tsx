"use client";

import { useEffect, useRef, useState } from "react";
import { Icon, icons } from "./icons";

/**
 * Product photos as a slideshow: swipe on phones, arrows on computers, dots and thumbnails
 * to jump. Tapping a photo opens it full screen (onOpen).
 */
export function PhotoCarousel({ images, alt, dim = false, onOpen }: { images: string[]; alt: string; dim?: boolean; onOpen: (i: number) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);

  // Follow the photo in view while swiping.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setShown(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    const n = (i + images.length) % images.length;
    el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  };

  const many = images.length > 1;
  return (
    <div className="flex flex-col gap-2">
      <div className="group relative overflow-hidden rounded-card border border-stroke bg-field"
        onKeyDown={(e) => { if (e.key === "ArrowRight") go(shown + 1); if (e.key === "ArrowLeft") go(shown - 1); }}>
        <div ref={track} className="snap-gallery flex aspect-[4/5] overflow-x-auto" aria-roledescription="carousel" aria-label="Product photos">
          {images.map((src, i) => (
            <button key={src} onClick={() => onOpen(i)} className="relative h-full w-full shrink-0" aria-label={`Photo ${i + 1} of ${images.length}, view full screen`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={i === 0 ? alt : ""} loading={i === 0 ? "eager" : "lazy"} draggable={false}
                className={`h-full w-full object-cover ${dim ? "opacity-70 grayscale" : ""}`} />
            </button>
          ))}
        </div>
        {many && (
          <>
            <button onClick={() => go(shown - 1)} aria-label="Previous photo"
              className="absolute top-1/2 left-3 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-navy shadow md:flex md:opacity-0 md:transition md:group-hover:opacity-100 md:focus-visible:opacity-100">
              <Icon d={icons.left} size={18} />
            </button>
            <button onClick={() => go(shown + 1)} aria-label="Next photo"
              className="absolute top-1/2 right-3 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-navy shadow md:flex md:opacity-0 md:transition md:group-hover:opacity-100 md:focus-visible:opacity-100">
              <Icon d={icons.right} size={18} />
            </button>
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
              {images.map((_, i) => (
                <span key={i} className={`h-1.5 rounded-full transition-all ${i === shown ? "w-5 bg-white" : "w-1.5 bg-white/60"}`} />
              ))}
            </div>
            <span className="absolute top-3 right-3 rounded-full bg-ink/70 px-2.5 py-1 text-xs font-semibold text-bg">{shown + 1}/{images.length}</span>
          </>
        )}
      </div>
      {many && (
        <div className="chip-row flex gap-2 overflow-x-auto pb-1">
          {images.map((src, i) => (
            <button key={src} onClick={() => go(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === shown}
              className={`h-20 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${i === shown ? "border-gold" : "border-transparent opacity-70"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
