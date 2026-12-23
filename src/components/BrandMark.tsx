export function BrandMark({ size = 34 }: { size?: number }) {
  const gradId = `tb-bg-${size}`
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="海狸旅行 Logo"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#168079" />
          <stop offset="100%" stopColor="#0C524E" />
        </linearGradient>
      </defs>
      {/* Modern coastal teal squircle */}
      <rect width="40" height="40" rx="11" fill={`url(#${gradId})`} />
      {/* Subtle compass horizon arc */}
      <circle
        cx="20"
        cy="20"
        r="15.5"
        stroke="#FFFFFF"
        strokeOpacity="0.14"
        strokeWidth="1"
        strokeDasharray="2 2.6"
      />
      {/* Warm sunset explorer ears */}
      <circle cx="11.6" cy="13.8" r="4" fill="#FAF8F4" />
      <circle cx="28.4" cy="13.8" r="4" fill="#FAF8F4" />
      <circle cx="11.6" cy="13.8" r="2" fill="#E38956" />
      <circle cx="28.4" cy="13.8" r="2" fill="#E38956" />
      {/* Sculpted geometric beaver face */}
      <path
        d="M9.2 21.8C9.2 15.6 13.8 11.8 20 11.8C26.2 11.8 30.8 15.6 30.8 21.8C30.8 27.2 26.6 31.2 20 31.2C13.4 31.2 9.2 27.2 9.2 21.8Z"
        fill="#FAF8F4"
      />
      {/* Warm cream snout patch */}
      <ellipse cx="20" cy="24.6" rx="6.8" ry="4.6" fill="#EFE7DA" />
      {/* Minimalist expressive eyes */}
      <circle cx="15.4" cy="19.6" r="1.55" fill="#132024" />
      <circle cx="24.6" cy="19.6" r="1.55" fill="#132024" />
      <circle cx="15.95" cy="19.05" r="0.52" fill="#FFFFFF" />
      <circle cx="25.15" cy="19.05" r="0.52" fill="#FFFFFF" />
      {/* Cute rounded nose */}
      <rect x="17.5" y="21.4" width="5" height="2.8" rx="1.4" fill="#132024" />
      {/* Signature twin beaver teeth */}
      <rect x="17.75" y="25.4" width="2.05" height="3.1" rx="0.6" fill="#FFFFFF" stroke="#D1C2AE" strokeWidth="0.55" />
      <rect x="20.2" y="25.4" width="2.05" height="3.1" rx="0.6" fill="#FFFFFF" stroke="#D1C2AE" strokeWidth="0.55" />
      {/* Gentle smile curve */}
      <path
        d="M16.4 25.1C17.3 25.8 18.7 25.85 20 24.9C21.3 25.85 22.7 25.8 23.6 25.1"
        stroke="#5C4A3E"
        strokeWidth="0.95"
        strokeLinecap="round"
        fill="none"
      />
      {/* Tiny sunset coral compass sparkle dot (top-right) */}
      <circle cx="31.5" cy="8.5" r="2.1" fill="#E38956" />
    </svg>
  )
}
