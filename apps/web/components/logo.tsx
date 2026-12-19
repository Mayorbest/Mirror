/**
 * Placeholder mark: the one-colour "RR butterfly" (two mirrored Rs sharing one stem).
 * The design team is drawing the final logo; replace this file and app/icon.svg then.
 */
export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="6 -44 188 190"
      width={size}
      height={Math.round((size * 190) / 188)}
      className={className}
      aria-hidden="true"
      fill="currentColor"
      stroke="currentColor"
    >
      <g fill="none" strokeWidth="5" strokeLinecap="round">
        <path d="M100 4 Q95 -20 78 -32" />
        <path d="M100 4 Q105 -20 122 -32" />
      </g>
      <circle cx="76" cy="-34" r="6" stroke="none" />
      <circle cx="124" cy="-34" r="6" stroke="none" />
      <path d="M116 24 H143 A18.5 18.5 0 0 1 143 61 H116 Z" stroke="none" />
      <path d="M84 24 H57 A18.5 18.5 0 0 0 57 61 H84 Z" stroke="none" />
      <path d="M118 92 L132 92 L158 128 Q136 132 118 114 Z" stroke="none" />
      <path d="M82 92 L68 92 L42 128 Q64 132 82 114 Z" stroke="none" />
      <g fill="none" strokeWidth="18" strokeLinecap="round" strokeLinejoin="round">
        <path d="M100 9 H143 A33.5 33.5 0 0 1 143 76 H100 M139 76 L177 132" />
        <path d="M100 9 H57 A33.5 33.5 0 0 0 57 76 H100 M61 76 L23 132" />
        <path d="M100 4 V118" />
      </g>
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark size={26} />
      <span className="font-logo text-2xl italic leading-none">Mirror</span>
    </span>
  );
}
