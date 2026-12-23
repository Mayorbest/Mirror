"use client";

import { useEffect, useState } from "react";
import { Button } from "./ui";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

declare global {
  interface Window {
    __mirrorInstall?: InstallEvent | null;
  }
}

/**
 * Starts the service worker and remembers Chrome's install offer, which can arrive
 * before any screen that shows an Install button is open. Rendered once in the root layout.
 */
export function AppSetup() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      window.__mirrorInstall = e as InstallEvent;
      window.dispatchEvent(new Event("mirror-install-ready"));
    };
    const onInstalled = () => {
      window.__mirrorInstall = null;
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

type Mode = "installed" | "prompt" | "ios" | "manual";

function detect(): Mode {
  if (typeof window === "undefined") return "manual";
  if (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone) return "installed";
  if (window.__mirrorInstall) return "prompt";
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) return "ios";
  return "manual";
}

/** "Get the app" card content for Settings. */
export function InstallApp() {
  const [mode, setMode] = useState<Mode>(detect);
  useEffect(() => {
    const ready = () => setMode(detect());
    window.addEventListener("mirror-install-ready", ready);
    window.addEventListener("appinstalled", ready);
    return () => {
      window.removeEventListener("mirror-install-ready", ready);
      window.removeEventListener("appinstalled", ready);
    };
  }, []);

  const install = async () => {
    const e = window.__mirrorInstall;
    if (!e) return;
    await e.prompt();
    await e.userChoice.catch(() => undefined);
    window.__mirrorInstall = null;
    setMode(detect());
  };

  if (mode === "installed") return <p className="text-sm text-muted">You&apos;re using the Mirror app. Nice.</p>;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="text-muted">Add Mirror to your home screen. It opens full screen like any other app, with no app store needed.</p>
      {mode === "prompt" && <Button variant="gold" onClick={install} className="self-start">INSTALL MIRROR</Button>}
      {mode === "ios" && <p>On iPhone: tap <b>Share</b> <span aria-hidden="true">(the square with an arrow)</span>, then <b>Add to Home Screen</b>.</p>}
      {mode === "manual" && <p>On Android: open the browser menu <b>⋮</b> and tap <b>Install app</b> or <b>Add to Home screen</b>.</p>}
    </div>
  );
}
