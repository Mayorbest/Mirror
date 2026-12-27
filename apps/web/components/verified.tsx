"use client";

import { useId } from "react";

export type Tick = "official" | "ceo" | "team" | "person" | "store";

const LABEL: Record<Tick, string> = {
  official: "Official Mirror account",
  ceo: "Verified · Founder & CEO of Mirror",
  team: "Verified · Mirror team",
  person: "Verified",
  store: "Verified store",
};

// The octagon cut every tick shares (64 × 64 grid), and its inner ring.
const OUTER = "21.28,6.13 42.72,6.13 57.87,21.28 57.87,42.72 42.72,57.87 21.28,57.87 6.13,42.72 6.13,21.28";
const INNER = "23.58,11.67 40.42,11.67 52.33,23.58 52.33,40.42 40.42,52.33 23.58,52.33 11.67,40.42 11.67,23.58";
const TABLE = "25.11,15.37 38.89,15.37 48.63,25.11 48.63,38.89 38.89,48.63 25.11,48.63 15.37,38.89 15.37,25.11";
const CHECK = "M22.5 32.5 L29 39 L42 25.5";
// The eight facets of the cut stones (CEO and team), top first, clockwise.
const FACETS = [
  "21.28,6.13 42.72,6.13 38.89,15.37 25.11,15.37",
  "42.72,6.13 57.87,21.28 48.63,25.11 38.89,15.37",
  "57.87,21.28 57.87,42.72 48.63,38.89 48.63,25.11",
  "57.87,42.72 42.72,57.87 38.89,48.63 48.63,38.89",
  "42.72,57.87 21.28,57.87 25.11,48.63 38.89,48.63",
  "21.28,57.87 6.13,42.72 15.37,38.89 25.11,48.63",
  "6.13,42.72 6.13,21.28 15.37,25.11 15.37,38.89",
  "6.13,21.28 21.28,6.13 25.11,15.37 15.37,25.11",
];
const GOLD_FACETS = ["#FFEDBD", "#F2CD7A", "#D9A441", "#B07A22", "#8A5A14", "#A8721F", "#CF9A3A", "#F6D688"];
const ONYX_FACETS = ["#596273", "#454D5C", "#323946", "#222832", "#161A21", "#1C2129", "#2C323D", "#4F5868"];

/** Mirror's verified tick. Shows nothing when `kind` is empty. */
export function VerifiedTick({ kind, size = 16, className = "" }: { kind?: string | null; size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  if (!kind || !(kind in LABEL)) return null;
  const k = kind as Tick;
  const gold = `g${id}`;
  const fill = `f${id}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={LABEL[k]} className={`inline-block shrink-0 align-[-0.15em] ${className}`}>
      <title>{LABEL[k]}</title>
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F6DC9A" /><stop offset="0.5" stopColor="#C18B2C" /><stop offset="1" stopColor="#8A5A14" />
        </linearGradient>
        {k === "official" && (
          <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1F4373" /><stop offset="1" stopColor="#0A1F3B" /></linearGradient>
        )}
        {k === "ceo" && (
          <linearGradient id={fill} x1="0.2" y1="0" x2="0.8" y2="1"><stop offset="0" stopColor="#3A4352" /><stop offset="1" stopColor="#11151C" /></linearGradient>
        )}
        {k === "team" && (
          <linearGradient id={fill} x1="0.2" y1="0" x2="0.8" y2="1"><stop offset="0" stopColor="#FFF0C4" /><stop offset="0.55" stopColor="#E7B95A" /><stop offset="1" stopColor="#B98226" /></linearGradient>
        )}
        {k === "store" && (
          <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2FB98F" /><stop offset="1" stopColor="#0B6E52" /></linearGradient>
        )}
        {k === "person" && (
          <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5596F7" /><stop offset="1" stopColor="#1D5BD0" /></linearGradient>
        )}
      </defs>

      {k === "official" && (
        <>
          <circle cx="32" cy="32" r="29" fill={`url(#${fill})`} stroke={`url(#${gold})`} strokeWidth="3" />
          <circle cx="32" cy="32" r="23.5" fill="none" stroke="#C18B2C" strokeOpacity="0.45" strokeWidth="0.8" />
          <path d="M21 43 V22 L32 35 L43 22 V43" fill="none" stroke={`url(#${gold})`} strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {(k === "ceo" || k === "team") && (
        <>
          {FACETS.map((pts, i) => <polygon key={i} points={pts} fill={(k === "ceo" ? ONYX_FACETS : GOLD_FACETS)[i]} />)}
          <polygon points={TABLE} fill={`url(#${fill})`} />
          <polygon points={OUTER} fill="none" stroke={k === "ceo" ? `url(#${gold})` : "#6E4610"} strokeWidth={k === "ceo" ? 2.4 : 1.2} strokeLinejoin="round" />
          <path d={CHECK} fill="none" stroke={k === "ceo" ? `url(#${gold})` : "#0D2745"} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {(k === "store" || k === "person") && (
        <>
          <polygon points={OUTER} fill={`url(#${fill})`} stroke={k === "store" ? "#075A43" : "#1648A8"} strokeWidth="1.2" strokeLinejoin="round" />
          <polygon points={INNER} fill="none" stroke="#FFFFFF" strokeOpacity="0.3" strokeWidth="1" />
          <path d={CHECK} fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

export const VERIFIED_LABEL = LABEL;
