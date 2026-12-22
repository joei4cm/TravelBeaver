export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="海狸旅行 Logo"
    >
      {/* Warm terracotta rounded stamp badge */}
      <rect width="40" height="40" rx="11" fill="#C2593F" />
      {/* Subtle inner ring */}
      <rect
        x="2.2"
        y="2.2"
        width="35.6"
        height="35.6"
        rx="9"
        stroke="#FFFDF9"
        strokeOpacity="0.22"
        strokeWidth="1"
      />
      {/* Beaver rounded ears */}
      <circle cx="11.5" cy="13.5" r="4.2" fill="#FFFDF9" />
      <circle cx="28.5" cy="13.5" r="4.2" fill="#FFFDF9" />
      <circle cx="11.5" cy="13.5" r="2.1" fill="#E39782" />
      <circle cx="28.5" cy="13.5" r="2.1" fill="#E39782" />
      {/* Beaver head with gentle fluffy cheeks */}
      <ellipse cx="20" cy="21.5" rx="11.8" ry="10.2" fill="#FFFDF9" />
      {/* Cozy cream snout patch */}
      <ellipse cx="20" cy="24.2" rx="6.6" ry="4.6" fill="#F2E6D8" />
      {/* Cute rounded eyes */}
      <circle cx="15.3" cy="19.3" r="1.55" fill="#1F2421" />
      <circle cx="24.7" cy="19.3" r="1.55" fill="#1F2421" />
      <circle cx="15.8" cy="18.7" r="0.5" fill="#FFFDF9" />
      <circle cx="25.2" cy="18.7" r="0.5" fill="#FFFDF9" />
      {/* Beaver nose */}
      <path
        d="M17.7 22.3C17.7 21.45 18.7 21 20 21C21.3 21 22.3 21.45 22.3 22.3C22.3 23.2 21.15 24 20 24C18.85 24 17.7 23.2 17.7 22.3Z"
        fill="#1F2421"
      />
      {/* Signature twin beaver buck teeth */}
      <rect x="17.85" y="25.3" width="2" height="3.1" rx="0.6" fill="#FFFFFF" stroke="#C9B7A2" strokeWidth="0.6" />
      <rect x="20.15" y="25.3" width="2" height="3.1" rx="0.6" fill="#FFFFFF" stroke="#C9B7A2" strokeWidth="0.6" />
      {/* Smile line */}
      <path
        d="M16.2 24.9C17.1 25.55 18.6 25.65 20 24.85C21.4 25.65 22.9 25.55 23.8 24.9"
        stroke="#4A3A31"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
      />
      {/* Minimalist travel tail/whisker accent */}
      <path
        d="M11 23.2L8.4 22.6M11.2 24.8L8.6 25.2M29 23.2L31.6 22.6M28.8 24.8L31.4 25.2"
        stroke="#D4B8A4"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
    </svg>
  )
}
