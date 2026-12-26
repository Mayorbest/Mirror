"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Icon, icons } from "./icons";
import { Logo, LogoMark } from "./logo";

function useUnread(enabled: boolean) {
  const [unread, setUnread] = useState(0);
  const pathname = usePathname();
  // Check for new Activity only while Mirror is on screen: every 2 minutes, straight away when the
  // person comes back to the app, and on page changes at most every 30 seconds. Each check is one
  // server call, and calls count towards the hosting plan's monthly limit.
  const lastCheck = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = (force = false) => {
      if (document.visibilityState !== "visible") return;
      if (!force && Date.now() - lastCheck.current < 30_000) return;
      lastCheck.current = Date.now();
      api.GET("/v1/notifications", { params: { query: { limit: 1 } } }).then(({ data }) => {
        if (!cancelled && data) setUnread(data.unread);
      });
    };
    load();
    const t = setInterval(() => load(true), 120_000);
    const onShow = () => load(true);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      cancelled = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [enabled, pathname]);
  return unread;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useSession();
  const pathname = usePathname();
  const unread = useUnread(!!user);
  const profileHref = user ? `/u/${user.username}` : "/login";

  const links = [
    { href: "/home", label: "Home", icon: icons.home },
    { href: "/explore", label: "Explore", icon: icons.explore },
    { href: "/shop", label: "Shop", icon: icons.bag },
    ...(user
      ? [
          { href: "/notifications", label: "Activity", icon: icons.bell, badge: unread },
          { href: profileHref, label: "Profile", icon: icons.user },
          { href: "/settings", label: "Settings", icon: icons.settings },
        ]
      : []),
    ...(user?.role === "admin" ? [{ href: "/admin", label: "Admin", icon: icons.shield }] : []),
  ];
  const inShop = ["/shop", "/s/", "/product/", "/store"].some((x) => pathname.startsWith(x));
  const active = (href: string) =>
    href === "/shop" ? inShop :
    href === profileHref ? pathname === href || pathname.startsWith("/profile") : pathname.startsWith(href) ||
      (href === "/explore" && (pathname.startsWith("/c/") || pathname.startsWith("/communities") || pathname.startsWith("/t/")));

  // The phone tab bar has no Shop tab: the Shop lives inside Explore there.
  const activeTab = (href: string) => active(href) || (href === "/explore" && inShop);

  const tabs = [
    { href: "/home", label: "Home", icon: icons.home },
    { href: "/explore", label: "Explore", icon: icons.explore },
    { href: user ? "/new" : "/signup", label: "Create", icon: icons.plus, create: true },
    { href: user ? "/notifications" : "/login", label: "Activity", icon: icons.bell, badge: user ? unread : 0 },
    { href: profileHref, label: "Profile", icon: icons.user },
  ];

  return (
    <div className="flex min-h-screen">
      {/* Desktop and tablet sidebar */}
      <nav aria-label="Main" className="sticky top-0 hidden h-screen w-[76px] shrink-0 flex-col items-center gap-1 bg-navy px-3 py-6 text-on-navy md:flex lg:w-60 lg:items-stretch lg:px-4">
        <Link href={user ? "/home" : "/"} className="mb-6 px-2" aria-label="Mirror home">
          <span className="hidden lg:inline"><Logo /></span>
          <span className="lg:hidden"><LogoMark size={28} /></span>
        </Link>
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            title={l.label}
            aria-current={active(l.href) ? "page" : undefined}
            className={`relative flex items-center gap-3 rounded-lg px-3 py-3 text-sm ${active(l.href) ? "bg-white/10 font-semibold text-gold" : "text-on-navy-muted hover:bg-white/5 hover:text-on-navy"}`}
          >
            {active(l.href) && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-gold" />}
            <Icon d={l.icon} filled={active(l.href) && FILLABLE.has(l.icon)} />
            <span className="hidden flex-1 lg:inline">{l.label}</span>
            {"badge" in l && l.badge ? (
              <span className="absolute top-1 right-1 rounded-full bg-gold px-1.5 py-0.5 text-[10px] font-bold text-on-gold lg:static lg:px-2 lg:text-[11px]">{l.badge}</span>
            ) : null}
          </Link>
        ))}
        <div className="mt-4 w-full">
          {user ? (
            <Link href="/new" title="Create post" className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-gold text-xs font-bold tracking-wide text-on-gold">
              <Icon d={icons.plus} /> <span className="hidden lg:inline">CREATE POST</span>
            </Link>
          ) : (
            !loading && (
              <div className="hidden flex-col gap-2 lg:flex">
                <Link href="/signup" className="flex min-h-11 items-center justify-center rounded-lg bg-gold text-xs font-bold tracking-wide text-on-gold">JOIN MIRROR</Link>
                <Link href="/login" className="flex min-h-11 items-center justify-center rounded-lg border border-white/20 text-xs font-bold tracking-wide">SIGN IN</Link>
              </div>
            )
          )}
        </div>
        <p className="mt-auto hidden px-2 font-logo text-xs text-on-navy-muted italic lg:block">where designers and dressers meet.</p>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Phone top bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between bg-navy px-4 py-3 text-on-navy md:hidden">
          <Link href={user ? "/home" : "/"} aria-label="Mirror home"><Logo /></Link>
          {user ? (
            <div className="flex items-center gap-1">
              {user.role === "admin" && (
                <Link href="/admin" aria-label="Admin" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10"><Icon d={icons.shield} size={18} /></Link>
              )}
              <Link href="/settings" aria-label="Settings" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10"><Icon d={icons.settings} size={18} /></Link>
            </div>
          ) : (
            !loading && <Link href="/login" className="text-sm font-medium">Sign in</Link>
          )}
        </header>

        <main className="flex-1 px-4 py-6 pb-28 md:px-8 md:pb-10">{children}</main>

        {/* Phone tab bar */}
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex items-end justify-around border-t border-stroke bg-card/95 px-1 pt-1.5 pb-[calc(env(safe-area-inset-bottom)+6px)] backdrop-blur md:hidden">
          {tabs.map((t) =>
            t.create ? (
              <Link key="create" href={t.href} className="flex flex-1 flex-col items-center gap-0.5 text-[10px] font-semibold text-muted">
                <span className="-mt-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gold text-on-gold shadow-lg shadow-gold/30">
                  <Icon d={icons.plus} size={22} />
                </span>
                {t.label}
              </Link>
            ) : (
              <Link key={t.label} href={t.href} aria-current={activeTab(t.href) ? "page" : undefined}
                className={`relative flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[10px] ${activeTab(t.href) ? "font-bold text-gold-text" : "font-semibold text-muted"}`}>
                {activeTab(t.href) && <span aria-hidden="true" className="absolute -top-1.5 h-[3px] w-8 rounded-full bg-gold" />}
                <Icon d={t.icon} size={22} filled={activeTab(t.href) && FILLABLE.has(t.icon)} />
                {t.label}
                {t.badge ? <span className="absolute top-0.5 right-[calc(50%-20px)] min-w-4 rounded-full bg-gold px-1 text-center text-[9px] leading-4 font-bold text-on-gold">{t.badge > 99 ? "99+" : t.badge}</span> : null}
              </Link>
            ),
          )}
        </nav>
      </div>
    </div>
  );
}

export { LogoMark };

// Icons that look right filled in when their tab is active (outline-only shapes like the compass stay outlined).
const FILLABLE = new Set([icons.home, icons.bell, icons.user, icons.bag, icons.shield]);
