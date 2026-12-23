/**
 * Mirror's logo, from the design team (December 2026).
 *
 * Headers show the MIRROR wordmark; the M mark is the app icon. Both live in public/brand/ as
 * one-colour SVGs traced from the designer's files. They take the colour of the text
 * around them, so the same logo works navy on light pages, white or gold on navy.
 * To swap in new artwork, replace those two files (keep the names) and push.
 */
const MARK_RATIO = 940 / 780.6; // width : height of mirror-mark.svg
const WORD_RATIO = 3424.5 / 780.4; // width : height of mirror-wordmark.svg

function Shape({ src, width, height, className = "" }: { src: string; width: number; height: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 bg-current ${className}`}
      style={{
        width, height,
        WebkitMaskImage: `url(${src})`, maskImage: `url(${src})`,
        WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat",
        WebkitMaskSize: "contain", maskSize: "contain",
        WebkitMaskPosition: "center", maskPosition: "center",
      }}
    />
  );
}

/** The M mark on its own. `size` is its height in pixels. */
export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return <Shape src="/brand/mirror-mark.svg" width={Math.round(size * MARK_RATIO)} height={size} className={className} />;
}

/** The MIRROR wordmark on its own. `size` is its height in pixels. */
export function Wordmark({ size = 18, className = "" }: { size?: number; className?: string }) {
  return <Shape src="/brand/mirror-wordmark.svg" width={Math.round(size * WORD_RATIO)} height={size} className={className} />;
}

/**
 * The logo used in headers: the MIRROR name on its own. The M mark is the app icon, and
 * stands in for the name only where space is tight (the slim tablet sidebar).
 */
export function Logo({ className = "", size = 20 }: { className?: string; size?: number }) {
  return (
    <span className={`inline-flex items-center ${className}`} role="img" aria-label="Mirror">
      <Wordmark size={size} />
    </span>
  );
}
