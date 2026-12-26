"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { OrderRow } from "@/components/order-parts";
import { Card, EmptyState, Kicker, PageTitle, Spinner } from "@/components/ui";
import { api, type Order } from "@/lib/api";

export default function MyOrdersPage() {
  const [list, setList] = useState<Order[] | null>(null);
  useEffect(() => {
    api.GET("/v1/me/orders").then(({ data }) => setList(data ?? []));
  }, []);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <Kicker>Shopping</Kicker>
        <PageTitle>Your orders</PageTitle>
      </div>
      {!list ? <Spinner /> : list.length === 0 ? (
        <EmptyState title="No orders yet">When you buy something, it shows up here with its delivery code. <Link href="/shop" className="text-gold-text underline">Browse the Shop</Link>.</EmptyState>
      ) : (
        <Card className="divide-y divide-stroke">
          {list.map((o) => <OrderRow key={o.id} o={o} href={`/orders/${o.id}`} />)}
        </Card>
      )}
    </div>
  );
}
