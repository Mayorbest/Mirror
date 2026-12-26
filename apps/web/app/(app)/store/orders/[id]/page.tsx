"use client";

import { useParams } from "next/navigation";
import { OrderDetail } from "@/components/order-detail";

export default function SaleOrderPage() {
  const { id } = useParams<{ id: string }>();
  return <OrderDetail id={id} />;
}
