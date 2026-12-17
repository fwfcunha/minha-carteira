/** Logo do Tourinho: touro original em investida, desenho próprio */
export function BullLogo({ size = 32, bg = true }: { size?: number; bg?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-label="Tourinho" role="img">
      <defs>
        <linearGradient id="tourinho-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset=".55" stopColor="#f59e0b" />
          <stop offset="1" stopColor="#b45309" />
        </linearGradient>
      </defs>
      {bg && <rect width="64" height="64" rx="14" fill="#0b1120" />}
      <path fill="url(#tourinho-g)" d=" M13 24 C10 22 8 18 9 14 C9.5 12 11 11 12.5 11.5 C11 13 11 16 13 19.5 C15 21 18 21 22 20.5 C28 19.5 32 15 38 13 C42 11.8 46 13 48 16.5 C49 15 51 13 53 12.5 C55 12 57 10 57.5 7.5 C59.5 10.5 59 14 56 16 C54.5 17 53 18 52.5 19.5 C55 21.5 57 25 58 29 L59.5 33.5 C60 35.5 58.5 37 56.5 36.5 L52 35.5 C50.5 37.5 49 38.5 47.5 39 L54.5 47.5 L55 50 L50.5 50 L43.5 42.5 L41.5 51 L37.5 51 L38.5 42 C34 43 29 43 25 42 L20.5 50.5 L16.5 50.5 L20 41 C18.5 40 17 39 16 37.5 L8.5 46.5 L5 46 L11.5 35 C10.5 31 11 27 13 24 Z"/>
      <path fill="url(#tourinho-g)" d="M48.6 16.2 C48.2 13.5 48.9 11.2 50.6 9.6 C50.4 12 50.9 14 52 15.4 Z"/>
      <path fill="#0b1120" d="M52 24.5 a1.3 1.3 0 1 0 0.01 0Z"/>
    </svg>
  )
}
