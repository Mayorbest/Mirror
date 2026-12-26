"use client";

import { useEffect, useState } from "react";
import { api } from "./api";

type Status = { enabled: boolean; testMode: boolean };
let cached: Promise<Status> | null = null;

/** Whether checkout is switched on. Asked once per visit; null while loading. */
export function useCheckout(): Status | null {
  const [s, setS] = useState<Status | null>(null);
  useEffect(() => {
    cached ??= api.GET("/v1/checkout/status").then(({ data }) => data ?? { enabled: false, testMode: false });
    let live = true;
    cached.then((x) => { if (live) setS(x); });
    return () => { live = false; };
  }, []);
  return s;
}
