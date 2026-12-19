/**
 * Mirror's logo.
 *
 * TO USE THE DESIGN TEAM'S LOGO (no other code changes needed):
 *   1. Put their file in apps/web/public/brand/, e.g. logo-mark.svg
 *   2. Fill in BRAND below and push.
 *   3. Replace app/icon.svg (the browser-tab icon) with their app icon, same file name.
 *
 * A one-colour SVG is best: the site recolours it automatically (gold on navy, navy on
 * light backgrounds). For a full-colour logo set oneColour to false and it shows as drawn.
 * Until markFile is set, the placeholder "RR butterfly" below is used.
 */
const BRAND = {
  markFile: null as string | null, // e.g. "/brand/logo-mark.svg"
  markWidth: 1, // the logo's width : height, e.g. 1.6 for a wide logo
  markHeight: 1,
  oneColour: true,
  showWordmark: true, // set false if their file already includes the word "Mirror"
};

export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  if (BRAND.markFile) {
    const height = size;
    const width = Math.round((size * BRAND.markWidth) / BRAND.markHeight);
    if (!BRAND.oneColour) {
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={BRAND.markFile} alt="" width={width} height={height} className={className} />;
    }
    // Uses the file's shape as a stencil, filled with the current text colour.
    const stencil = `url(${BRAND.markFile}) center / contain no-repeat`;
    return (
      <span
        aria-hidden="true"
        className={`inline-block bg-current ${className}`}
        style={{ width, height, mask: stencil, WebkitMask: stencil }}
      />
    );
  }
  // Placeholder: the one-colour "RR butterfly" (two mirrored Rs sharing one stem).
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
    <span className={`inline-flex items-center gap-2 ${className}`} aria-label="Mirror">
      <LogoMark size={26} />
      {BRAND.showWordmark && <span className="font-logo text-2xl italic leading-none">Mirror</span>}
    </span>
  );
}
