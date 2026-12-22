"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Avatar, Button, Card, PageTitle, Spinner } from "@/components/ui";
import { type User } from "@/lib/api";
import { useSession } from "@/lib/session";
import { ThemePicker } from "@/components/theme";

export default function SettingsPage() {
  const { user, loading } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/settings");
  }, [user, loading, router]);
  if (!user) return <Spinner />;
  return <SettingsForm key={user.id} user={user} />;
}

function SettingsForm({ user }: { user: User }) {
  const { signOut } = useSession();
  const router = useRouter();
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <PageTitle>Settings</PageTitle>
      <Card className="flex items-center gap-4 p-5">
        <Avatar src={user.avatarUrl} name={user.displayName || user.username} size={56} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-heading font-semibold">{user.displayName || user.username}</p>
          <p className="text-sm text-muted">@{user.username}</p>
        </div>
        <Button variant="gold" size="sm" onClick={() => router.push("/profile/edit")}>EDIT PROFILE</Button>
      </Card>

      <Card className="flex flex-col gap-3 p-6">
        <h2 className="font-heading text-lg font-semibold text-heading">Appearance</h2>
        <ThemePicker />
      </Card>

      <Card className="flex flex-col gap-2 p-6 text-sm">
        <h2 className="font-heading text-lg font-semibold text-heading">Account</h2>
        <p><span className="text-muted">Username:</span> @{user.username}</p>
        {user.email && <p><span className="text-muted">Email:</span> {user.email}</p>}
        <p><span className="text-muted">Account type:</span> {user.accountType === "teen" ? "Teen (under 18)" : "Member"}</p>
        <p><span className="text-muted">Strikes in the last 12 months:</span> {user.strikeCount} of 5</p>
        <p className="text-muted">Selling and offering services arrive with stores in the next release.</p>
        <Button variant="outline" className="mt-3 self-start" onClick={async () => { await signOut(); router.push("/"); }}>Sign out</Button>
      </Card>
    </div>
  );
}
