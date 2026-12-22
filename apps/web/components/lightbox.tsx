"use client";

import { useEffect, useState } from "react";
import { Icon, icons } from "./icons";

/** Full-screen photo viewer with next/previous, swipe and Save. */
export function Lightbox({ images, start, onClose }: { images: string[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const [touchX, setTouchX] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const go = (d: number) => setI((n) => (n + d + images.length) % images.length);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setI((n) => (n + 1) % images.length);
      if (e.key === "ArrowLeft") setI((n) => (n - 1 + images.length) % images.length);
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [images.length, onClose]);

  // Downloads the photo. If the browser can't fetch it directly, opens it so it can be saved from there.
  const save = async () => {
    setSaving(true);
    const src = images[i];
    try {
      const res = await fetch(src, { mode: "cors" });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `mirror-${src.split("/").pop()?.split("?")[0] || "photo.jpg"}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch {
      window.open(src, "_blank", "noopener");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Photo viewer" className="fixed inset-0 z-50 flex flex-col bg-[#04080f] text-white"
      onClick={onClose}
      onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX === null) return;
        const dx = e.changedTouches[0].clientX - touchX;
        if (Math.abs(dx) > 50 && images.length > 1) go(dx < 0 ? 1 : -1);
        setTouchX(null);
      }}>
      <div className="flex items-center justify-between p-3" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"><Icon d={icons.close} /></button>
        {images.length > 1 && <span className="text-sm text-white/70">{i + 1} / {images.length}</span>}
        <button onClick={save} disabled={saving} className="flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-semibold hover:bg-white/20">
          <Icon d={icons.download} size={18} /> {saving ? "Saving…" : "Save"}
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={images[i]} alt="" className="max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />
        {images.length > 1 && (
          <>
            <button aria-label="Previous photo" onClick={(e) => { e.stopPropagation(); go(-1); }} className="absolute left-3 hidden h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 sm:flex"><Icon d={icons.left} /></button>
            <button aria-label="Next photo" onClick={(e) => { e.stopPropagation(); go(1); }} className="absolute right-3 hidden h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 sm:flex"><Icon d={icons.right} /></button>
          </>
        )}
      </div>
    </div>
  );
}
