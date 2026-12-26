interface KoraMarkProps {
  className?: string;
}

export function KoraMark({ className = 'w-9 h-9' }: KoraMarkProps) {
  return (
    <span
      className={`${className} liquid-glass-logo p-0.5 select-none`}
      aria-hidden="true"
    >
      <span className="liquid-glass-logo-shape" />
    </span>
  );
}
