"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Composer } from "@/components/composer";
import { PageTitle, Spinner } from "@/components/ui";
import { useSession } from "@/lib/session";

export default function NewPostPage() {
  const { user, loading } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/new");
  }, [loading, user, router]);
  if (!user) return <Spinner />;
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <PageTitle>Create a post</PageTitle>
      <Composer onPosted={(p) => router.push(`/p/${p.id}`)} />
    </div>
  );
}
