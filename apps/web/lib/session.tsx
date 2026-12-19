"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, type User } from "./api";

type Session = {
  user: User | null;
  loading: boolean;
  /** Re-read the signed-in user (after sign-in or a profile change). */
  reload: () => Promise<void>;
  setUser: (u: User | null) => void;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const { data } = await api.GET("/v1/me").catch(() => ({ data: undefined }));
    setUser(data ?? null);
    setLoading(false);
  }, []);

  const signOut = useCallback(async () => {
    await api.POST("/v1/auth/logout").catch(() => undefined);
    setUser(null);
  }, []);

  useEffect(() => {
    // Load once on start; the API client refreshes expired sessions by itself.
    let cancelled = false;
    api
      .GET("/v1/me")
      .catch(() => ({ data: undefined })) // API unreachable: treat as signed out
      .then(({ data }) => {
        if (cancelled) return;
        setUser(data ?? null);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <SessionContext.Provider value={{ user, loading, reload, setUser, signOut }}>{children}</SessionContext.Provider>
  );
}

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession must be used inside <SessionProvider>");
  return s;
}
