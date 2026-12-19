"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Logo, LogoMark } from "./logo";

const icons = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  explore: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z",
  communities: "M17 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M10 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8M21 20v-2a4 4 0 0 0-3-3.9M16 2.1a4 4 0 0 1 0 7.8",
  bell: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 9 4.6V4a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 19.4 9H20a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-.5 2z",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  plus: "M12 5v14M5 12h14",
};

function Icon({ d, className = "" }: { d: string; className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={d} />
    </svg>
  );
}

function useUnread(enabled: boolean) {
  const [unread, setUnread] = useState(0);
  const pathname = usePathname();
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = () =>
      api.GET("/v1/notifications").then(({ data }) => {
        if (!cancelled && data) setUnread(data.unread);
      });
    load();
    const t = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [enabled, pathname]);
  return unread;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useSession();
  const pathname = usePathname();
  const unread = useUnread(!!user);

  const links = [
    { href: "/home", label: "Home", icon: icons.home },
    { href: "/explore", label: "Explore", icon: icons.explore },
    { href: "/communities", label: "Communities", icon: icons.communities },
    ...(user
      ? [
          { href: "/notifications", label: "Notifications", icon: icons.bell, badge: unread },
          { href: `/u/${user.username}`, label: "Profile", icon: icons.user },
          { href: "/settings", label: "Settings", icon: icons.settings },
        ]
      : []),
    ...(user?.role === "admin" ? [{ href: "/admin", label: "Admin", icon: icons.shield }] : []),
  ];
  const active = (href: string) => pathname.startsWith(href);

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <nav aria-label="Main" className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-1 bg-navy px-4 py-6 text-on-navy md:flex">
        <Link href={user ? "/home" : "/"} className="mb-6 px-2">
          <Logo />
        </Link>
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm ${active(l.href) ? "bg-white/10 font-medium" : "text-on-navy-muted hover:bg-white/5 hover:text-on-navy"}`}
          >
            <Icon d={l.icon} />
            <span className="flex-1">{l.label}</span>
            {"badge" in l && l.badge ? (
              <span className="rounded-full bg-gold px-2 py-0.5 text-[11px] font-bold text-on-gold">{l.badge}</span>
            ) : null}
          </Link>
        ))}
        <div className="mt-4">
          {user ? (
            <Link href="/new" className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-gold text-xs font-bold tracking-wide text-on-gold">
              <Icon d={icons.plus} /> CREATE POST
            </Link>
          ) : (
            !loading && (
              <div className="flex flex-col gap-2">
                <Link href="/signup" className="flex min-h-11 items-center justify-center rounded-lg bg-gold text-xs font-bold tracking-wide text-on-gold">
                  JOIN MIRROR
                </Link>
                <Link href="/login" className="flex min-h-11 items-center justify-center rounded-lg border border-white/20 text-xs font-bold tracking-wide">
                  SIGN IN
                </Link>
              </div>
            )
          )}
        </div>
        <p className="mt-auto px-2 text-[11px] text-on-navy-muted">© 2026 Mirror</p>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between bg-navy px-4 py-3 text-on-navy md:hidden">
          <Link href={user ? "/home" : "/"} aria-label="Mirror home">
            <Logo />
          </Link>
          {!user && !loading && (
            <Link href="/login" className="text-sm font-medium">
              Sign in
            </Link>
          )}
        </header>

        <main className="flex-1 px-4 py-6 pb-24 md:px-8 md:pb-8">{children}</main>

        {/* Mobile bottom bar */}
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-around bg-navy px-2 pt-1.5 pb-3 text-on-navy md:hidden">
          <Link href="/home" aria-label="Home" className="p-3"><Icon d={icons.home} className={active("/home") ? "text-gold" : ""} /></Link>
          <Link href="/explore" aria-label="Explore" className="p-3"><Icon d={icons.explore} className={active("/explore") ? "text-gold" : ""} /></Link>
          <Link href={user ? "/new" : "/signup"} aria-label="Create post" className="flex h-12 w-12 items-center justify-center rounded-full bg-gold text-on-gold"><Icon d={icons.plus} /></Link>
          <Link href={user ? "/notifications" : "/communities"} aria-label={user ? "Notifications" : "Communities"} className="relative p-3">
            <Icon d={user ? icons.bell : icons.communities} />
            {user && unread > 0 && <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-gold" />}
          </Link>
          <Link href={user ? `/u/${user.username}` : "/login"} aria-label="Profile" className="p-3"><Icon d={icons.user} /></Link>
        </nav>
      </div>
    </div>
  );
}

export { LogoMark };
