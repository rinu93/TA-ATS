/**
 * Tripigo's mark: a night-blue globe ringed by a gold route, with a plane
 * circling it. The plane orbits, the route's dashes travel and a glint
 * crosses the globe now and then. Motion stops under prefers-reduced-motion.
 */
export function BrandMark({ className = "size-9", animated = true }: { className?: string; animated?: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className={`logo-mark ${className}`} role="img" aria-label="Tripigo">
      <defs>
        <radialGradient id="tg-globe" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#24407a" />
          <stop offset="0.6" stopColor="#13234a" />
          <stop offset="1" stopColor="#080f24" />
        </radialGradient>
        <linearGradient id="tg-gold" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f8d77e" />
          <stop offset="0.55" stopColor="#e9b54a" />
          <stop offset="1" stopColor="#b8801f" />
        </linearGradient>
        <clipPath id="tg-clip">
          <circle cx="20" cy="20" r="12.5" />
        </clipPath>
      </defs>

      {/* The route around the world */}
      <circle
        cx="20"
        cy="20"
        r="17.5"
        fill="none"
        stroke="url(#tg-gold)"
        strokeWidth="1.4"
        strokeLinecap="round"
        className={animated ? "logo-route" : undefined}
        strokeDasharray={animated ? undefined : "3 4"}
        opacity="0.9"
      />

      {/* Globe with gold meridians and a stylised T for Tripigo */}
      <circle cx="20" cy="20" r="12.5" fill="url(#tg-globe)" stroke="url(#tg-gold)" strokeWidth="1.2" />
      <g clipPath="url(#tg-clip)" fill="none" stroke="#e9b54a" strokeWidth="0.6" opacity="0.45">
        <ellipse cx="20" cy="20" rx="5.5" ry="12.5" />
        <path d="M7.5 15.5h25M7.5 24.5h25" />
      </g>
      <path d="M14 15.2h12M20 15.2v11" stroke="url(#tg-gold)" strokeWidth="2.6" strokeLinecap="round" />
      <ellipse
        cx="15"
        cy="13.5"
        rx="3.5"
        ry="1.6"
        fill="#fff"
        transform="rotate(-30 15 13.5)"
        className={animated ? "logo-glint" : undefined}
        opacity={animated ? undefined : 0}
      />

      {/* The plane, flying clockwise along the route */}
      <g className={animated ? "logo-orbit" : undefined}>
        <g transform="translate(20 2.5)">
          <path
            d="M-4.2 0 L-1.6-0.9 L0.4-4 L1.7-4 L0.8-0.9 L3.6-0.7 L4.6 0 L3.6 0.7 L0.8 0.9 L1.7 4 L0.4 4 L-1.6 0.9 Z"
            fill="#f7f1e5"
            stroke="#0f1a33"
            strokeWidth="0.5"
          />
        </g>
      </g>
    </svg>
  );
}
