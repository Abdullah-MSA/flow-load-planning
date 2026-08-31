/**
 * The customer's own mark: Al Saif Steel Transport.
 *
 * An I-beam, seen end on and leaning forward. The company moves steel and
 * iron, and the I-section is the profile everyone recognises as structural
 * steel — a shape from the trade rather than a decoration applied to it. The
 * lean is the transport half of the name: an upright beam is stock sitting in
 * a yard, a tilted one is going somewhere.
 *
 * The obvious alternative was a blade, since "Al Saif" is the sword. It was
 * drawn and rejected: at the size an account avatar is actually shown it read
 * as a dagger, which is a game icon, not a haulier.
 *
 * This is the customer's identity, not Flow's, so it borrows none of Flow's
 * colour — no coral anywhere. It is steel on steel: the tile is the deep navy
 * the interface already uses for structure, the flanges are white, and the web
 * sits one shade back so the section reads as a solid piece rather than a flat
 * letter I.
 */

interface Props {
  /** Rendered size in pixels — the tile is square */
  size?: number;
  className?: string;
  /** The company it stands for, for anyone not looking at the screen */
  title?: string;
}

export default function CompanyMark({
  size = 46,
  className,
  title = "Al Saif Steel Transport",
}: Props) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label={title}
    >
      <defs>
        {/* the tile, lit from the top left the way a rolled section is */}
        <linearGradient id="alsaif-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1E5A96" />
          <stop offset="100%" stopColor="#123C66" />
        </linearGradient>
      </defs>

      <rect width="48" height="48" rx="9" fill="url(#alsaif-tile)" />

      {/* An I-beam, seen end on and leaning forward.
          The universal profile of structural steel, which is what this company
          moves; tilted, because the business is transport. */}
      <g transform="rotate(12 24 24)">
        <path
          d="M11 12H37V17.5H26.5V30.5H37V36H11V30.5H21.5V17.5H11Z"
          fill="#FFFFFF"
        />
        {/* the web, a shade back from the flanges so the section reads as a
            solid piece rather than a flat letter */}
        <rect x="21.5" y="17.5" width="5" height="13" fill="#B9CBDD" />
      </g>
    </svg>
  );
}
