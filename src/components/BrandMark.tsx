export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" fill="#C2593F" />
      <circle
        cx="18"
        cy="18"
        r="9.5"
        stroke="#FFFDF9"
        strokeWidth="1.75"
        strokeOpacity="0.92"
      />
      <path
        d="M18 10.5L20.8 18L18 25.5L15.2 18L18 10.5Z"
        fill="#FFFDF9"
      />
      <circle cx="18" cy="18" r="1.75" fill="#C2593F" />
    </svg>
  )
}
