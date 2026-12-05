export function MyLabLogo({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M12.5 5.5H19.5M14 5.5V12.2L8.2 22.3C7.3 23.9 8.4 26 10.3 26H21.7C23.6 26 24.7 23.9 23.8 22.3L18 12.2V5.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M10.4 20.5C12.2 19.3 14.3 21.3 16 20.3C17.8 19.3 19.8 19.6 21.6 20.5L22.5 22.1C23.1 23.1 22.4 24.4 21.2 24.4H10.8C9.6 24.4 8.9 23.1 9.5 22.1L10.4 20.5Z"
        fill="currentColor"
        fillOpacity="0.85"
      />
      <circle cx="14" cy="17" r="1.15" fill="currentColor" />
      <circle cx="17.8" cy="15.2" r="0.95" fill="currentColor" />
    </svg>
  )
}

