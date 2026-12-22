"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Spinner } from "@/components/ui";

/** Communities now live on Explore; old links land there. */
export default function CommunitiesRedirect() {
  const router = useRouter();
  useEffect(() => router.replace("/explore"), [router]);
  return <Spinner />;
}
