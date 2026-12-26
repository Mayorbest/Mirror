"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { OrderRow } from "@/components/order-parts";
import { Card, EmptyState, Kicker, PageTitle, Spinner } from "@/components/ui";
import { api, type Order } from "@/lib/api";

type Filter = "open" | "done" | "all";

export default function SalesPage() {
  const [filter, setFilter] = useState<Filter>("open");
  const [list, setList] = useState<Order[] | null>(null);
  useEffect(() => {
    let live = true;
    api.GET("/v1/me/sales", { params: { query: { status: filter } } }).then(({ data }) => { if (live) setList(data ?? []); });
    return () => { live = false; };
  }, [filter]);
  const tabs: [Filter, string][] = [["open", "To do"], ["done", "Done"], ["all", "All"]];
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <Kicker><Link href="/store" className="hover:underline">Your store</Link></Kicker>
        <PageTitle>Orders</PageTitle>
      </div>
      <div className="flex gap-2">
        {tabs.map(([k, label]) => (
          <button key={k} onClick={() => { setList(null); setFilter(k); }} className={`rounded-full border px-4 py-1.5 text-sm ${filter === k ? "border-heading bg-heading text-bg" : "border-stroke bg-field"}`}>{label}</button>
        ))}
      </div>
      {!list ? <Spinner /> : list.length === 0 ? (
        <EmptyState title={filter === "open" ? "Nothing to do right now" : "No orders yet"}>New orders show up here as soon as the buyer has paid.</EmptyState>
      ) : (
        <Card className="divide-y divide-stroke">
          {list.map((o) => <OrderRow key={o.id} o={o} href={`/store/orders/${o.id}`} />)}
        </Card>
      )}
    </div>
  );
}
