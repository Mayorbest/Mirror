import Link from "next/link";

// #tags and @mentions inside text become links. Matches the API's rules.
// @names with a hyphen can only be stores (usernames have none), so they link to the store;
// other @names link to the profile, which opens the store instead if there's no such person.
const token = /(^|[^\p{L}\p{N}_&/@.])([#@])([\p{L}\p{N}_.-]{1,40})/gu;

export function RichText({ text, className = "" }: { text: string; className?: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(token)) {
    const [whole, before, sigil, word] = m;
    const start = (m.index ?? 0) + before.length;
    if (sigil === "@" && word.replace(/[.-]+$/, "").length < 3) continue;
    const clean = sigil === "#" ? (word.match(/^[\p{L}\p{N}_]+/u)?.[0] ?? "") : word.replace(/[.-]+$/, "");
    if (!clean) continue;
    parts.push(text.slice(last, start));
    const href = sigil === "#" ? `/t/${clean.toLowerCase()}` : clean.includes("-") ? `/s/${clean.toLowerCase()}` : `/u/${clean.toLowerCase()}`;
    parts.push(
      <Link key={start} href={href} className="font-medium text-gold-text hover:underline" onClick={(e) => e.stopPropagation()}>
        {sigil}{clean}
      </Link>,
    );
    last = start + 1 + clean.length;
    void whole;
  }
  parts.push(text.slice(last));
  return <span className={`whitespace-pre-line ${className}`}>{parts}</span>;
}
