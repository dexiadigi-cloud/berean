export function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Berean" focusable="false">
      <path
        d="M32 11c3.6 4.6 4.6 8.2 2.6 11.5-1 1.7-1.9 3.1-2.6 4.7-1.1-1.8-2.7-3.7-3.5-6.2-1-3.2.5-6.4 3.5-10Z"
        fill="#d9b373"
      />
      <circle cx="32" cy="24.6" r="1.3" fill="#15110b" />
      <path
        d="M11 33.5c7-3.2 14-3.2 20.5 0v15c-6.5-3.2-13.5-3.2-20.5 0v-15Z"
        fill="none"
        stroke="#c9a15c"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M53 33.5c-7-3.2-14-3.2-20.5 0v15c6.5-3.2 13.5-3.2 20.5 0v-15Z"
        fill="none"
        stroke="#c9a15c"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M32 33.8v14.4" stroke="#c9a15c" strokeWidth="1.3" />
    </svg>
  )
}
