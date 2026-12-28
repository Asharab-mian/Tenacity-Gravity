interface LogoMarkProps {
  className?: string;
}

/**
 * Brand mark: the Tenacity Gravity goat mascot on its sunlit rounded tile.
 */
export function LogoMark({ className = 'h-12 w-12' }: LogoMarkProps) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[19%] bg-white shadow-[0_8px_18px_-8px_rgba(79,70,229,0.65)] ${className}`}
      aria-hidden="true"
    >
      <img
        src="/logo.png?v=2"
        alt=""
        width={600}
        height={600}
        draggable={false}
        className="h-full w-full select-none object-cover"
      />
    </span>
  );
}
