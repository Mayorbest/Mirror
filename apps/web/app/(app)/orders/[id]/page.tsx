"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { OrderDetail } from "@/components/order-detail";
import { Spinner } from "@/components/ui";

function Page() {
  const { id } = useParams<{ id: string }>();
  const paid = useSearchParams().get("paid") === "1";
  return <OrderDetail id={id} justPaid={paid} />;
}

export default function OrderPage() {
  return <Suspense fallback={<Spinner />}><Page /></Suspense>;
}
