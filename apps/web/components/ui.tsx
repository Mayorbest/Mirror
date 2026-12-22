"use client";

import Link from "next/link";
import { forwardRef } from "react";

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "gold" | "navy" | "outline" | "ghost" | "danger";
  size?: "sm" | "md";
};

const variants = {
  gold: "bg-gold text-on-gold hover:brightness-95",
  navy: "bg-heading text-bg hover:opacity-90", // navy in light mode, white in dark mode
  outline: "border border-stroke bg-field text-ink hover:bg-bg",
  ghost: "text-muted hover:bg-bg hover:text-ink",
  danger: "border border-error bg-field text-error hover:bg-error/5",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "navy", size = "md", className = "", ...props },
  ref,
) {
  const sizing = size === "sm" ? "min-h-9 px-4 text-xs" : "min-h-11 px-5 text-sm";
  return (
    <button
      ref={ref}
      className={`inline-flex items-center justify-center gap-2 rounded-full font-bold tracking-wide transition disabled:cursor-not-allowed disabled:opacity-50 ${sizing} ${variants[variant]} ${className}`}
      {...props}
    />
  );
});

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-card border border-stroke bg-card ${className}`}>{children}</div>;
}

export function Avatar({ src, name, size = 40 }: { src?: string | null; name: string; size?: number }) {
  const initials = name.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-gold-tint font-heading font-semibold text-gold-text"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-bold tracking-wide text-ink">{label}</span>
      {children}
      {hint && !error && <span className="text-xs text-muted">{hint}</span>}
      {error && <span className="text-xs text-error">{error}</span>}
    </label>
  );
}

export const inputClass =
  "min-h-12 w-full rounded-[10px] border border-stroke bg-field px-3.5 text-[15px] text-ink outline-none focus:border-heading focus:ring-2 focus:ring-heading/15";

export function Alert({ children, tone = "error" }: { children: React.ReactNode; tone?: "error" | "info" | "success" }) {
  const tones = {
    error: "border-error/30 bg-error/5 text-error",
    info: "border-gold/40 bg-gold-tint text-ink",
    success: "border-success/30 bg-success/5 text-success",
  };
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-[10px] border px-4 py-3 text-sm ${tones[tone]}`}>
      {children}
    </div>
  );
}

export function Kicker({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] font-medium tracking-[0.2em] text-gold-text uppercase">{children}</p>;
}

export function PageTitle({ children }: { children: React.ReactNode }) {
  return <h1 className="font-heading text-2xl font-semibold text-heading md:text-3xl">{children}</h1>;
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <Card className="px-6 py-10 text-center">
      <p className="font-heading text-lg font-semibold text-heading">{title}</p>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
    </Card>
  );
}

export function Spinner() {
  return (
    <div className="flex justify-center py-10" role="status" aria-label="Loading">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-stroke border-t-heading" />
    </div>
  );
}

export function TextLink(props: React.ComponentProps<typeof Link>) {
  return <Link {...props} className={`font-medium text-gold-text hover:underline ${props.className ?? ""}`} />;
}
