"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Icon, icons } from "@/components/icons";
import { StoreForm } from "@/components/store-form";
import { Card, EmptyState, Kicker, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function NewStorePage() {
  const { user, loading, reload } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login?next=/store/new");
    else if (user.storeSlug) router.replace("/store");
  }, [user, loading, router]);

  if (!user || user.storeSlug) return <Spinner />;
  if (!user.isAdult) {
    return (
      <EmptyState title="Stores are for adults for now">
        Selling with a parent or guardian is coming for ages 15 to 17. You can still browse the <Link href="/shop" className="text-gold-text underline">Shop</Link> and save what you like.
      </EmptyState>
    );
  }
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <div>
        <Kicker>Sell on Mirror</Kicker>
        <PageTitle>Open your store</PageTitle>
      </div>
      <Card className="grid gap-3 p-5 text-sm sm:grid-cols-3">
        {[
          [icons.store, "Your own store page", "With your logo, banner and products, linked from your profile."],
          [icons.shield, "Safe payments", "When checkout opens, buyers pay Mirror and we release the money when they confirm delivery."],
          [icons.sparkle, "Founding seller fee", "Early stores pay 5% instead of 8% for their first 6 months of sales."],
        ].map(([icon, t, d]) => (
          <div key={t} className="flex flex-col gap-1">
            <Icon d={icon} size={20} className="text-gold-text" />
            <p className="font-semibold text-heading">{t}</p>
            <p className="text-muted">{d}</p>
          </div>
        ))}
      </Card>
      <StoreForm saveLabel="Open store" onSave={async (input) => {
        const { data, error } = await api.POST("/v1/stores", { body: input });
        if (error || !data) return errorMessage(error);
        await reload();
        router.push("/store/products/new?first=1");
        return null;
      }} />
      <p className="text-xs text-muted">By opening a store you agree to the <Link href="/terms" className="underline">Terms</Link>, including the seller rules and fees.</p>
    </div>
  );
}
