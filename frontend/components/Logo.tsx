/** Taskloom mark: a "T" whose stem is a stack of tasks flowing out of the requirement bar on top. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="tl-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#tl-g)" />
      <rect x="7" y="6.5" width="18" height="5" rx="2.5" fill="#fff" />
      <rect x="13" y="14" width="6" height="3.6" rx="1.8" fill="#fff" />
      <rect x="13" y="19" width="6" height="3.6" rx="1.8" fill="#fff" fillOpacity=".72" />
      <rect x="13" y="24" width="6" height="3.6" rx="1.8" fill="#fff" fillOpacity=".46" />
    </svg>
  );
}

export function Logo({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark size={size} />
      <span className="text-[1.15rem] font-semibold tracking-tight text-fg">Taskloom</span>
    </span>
  );
}
