"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ProductForm } from "@/components/product-form";
import { EmptyState, Kicker, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage, type Product } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function EditProductPage() {
  const { id } = useParams<{ id: string }>();
  const { user, loading } = useSession();
  const router = useRouter();
  const [p, setP] = useState<Product | null | undefined>(undefined);
  useEffect(() => {
    if (loading) return;
    if (!user) return router.replace(`/login?next=/store/products/${id}/edit`);
    api.GET("/v1/products/{id}", { params: { path: { id } } }).then(({ data }) => setP(data ?? null));
  }, [id, user, loading, router]);

  if (p === undefined) return <Spinner />;
  if (!p || !p.isMine) return <EmptyState title="Product not found" />;
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <div>
        <Kicker><Link href="/store" className="hover:underline">Your store</Link></Kicker>
        <PageTitle>Edit product</PageTitle>
      </div>
      <ProductForm product={p} saveLabel="Save changes" onSave={async (input) => {
        const { data, error } = await api.PUT("/v1/products/{id}", { params: { path: { id } }, body: input });
        if (error || !data) return errorMessage(error);
        router.push(`/product/${id}`);
        return null;
      }} />
    </div>
  );
}
