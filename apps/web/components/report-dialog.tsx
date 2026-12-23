"use client";

import { useEffect, useRef, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { Alert, Button, inputClass } from "./ui";

const reasons = [
  ["scam", "Scam or fake store"],
  ["pornography", "Pornography or sexual acts"],
  ["minor_safety", "Involves a child's safety"],
  ["threat", "Threat of violence or sharing someone's address"],
  ["harassment", "Harassment or bullying"],
  ["spam", "Spam"],
  ["other", "Something else"],
] as const;

type Target = { type: "post" | "comment" | "user" | "product" | "product_comment"; id: string; label: string };

export function ReportDialog({ target, onClose }: { target: Target | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<(typeof reasons)[number][0]>("spam");
  const [details, setDetails] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (target && !d.open) {
      setState("idle");
      setError(null);
      setDetails("");
      d.showModal();
    }
    if (!target && d.open) d.close();
  }, [target]);

  const send = async () => {
    if (!target) return;
    setState("sending");
    const { error } = await api.POST("/v1/reports", {
      body: { targetType: target.type, targetId: target.id, reason, details: details || undefined },
    });
    if (error) {
      setError(errorMessage(error));
      setState("idle");
      return;
    }
    setState("sent");
  };

  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(92vw,440px)] rounded-card border border-stroke p-0 backdrop:bg-navy/40">
      <div className="flex flex-col gap-4 p-6">
        <h2 className="font-heading text-lg font-semibold text-heading">Report {target?.label}</h2>
        {state === "sent" ? (
          <>
            <Alert tone="success">Thanks. Our team will look at it, usually within 24 hours.</Alert>
            <Button onClick={onClose}>Done</Button>
          </>
        ) : (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-xs font-bold tracking-wide">WHAT&apos;S WRONG?</legend>
              {reasons.map(([value, label]) => (
                <label key={value} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-bg">
                  <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} className="accent-navy" />
                  <span className="text-sm">{label}</span>
                </label>
              ))}
            </fieldset>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-bold tracking-wide">DETAILS (OPTIONAL)</span>
              <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={3} className={`${inputClass} py-2`} />
            </label>
            {error && <Alert>{error}</Alert>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose}>Cancel</Button>
              <Button onClick={send} disabled={state === "sending"}>Send report</Button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
