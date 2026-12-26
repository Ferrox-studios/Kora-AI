interface CosmicThinkingProps {
  label?: string;
}

export function CosmicThinking({ label = 'Thinking' }: CosmicThinkingProps) {
  return (
    <div
      className="inline-flex items-center gap-3 py-1 select-none"
      role="status"
      aria-live="polite"
    >
      {/* Orbital starlight constellation loader */}
      <span className="kora-orbit-loader" aria-hidden="true">
        <span className="kora-orbit-ring" />
        <span className="kora-orbit-core" />
        <span className="kora-orbit-sat" />
      </span>
      <span className="kora-shimmer-text text-[14px] font-medium tracking-[0.01em]">
        {label}
      </span>
    </div>
  );
}

export function CosmicStreamPulse() {
  return <span className="kora-stream-orb" aria-hidden="true" />;
}
