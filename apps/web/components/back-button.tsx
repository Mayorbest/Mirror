"use client";

import { useRouter } from "next/navigation";
import { Icon, icons } from "./icons";

/** Goes back to where you came from; opened straight from a link (WhatsApp, Google), it goes Home instead. */
export function BackButton({ fallback = "/home", label = "Back" }: { fallback?: string; label?: string }) {
  const router = useRouter();
  const back = () => {
    const cameFromMirror = typeof document !== "undefined" && document.referrer.startsWith(window.location.origin);
    if (cameFromMirror && window.history.length > 1) router.back();
    else router.push(fallback);
  };
  return (
    <button type="button" onClick={back} title={label}
      className="inline-flex min-h-10 items-center gap-1 self-start rounded-full pr-3 pl-1.5 text-sm font-medium text-gold-text hover:bg-gold-tint">
      <Icon d={icons.left} size={18} />{label}
    </button>
  );
}
