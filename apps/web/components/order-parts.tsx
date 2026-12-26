"use client";

import Link from "next/link";
import { Icon, icons } from "./icons";
import { naira, ORDER_STATUS, timeAgo, type Order } from "@/lib/api";

const tones = {
  muted: "bg-field text-muted border border-stroke",
  gold: "bg-gold-tint text-gold-text",
  navy: "bg-heading text-bg",
  green: "bg-[#e5efe2] text-[#3d6b35]",
  red: "bg-error/10 text-error",
};

export function StatusPill({ status }: { status: Order["status"] }) {
  const s = ORDER_STATUS[status];
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-bold ${tones[s.tone]}`}>{s.label}</span>;
}

/** One row in an order list. */
export function OrderRow({ o, href }: { o: Order; href: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 p-3 hover:bg-bg">
      {o.image
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={o.image} alt="" className="h-16 w-14 shrink-0 rounded-lg object-cover" />
        : <span className="flex h-16 w-14 shrink-0 items-center justify-center rounded-lg bg-field text-muted"><Icon d={icons.bag} size={20} /></span>}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-ink">{o.title}{o.optionLabel ? ` · ${o.optionLabel}` : ""}{o.quantity > 1 ? ` × ${o.quantity}` : ""}</p>
        <p className="text-sm text-heading">{naira(o.totalKobo)} <span className="text-xs text-muted">· {o.code} · {timeAgo(o.createdAt)}</span></p>
        <p className="truncate text-xs text-muted">{o.role === "seller" ? `Buyer @${o.buyer ?? "deleted"}` : o.storeName}</p>
      </div>
      <StatusPill status={o.status} />
    </Link>
  );
}

const EVENT_TEXT: Record<string, string> = {
  created: "Order placed",
  paid: "Paid. Mirror is holding the money",
  shipped: "Sent",
  delivered: "Delivered: code confirmed",
  wrong_code: "Wrong delivery code entered",
  completed: "Completed: seller paid",
  disputed: "Problem reported",
  refunded: "Refunded",
  refund_sent: "Refund sent",
  refund_failed: "Refund didn't go through; Mirror support will retry",
  cancelled: "Cancelled",
  payment_mismatch: "Payment didn't match the order; Mirror support is checking",
};

export function Timeline({ events }: { events?: Order["events"] }) {
  if (!events?.length) return null;
  return (
    <ol className="flex flex-col gap-3">
      {events.map((e, i) => (
        <li key={i} className="flex gap-3 text-sm">
          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${i === events.length - 1 ? "bg-gold" : "bg-stroke"}`} />
          <div>
            <p className="text-ink">{EVENT_TEXT[e.kind] ?? e.kind}{e.note ? <span className="text-muted">: {e.note}</span> : null}</p>
            <p className="text-xs text-muted">{new Date(e.createdAt).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Item, delivery and total; for sellers also Mirror's fee and what they receive. */
export function MoneyRows({ o }: { o: Order }) {
  const row = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-3 ${strong ? "border-t border-stroke pt-2 font-semibold text-heading" : "text-ink"}`}>
      <span>{label}</span><span>{value}</span>
    </div>
  );
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      {row(`${o.quantity} × ${naira(o.unitPriceKobo)}`, naira(o.subtotalKobo))}
      {row(o.deliveryMethod === "pickup" ? "Pick-up" : "Delivery", o.deliveryFeeKobo ? naira(o.deliveryFeeKobo) : "Free")}
      {row("Total paid", naira(o.totalKobo), true)}
      {o.feeKobo != null && o.sellerKobo != null && (
        <>
          {row("Mirror's fee", `−${naira(o.feeKobo)}`)}
          {o.refundKobo > 0 && row("Refunded to buyer", `−${naira(o.refundKobo)}`)}
          {row(o.role === "seller" ? "You receive" : "Seller receives", naira(Math.max(0, o.sellerKobo - o.refundKobo)), true)}
        </>
      )}
      {o.role === "buyer" && o.refundKobo > 0 && row("Refunded to you", naira(o.refundKobo))}
    </div>
  );
}
