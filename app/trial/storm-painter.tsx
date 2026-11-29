export default function StormPainter() {
  return <span className="giff-painter" aria-hidden="true">
    <svg viewBox="0 0 120 100" fill="none">
      <g className="giff-painter-leg giff-painter-leg-back">
        <path d="M41 62L33 80L24 92" stroke="#454b52" strokeWidth="11" strokeLinecap="round" />
        <path d="M20 93H34" stroke="#111315" strokeWidth="9" strokeLinecap="round" />
      </g>
      <g className="giff-painter-leg giff-painter-leg-front">
        <path d="M48 63L53 80L61 93" stroke="#65707a" strokeWidth="11" strokeLinecap="round" />
        <path d="M58 94H72" stroke="#111315" strokeWidth="9" strokeLinecap="round" />
      </g>
      <path d="M32 34Q43 29 55 35L60 65Q44 72 28 64Z" fill="#17191b" stroke="#7c858b" strokeWidth="1.5" />
      <path d="M34 37L25 50L29 62" stroke="#d5a27f" strokeWidth="8" strokeLinecap="round" />
      <path d="M52 37L64 53L85 57" stroke="#e4b18e" strokeWidth="8" strokeLinecap="round" />
      <path d="M48 31V24" stroke="#d5a27f" strokeWidth="9" />
      <path d="M34 10Q46 4 56 13L57 22Q56 32 47 32Q36 31 34 22Z" fill="#e4b18e" />
      <path d="M31 14Q32 1 45 2Q59 2 60 15Z" fill="#24282c" />
      <path d="M33 14H65" stroke="#ac1f23" strokeWidth="5" strokeLinecap="round" />
      <circle cx="54" cy="20" r="1.5" fill="#24282c" />
      <path d="M52 26L56 25" stroke="#965f45" strokeWidth="1.5" strokeLinecap="round" />
      <image href="/storm-logo.svg" x="33" y="41" width="22" height="6" />
      <path d="M81 58L96 69L107 69" stroke="#c6d1d6" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M78 56L86 61" stroke="#ac1f23" strokeWidth="6" strokeLinecap="round" />
      <rect x="105" y="48" width="13" height="42" rx="5" fill="#73e99d" stroke="#d4ffe1" strokeWidth="1.5" />
      <path className="giff-painter-roller" d="M109 53V84M114 53V84" stroke="#3aa562" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  </span>;
}
