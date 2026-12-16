import { cn } from "@/lib/utils";
export function Logo({
  size = 30,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className={cn("logo-mark", className)}
      aria-hidden="true"
    >
      <path
        d="M20 2 25.2 12.8 37 8 30.8 18.3 38 26 26 25.3 24 38 17.8 27.2 7 33 11.5 21.4 2 15 14.2 14.5 20 2Z"
        fill="currentColor"
      />
      <path
        d="m20 13 2.2 5 5.3 1.3-4 3.8.4 5.4-4.8-2.6-4.8 2.6.4-5.4-4-3.8 5.3-1.3L20 13Z"
        fill="#151619"
      />
    </svg>
  );
}
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand">
      <Logo />
      <span>
        open agent<span className="brand-dot">.</span>
      </span>
      {!compact && <span className="brand-badge">AI</span>}
    </div>
  );
}
