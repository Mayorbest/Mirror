"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { ProductForm } from "@/components/product-form";
import { Alert, Kicker, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useSession } from "@/lib/session";

function NewProduct() {
  const { user, loading } = useSession();
  const router = useRouter();
  const first = useSearchParams().get("first") === "1";
  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login?next=/store/products/new");
    else if (!user.storeSlug) router.replace("/store/new");
  }, [user, loading, router]);

  if (!user?.storeSlug) return <Spinner />;
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <div>
        <Kicker><Link href="/store" className="hover:underline">Your store</Link></Kicker>
        <PageTitle>Add a product</PageTitle>
      </div>
      {first && <Alert tone="success">Your store is open. Add your first product so people have something to see.</Alert>}
      <ProductForm saveLabel="List product" onSave={async (input) => {
        const { data, error } = await api.POST("/v1/products", { body: input });
        if (error || !data) return errorMessage(error);
        router.push(`/product/${data.id}`);
        return null;
      }} />
    </div>
  );
}

export default function NewProductPage() {
  return <Suspense fallback={<Spinner />}><NewProduct /></Suspense>;
}
